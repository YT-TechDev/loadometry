import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cp, mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { checkTarball } from "../../packages/loadometry/check.mjs";
import { buildPackage } from "../../packages/loadometry/build.mjs";
import { requireWeb, root } from "../../packages/loadometry/test/package.mjs";
import artifact from "./artifact.json" with { type: "json" };

const here = fileURLToPath(new URL("./", import.meta.url));
const target = `${root}target/playground`;
const out = `${root}target/playground-package/`;
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");

assert.equal(process.umask(), 0o022, "Run the Playground build with umask 022.");
assert.equal(process.version, "v24.22.3");
assert.equal(execFileSync("npm", ["--version"], { encoding: "utf8" }).trim(), "11.19.1");
const manifest = await buildPackage({ output: out });
const tarball = out + manifest.tarball.file;
assert.equal(hash(await readFile(tarball)), artifact.sha256.tarball, "Packed archive SHA-256");
assert.equal((await checkTarball(tarball)).version, artifact.version);
assert.equal(manifest.wasm.sha256, artifact.sha256.wasm, "Release Wasm SHA-256");

const scratch = await mkdtemp(`${root}target/playground-pack-`);
try {
  execFileSync("tar", ["-xzf", tarball, "-C", scratch]);
  const packageDir = `${scratch}/package`;
  const metadata = JSON.parse(await readFile(`${packageDir}/package.json`, "utf8"));
  const entry = `${packageDir}/${metadata.exports["."].default}`;
  const declarations = `${packageDir}/${metadata.exports["."].types}`;
  assert.equal(hash(await readFile(entry)), artifact.sha256.entry, "Packed ESM SHA-256");
  assert.equal(hash(await readFile(declarations)), artifact.sha256.declarations, "Packed declarations SHA-256");
  assert.deepEqual(Object.keys(await import(pathToFileURL(entry))), ["LoaderError", "createLoader", "normalizeConfig"]);

  await rm(target, { recursive: true, force: true });
  await cp(`${here}site`, target, {
    recursive: true,
    filter: (path) => !path.endsWith(".js"),
  });
  await mkdir(`${target}/vendor`);
  await cp(entry, `${target}/vendor/loadometry.js`);
  await requireWeb("esbuild").build({
    absWorkingDir: here,
    entryPoints: ["site/explore.js", "site/measure.js", "site/fixture.js"],
    bundle: true,
    splitting: true,
    format: "esm",
    target: "es2022",
    outdir: target,
    alias: { "loadometry-schema": `${packageDir}/schema/config.schema.json` },
    plugins: [{
      name: "packed-public-entry",
      setup(build) {
        build.onResolve({ filter: /^loadometry$/ }, () => ({
          path: "/vendor/loadometry.js",
          external: true,
        }));
      },
    }],
  });
  console.log(JSON.stringify({ ...artifact, toolchain: manifest.toolchain, files: manifest.tarball.files, site: target }, null, 2));
} finally {
  await rm(scratch, { recursive: true, force: true });
}
