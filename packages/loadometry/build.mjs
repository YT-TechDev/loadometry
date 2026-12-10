// Builds the unpublished `loadometry` package (ADR-0009) into target/package/:
//   loadometry/            staged package (runtime, metadata, documentation and schema)
//   loadometry-<v>.tgz     `npm pack` output; never published
//   test/index.js          acceptance build with the test probe (not packaged)
//   manifest.json          SHA-256 and sizes of every artifact
// Usage: node packages/loadometry/build.mjs [--out <dir>] [--skip-wasm-build]
// Requires the locked Rust toolchain and the packages/web devDependencies.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { brotliCompressSync, constants, gzipSync } from "node:zlib";
import { checkTarball } from "./check.mjs";

const here = fileURLToPath(new URL("./", import.meta.url));
const root = fileURLToPath(new URL("../../", import.meta.url));
const web = `${root}packages/web/`;
const require = createRequire(`${web}package.json`);
const esbuild = require("esbuild");

const args = process.argv.slice(2);
const option = (name) => {
  const index = args.indexOf(name);
  return index < 0 ? undefined : args[index + 1];
};
const out = `${resolve(option("--out") ?? `${root}target/package`)}/`;
const consumerFiles = [
  "LOADOMETRY-AGENTS.md",
  "docs/api-reference.md",
  "docs/integration.md",
  "docs/presets.md",
  "schema/config.schema.json",
];
const wasmProfile = "wasm-release";
const wasmPath = `${root}target/wasm32-unknown-unknown/${wasmProfile}/loadometry_wasm.wasm`;
const testProbe = `${web}src/public/probe-test.ts`;
const testGlobal = "__loadometryTest";

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const sizes = (bytes) => ({
  sha256: sha256(bytes),
  raw: bytes.length,
  gzip: gzipSync(bytes, { level: 9 }).length,
  brotli: brotliCompressSync(bytes, {
    params: { [constants.BROTLI_PARAM_QUALITY]: 11 },
  }).length,
});
const run = (command, commandArgs, options = {}) =>
  execFileSync(command, commandArgs, { encoding: "utf8", ...options }).trim();
const fail = (message) => {
  throw new Error(`package build: ${message}`);
};

function buildWasm() {
  if (args.includes("--skip-wasm-build")) return;
  execFileSync(
    "cargo",
    [
      "build",
      "--locked",
      "-p",
      "loadometry-wasm",
      "--target",
      "wasm32-unknown-unknown",
      "--profile",
      wasmProfile,
    ],
    { cwd: root, stdio: "inherit" },
  );
}

/** The adopted declaration block of the public API specification. */
async function specifiedDeclarations() {
  const spec = await readFile(
    `${root}docs/specifications/public-api-5a.md`,
    "utf8",
  );
  const start = spec.indexOf("```ts\n");
  const end = spec.indexOf("\n```\n", start);
  if (start < 0 || end < 0) fail("specification declaration block not found");
  return `${spec.slice(start + 6, end)}\n`;
}

/** Replaces the private Wasm and probe modules of the public entry. */
function substitutions(base64, test) {
  const publicDir = `${web}src/public/`;
  return {
    name: "loadometry-package",
    setup(context) {
      context.onResolve({ filter: /^\.\/(wasm|probe)\.js$/ }, (args) => {
        if (resolve(args.resolveDir) !== resolve(publicDir)) return undefined;
        if (args.path === "./wasm.js")
          return { path: "wasm", namespace: "loadometry" };
        return test ? { path: testProbe } : undefined;
      });
      context.onLoad({ filter: /^wasm$/, namespace: "loadometry" }, () => ({
        loader: "js",
        contents: `export const wasm = ${JSON.stringify(base64)};`,
      }));
    },
  };
}

