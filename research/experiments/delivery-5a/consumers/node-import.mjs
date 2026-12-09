// Server-side import check: run with Node against an installed package.
//   node node-import.mjs <package specifier or path>
// A plain import must not throw, touch a document, start timers or fetch.
import assert from "node:assert/strict";

const specifier = process.argv[2] ?? "loadometry";
const fetches = [];
const realFetch = globalThis.fetch;
globalThis.fetch = (...args) => {
  fetches.push(String(args[0]));
  return realFetch(...args);
};
const timers = [];
const realTimeout = globalThis.setTimeout;
globalThis.setTimeout = (...args) => {
  timers.push(args[1]);
  return realTimeout(...args);
};

const api = await import(specifier);
assert.deepEqual(Object.keys(api).sort(), [
  "LoaderError",
  "createLoader",
  "normalizeConfig",
]);
assert.equal(typeof globalThis.window, "undefined");
assert.deepEqual(fetches, [], "import fetched a resource");
assert.deepEqual(timers, [], "import scheduled a timer");

// Pure validation works without a document.
const normalized = api.normalizeConfig({ preset: "orbit" });
assert.equal(normalized.version, 1);
assert.equal(normalized.object.count, 8);
assert.throws(
  () => api.normalizeConfig({ preset: "orbit", object: { count: 0 } }),
  (error) => error instanceof api.LoaderError && error.code === "invalid-config",
);
assert.throws(
  () => api.normalizeConfig({ preset: "block", camera: {} }),
  (error) => error.name === "LoaderError" && error.code === "unsupported-config",
);
// An explicit undefined is not JSON omission under the current validator.
assert.throws(
  () => api.normalizeConfig({ preset: "orbit", object: { count: undefined } }),
  (error) => error.code === "invalid-config",
);

// Creating a loader on the server is a typed, synchronous failure.
assert.throws(
  () => api.createLoader({ container: {}, config: { preset: "wave" } }),
  (error) => error.code === "unsupported-environment",
);
// Invalid configuration is reported first, independent of the environment.
assert.throws(
  () => api.createLoader({ container: {}, config: { preset: "nope" } }),
  (error) => error.code === "unsupported-config",
);
assert.deepEqual(fetches, []);
assert.deepEqual(timers, []);
console.log(`node import ok: ${specifier}`);
