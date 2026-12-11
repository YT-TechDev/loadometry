import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cp, mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { checkTarball } from "../../packages/loadometry/check.mjs";
import { embeddedWasm } from "../../packages/loadometry/identity.mjs";
import { requireWeb, root } from "../../packages/loadometry/test/package.mjs";
import artifact from "./published-artifact.json" with { type: "json" };

const { values } = parseArgs({ options: { typecheck: { type: "boolean" } } });
const here = fileURLToPath(new URL("./", import.meta.url));
const target = join(root, "target/playground");
const cache = join(root, "target/playground-package");
const cachedArchive = join(cache, `${artifact.name}-${artifact.version}.tgz`);
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");

async function loadArchive() {
  const local = process.env.PLAYGROUND_ARCHIVE;
  try {
    return { bytes: await readFile(local ?? cachedArchive), downloaded: false };
  } catch (error) {
    if (local !== undefined || error.code !== "ENOENT") throw error;
  }
  const response = await fetch(artifact.url, { redirect: "error", signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error(`Published archive unavailable (HTTP ${response.status}): ${artifact.url}`);
  return { bytes: Buffer.from(await response.arrayBuffer()), downloaded: true };
}

await mkdir(cache, { recursive: true });
const scratch = await mkdtemp(join(cache, "verify-"));
try {
  const { bytes, downloaded } = await loadArchive();
  assert.equal(bytes.length, artifact.bytes, "Published archive size");
  assert.equal(hash(bytes), artifact.sha256.tarball, "Published archive SHA-256");
  const integrity = `sha512-${createHash("sha512").update(bytes).digest("base64")}`;
  assert.equal(integrity, artifact.integrity, "Published archive npm integrity");

  // Check and extract this exact snapshot, even if the source file changes.
  const archive = join(scratch, "package.tgz");
  await writeFile(archive, bytes);
  const { files } = await checkTarball(archive, { publication: true, version: artifact.version });
  execFileSync("tar", ["-xzf", archive, "-C", scratch]);
  const packageDir = join(scratch, "package");
  const metadata = JSON.parse(await readFile(join(packageDir, "package.json"), "utf8"));
  assert.equal(metadata.name, artifact.name);
  const entry = join(packageDir, metadata.exports["."].default);
  const declarations = join(packageDir, metadata.exports["."].types);
  const schema = join(packageDir, "schema/config.schema.json");
  const esm = await readFile(entry);
  assert.equal(hash(esm), artifact.sha256.entry, "Packed ESM SHA-256");
  assert.equal(hash(embeddedWasm(esm)), artifact.sha256.wasm, "Embedded Wasm SHA-256");
  assert.equal(hash(await readFile(declarations)), artifact.sha256.declarations, "Packed declarations SHA-256");
  assert.deepEqual(Object.keys(await import(pathToFileURL(entry))), ["LoaderError", "createLoader", "normalizeConfig"]);
  if (downloaded) await rename(archive, cachedArchive);

  const tsconfig = join(scratch, "tsconfig.json");
  await writeFile(tsconfig, JSON.stringify({
    extends: join(here, "tsconfig.json"),
    compilerOptions: { paths: { loadometry: [declarations], "loadometry-schema": [schema] } },
  }));
  execFileSync(process.execPath, [requireWeb.resolve("typescript/bin/tsc"), "-p", tsconfig], { stdio: "inherit" });
  console.log("Playground TypeScript check passed (strict, no emit).");

  if (!values.typecheck) {
    const site = join(scratch, "site");
    await cp(join(here, "site"), site, { recursive: true, filter: (path) => !path.endsWith(".ts") });
    await mkdir(join(site, "vendor"));
    await writeFile(join(site, "vendor/loadometry.js"), esm);
    await requireWeb("esbuild").build({
      absWorkingDir: here,
      entryPoints: ["site/explore.ts", "site/measure.ts", "site/fixture.ts"],
      bundle: true,
      splitting: true,
      format: "esm",
      target: "es2022",
      outdir: site,
      plugins: [{
        name: "verified-package",
        setup(build) {
          build.onResolve({ filter: /^loadometry-schema$/ }, () => ({
            path: "config.schema.json",
            namespace: "verified-package",
          }));
          build.onLoad({ filter: /^config\.schema\.json$/, namespace: "verified-package" }, async () => ({
            contents: await readFile(schema, "utf8"),
            loader: "json",
          }));
          build.onResolve({ filter: /^loadometry$/ }, () => ({
            path: "/vendor/loadometry.js",
            external: true,
          }));
        },
      }],
    });
    await rm(target, { recursive: true, force: true });
    await rename(site, target);
  }
  console.log(JSON.stringify({ ...artifact, files, ...(values.typecheck ? {} : { site: target }) }, null, 2));
} finally {
  await rm(scratch, { recursive: true, force: true });
}
