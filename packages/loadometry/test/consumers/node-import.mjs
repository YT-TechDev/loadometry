// Node import of the installed package through its bare specifier. Run in the
// scratch consumer project: node node-import.mjs [--publication-version <version>]
// Prints one JSON line with the observations; exits non-zero on a failure.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { parseArgs } from "node:util";

const { values } = parseArgs({
  options: { "publication-version": { type: "string" } },
});
const publicationVersion = values["publication-version"];

const api = await import("loadometry");
assert.deepEqual(Object.keys(api).sort(), [
  "LoaderError",
  "createCameraLoader",
  "createLoader",
  "normalizeConfig",
]);
assert.equal(typeof globalThis.document, "undefined");

// Pure validation works without a document.
const normalized = api.normalizeConfig({ preset: "orbit" });
assert.equal(normalized.version, 1);
assert.equal(normalized.object.count, 8);
const code = (run) => {
  try {
    run();
    return "accepted";
  } catch (error) {
    assert.ok(error instanceof api.LoaderError);
    return error.code;
  }
};
// Adopted P-8: a recognized optional property holding undefined is omission.
assert.equal(
  api.normalizeConfig({ preset: "orbit", object: { count: undefined } }).object
    .count,
  8,
);
assert.equal(
  code(() => api.normalizeConfig({ preset: "orbit", extra: undefined })),
  "invalid-config",
);
assert.equal(
  code(() => api.normalizeConfig({ preset: "orbit", object: { count: 0 } })),
  "invalid-config",
);
assert.equal(
  code(() => api.normalizeConfig({ preset: "block", camera: {} })),
  "unsupported-config",
);

// Creating a loader on the server is a typed, synchronous failure, after
// configuration validation (precedence A > B).
assert.equal(
  code(() => api.createLoader({ container: {}, config: { preset: "wave" } })),
  "unsupported-environment",
);
assert.equal(
  code(() => api.createLoader({ container: {}, config: { preset: "nope" } })),
  "unsupported-config",
);

// The exports map: only the root and package.json are reachable.
const pkg = (
  await import("loadometry/package.json", { with: { type: "json" } })
).default;
assert.equal(pkg.name, "loadometry");
assert.equal(pkg.version, publicationVersion ?? "0.1.0-dev.0");
assert.equal(pkg.private, publicationVersion === undefined);
let deep = null;
try {
  await import("loadometry/dist/index.js");
} catch (error) {
  deep = error.code;
}
assert.equal(deep, "ERR_PACKAGE_PATH_NOT_EXPORTED");

// Informative: Node's require(esm) loads the ESM entry; there is no CommonJS build.
let requireResult;
try {
  requireResult = Object.keys(
    createRequire(import.meta.url)("loadometry"),
  ).sort();
} catch (error) {
  requireResult = `throws ${error.code ?? error.name}`;
}

console.log(
  JSON.stringify({
    node: process.version,
    package: { name: pkg.name, version: pkg.version, private: pkg.private },
    exports: Object.keys(api).sort(),
    p8: "explicit undefined accepted for recognized optional properties",
    deepImport: deep,
    requireEsm: requireResult,
  }),
);
