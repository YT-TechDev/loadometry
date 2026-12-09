// Builds the disposable Phase 5A package variants and measurement bundles
// into the ignored target/delivery-5a/ directory. Tracked runtime sources
// are bundled unchanged. Run from any directory:
//   node research/experiments/delivery-5a/build.mjs
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { brotliCompressSync, constants, gzipSync } from "node:zlib";

export const here = fileURLToPath(new URL("./", import.meta.url));
export const root = fileURLToPath(new URL("../../../", import.meta.url));
export const out = `${root}target/delivery-5a/`;
export const wasmPath = `${root}target/web-wasm-orbit/wasm32-unknown-unknown/release/loadometry_web_experiment.wasm`;
const require = createRequire(`${root}packages/web/package.json`);
const { build } = require("esbuild");

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
export const sizes = (bytes) => ({
  raw: bytes.length,
  gzip: gzipSync(bytes, { level: 9 }).length,
  brotli: brotliCompressSync(bytes, {
    params: { [constants.BROTLI_PARAM_QUALITY]: 11 },
  }).length,
});

function wasmSource(delivery, base64) {
  return {
    name: "loadometry-wasm-source",
    setup(context) {
      context.onResolve({ filter: /^loadometry:wasm$/ }, () => ({
        path: delivery,
        namespace: "loadometry-wasm",
      }));
      context.onLoad({ filter: /.*/, namespace: "loadometry-wasm" }, () => ({
        loader: "js",
        contents:
          delivery === "embedded"
            ? `export const base64 = ${JSON.stringify(base64)};
export function wasmUrl() { throw new Error("No external Wasm"); }`
            : `export const base64 = "";
export function wasmUrl() { return new URL("./loadometry.wasm", import.meta.url); }`,
      }));
    },
  };
}

async function bundle({ delivery, shared, probe, minify, outfile, base64 }) {
  await build({
    entryPoints: [`${here}entry.ts`],
    outfile,
    bundle: true,
    format: "esm",
    platform: "neutral",
    target: "es2022",
    minify,
    legalComments: "none",
    absWorkingDir: root,
    logLevel: "warning",
    define: {
      __DELIVERY__: JSON.stringify(delivery),
      __SHARED__: String(shared),
      __PROBE__: String(probe),
    },
    plugins: [wasmSource(delivery, base64)],
  });
}

const packageJson = {
  name: "loadometry",
  version: "0.0.0-phase5a",
  description: "Phase 5A disposable package-shape prototype. Not for publication.",
  license: "MIT",
  type: "module",
  exports: {
    ".": { types: "./dist/index.d.ts", default: "./dist/index.js" },
    "./package.json": "./package.json",
  },
  main: "./dist/index.js",
  types: "./dist/index.d.ts",
  files: ["dist"],
  sideEffects: false,
  private: true,
};

export async function buildAll() {
  const wasm = await readFile(wasmPath);
  const base64 = wasm.toString("base64");
  if (sha256(Buffer.from(base64, "base64")) !== sha256(wasm))
    throw new Error("Base64 round trip changed the Wasm artifact");
  await rm(out, { recursive: true, force: true });
  const footprint = {
    wasm: { sha256: sha256(wasm), ...sizes(wasm) },
    base64Literal: sizes(Buffer.from(JSON.stringify(base64))),
    packages: {},
    tarballs: {},
  };

  for (const delivery of ["embedded", "external"]) {
    const dir = `${out}pkg-${delivery}/`;
    await mkdir(`${dir}dist`, { recursive: true });
    for (const minify of [true, false]) {
      const outfile = `${dir}dist/${minify ? "index.js" : "unminified.js"}`;
      await bundle({ delivery, shared: false, probe: false, minify, outfile, base64 });
      footprint.packages[`${delivery}${minify ? "" : "-unminified"}`] = sizes(
        await readFile(outfile),
      );
    }
    await rm(`${dir}dist/unminified.js`);
    if (delivery === "external")
      await copyFile(wasmPath, `${dir}dist/loadometry.wasm`);
    await copyFile(`${here}package/index.d.ts`, `${dir}dist/index.d.ts`);
    await copyFile(`${root}LICENSE`, `${dir}LICENSE`);
    await writeFile(
      `${dir}README.md`,
      "Phase 5A disposable package-shape prototype. Not for publication.\n",
    );
    await writeFile(`${dir}package.json`, `${JSON.stringify(packageJson, null, 2)}\n`);
    const [packed] = JSON.parse(
      execFileSync("npm", ["pack", "--json", "--pack-destination", out], {
        cwd: dir,
        encoding: "utf8",
      }),
    );
    const tarball = `${out}loadometry-${delivery}.tgz`;
    execFileSync("mv", [`${out}${packed.filename}`, tarball]);
    footprint.tarballs[delivery] = {
      size: packed.size,
      unpackedSize: packed.unpackedSize,
      files: packed.files.map((file) => `${file.path} ${file.size}`),
      sha256: sha256(await readFile(tarball)),
    };
  }

  await mkdir(`${out}harness`, { recursive: true });
  for (const [name, delivery, shared] of [
    ["E", "embedded", false],
    ["S", "embedded", true],
    ["F", "external", false],
  ])
    await bundle({
      delivery,
      shared,
      probe: true,
      minify: true,
      outfile: `${out}harness/${name}.js`,
      base64,
    });
  await copyFile(wasmPath, `${out}harness/loadometry.wasm`);
  await writeFile(`${out}footprint.json`, `${JSON.stringify(footprint, null, 2)}\n`);
  return footprint;
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  console.log(JSON.stringify(await buildAll(), null, 2));