async function bundle(base64, test) {
  const result = await esbuild.build({
    entryPoints: [`${web}src/public/index.ts`],
    bundle: true,
    write: false,
    outfile: "index.js",
    format: "esm",
    platform: "neutral",
    target: "es2022",
    minify: true,
    sourcemap: false,
    legalComments: "none",
    charset: "ascii",
    absWorkingDir: root,
    logLevel: "warning",
    plugins: [substitutions(base64, test)],
  });
  if (result.outputFiles.length !== 1) fail("expected one bundle output");
  return Buffer.from(result.outputFiles[0].contents);
}

export async function buildPackage() {
  buildWasm();
  const wasm = await readFile(wasmPath);
  const base64 = wasm.toString("base64");
  if (sha256(Buffer.from(base64, "base64")) !== sha256(wasm))
    fail("base64 round trip changed the Wasm artifact");

  const declarations = await readFile(`${web}src/public/declarations.d.ts`);
  if (declarations.toString("utf8") !== (await specifiedDeclarations()))
    fail("dist/index.d.ts differs from the specification declaration block");
  const license = await readFile(`${here}LICENSE`);
  if (!license.equals(await readFile(`${root}LICENSE`)))
    fail("package LICENSE differs from the repository LICENSE");

  const entry = await bundle(base64, false);
  const text = entry.toString("latin1");
  if (text.includes(testGlobal))
    fail("production entry contains the test probe");
  if (text.includes("sourceMappingURL"))
    fail("production entry references a source map");
  if (text.split(base64).length !== 2)
    fail("production entry must embed the Wasm once");
  const testEntry = await bundle(base64, true);
  if (!testEntry.toString("latin1").includes(testGlobal))
    fail("test entry is missing the test probe");

  await rm(out, { recursive: true, force: true });
  const stage = `${out}loadometry/`;
  await mkdir(`${stage}dist`, { recursive: true });
  await mkdir(`${out}test`, { recursive: true });
  await writeFile(`${stage}dist/index.js`, entry);
  await writeFile(`${stage}dist/index.d.ts`, declarations);
  for (const file of ["package.json", "README.md", "LICENSE"])
    await copyFile(`${here}${file}`, `${stage}${file}`);
  await mkdir(`${stage}docs`);
  await mkdir(`${stage}schema`);
  for (const file of consumerFiles)
    await copyFile(`${here}${file}`, `${stage}${file}`);
  await writeFile(`${out}test/index.js`, testEntry);
  await copyFile(`${here}package.json`, `${out}test/package.json`);

  const [packed] = JSON.parse(
    run(
      "npm",
      ["pack", "--json", "--ignore-scripts", "--pack-destination", out],
      { cwd: stage, env: { ...process.env, npm_config_loglevel: "error" } },
    ),
  );
  const tarball = `${out}${packed.filename}`;
  const check = await checkTarball(tarball);
  const tarballBytes = await readFile(tarball);
  const pkg = JSON.parse(await readFile(`${here}package.json`, "utf8"));

  const consumerArtifacts = {};
  for (const file of consumerFiles)
    consumerArtifacts[file] = sizes(await readFile(`${stage}${file}`));

  const manifest = {
    package: { name: pkg.name, version: pkg.version, private: pkg.private },
    toolchain: {
      node: process.version,
      npm: run("npm", ["--version"]),
      esbuild: esbuild.version,
      rustc: run("rustc", ["--version"], { cwd: root }),
      cargo: run("cargo", ["--version"], { cwd: root }),
    },
    wasm: { profile: wasmProfile, ...sizes(wasm) },
    entry: sizes(entry),
    declarations: sizes(declarations),
    packageJson: sizes(await readFile(`${stage}package.json`)),
    readme: sizes(await readFile(`${stage}README.md`)),
    license: sizes(license),
    consumerArtifacts,
    tarball: {
      file: packed.filename,
      sha256: sha256(tarballBytes),
      size: tarballBytes.length,
      unpackedSize: packed.unpackedSize,
      files: check.files,
    },
    testEntry: { ...sizes(testEntry), packaged: false },
  };
  await writeFile(
    `${out}manifest.json`,
    `${JSON.stringify(manifest, null, 2)}\n`,
  );
  return manifest;
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  console.log(JSON.stringify(await buildPackage(), null, 2));
