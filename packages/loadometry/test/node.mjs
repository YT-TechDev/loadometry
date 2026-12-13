// Node acceptance for items 1, 3 and 5 against the extracted packed tarball:
// exports and error model, server precedence (A > B), the P-8 matrix through
// normalizeConfig and options admission, import purity in a fresh process and
// (Phase 5B-R2) import without optional host capabilities.
// Usage: node packages/loadometry/test/node.mjs [--out <json>]
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { pathToFileURL } from "node:url";
import { code, containsUndefined, matrix } from "./pages/p8.js";
import { extracted } from "./package.mjs";

const args = process.argv.slice(2);
const outIndex = args.indexOf("--out");
const outFile = outIndex < 0 ? undefined : args[outIndex + 1];
const { dir } = await extracted();
const entry = pathToFileURL(`${dir}dist/index.js`).href;
const results = [];
const check = async (item, name, run) => {
  try {
    const details = await run();
    results.push({ engine: "node", item, name, pass: true, details });
    console.log(`PASS node #${item} ${name}`);
  } catch (error) {
    results.push({
      engine: "node",
      item,
      name,
      pass: false,
      error: String(error?.stack ?? error),
    });
    console.log(`FAIL node #${item} ${name}\n  ${error?.message}`);
  }
};
const expect = (condition, message, details) => {
  if (!condition) throw new Error(`${message}: ${JSON.stringify(details)}`);
};

// Import purity first, in a fresh process that instruments before importing.
await check(
  5,
  "import does no timer, network or Wasm work and changes no global",
  () => {
    const script = `
    // Node's own undici compiles its llhttp Wasm lazily, so calls are
    // attributed by stack: package calls carry the entry URL. Other calls are
    // recorded with their first stack frames.
    const entry = ${JSON.stringify(entry)};
    const counts = {};
    const unattributed = [];
    const note = (key) => {
      const stack = new Error().stack ?? "";
      if (stack.includes(entry)) counts[key] = (counts[key] ?? 0) + 1;
      else unattributed.push([key, stack.split("\\n").slice(2, 4).map((line) => line.trim()).join(" < ")]);
    };
    const wrap = (owner, key) => {
      const original = owner[key];
      if (typeof original !== "function") return;
      owner[key] = new Proxy(original, {
        apply(target, self, args) { note(key); return Reflect.apply(target, self, args); },
        construct(target, args, newTarget) { note(key); return Reflect.construct(target, args, newTarget); },
      });
    };
    // fetch is not wrapped: touching Node's lazy fetch loads undici, which
    // changes globals itself. Network APIs are checked statically instead.
    for (const key of ["setTimeout", "setInterval", "setImmediate", "queueMicrotask"]) wrap(globalThis, key);
    for (const key of ["compile", "instantiate", "compileStreaming", "instantiateStreaming", "Module", "Instance", "validate"]) wrap(WebAssembly, key);
    wrap(process, "nextTick");
    const surfaces = [["globalThis", globalThis], ["Object.prototype", Object.prototype], ["Function.prototype", Function.prototype], ["Array.prototype", Array.prototype], ["String.prototype", String.prototype], ["Promise.prototype", Promise.prototype], ["WebAssembly", WebAssembly], ["Reflect", Reflect], ["Object", Object]];
    const snapshot = () => {
      const map = new Map();
      for (const [name, owner] of surfaces)
        for (const key of Reflect.ownKeys(owner)) map.set(name + "." + String(key), Object.getOwnPropertyDescriptor(owner, key));
      return map;
    };
    // Reading the descriptor of Node's lazy FormData global loads undici,
    // which adds globals of its own: materialize once, then take the baseline.
    snapshot();
    await new Promise((resolve) => setImmediate(resolve));
    const before = snapshot();
    const module = await import(entry);
    await new Promise((resolve) => setImmediate(resolve));
    const after = snapshot();
    delete counts.setImmediate;
    const unrelated = unattributed.filter(([key]) => key !== "setImmediate");
    const changes = [];
    for (const [key, d] of after) {
      const b = before.get(key);
      if (!b) changes.push("added " + key);
      else if (!Object.is(b.value, d.value) || b.get !== d.get || b.set !== d.set) changes.push("changed " + key);
    }
    for (const key of before.keys()) if (!after.has(key)) changes.push("removed " + key);
    console.log(JSON.stringify({ counts, unattributed: unrelated, changes, exports: Object.keys(module).sort(), window: typeof window }));
  `;
    const output = execFileSync(
      process.execPath,
      ["--input-type=module", "-e", script],
      { encoding: "utf8" },
    );
    const result = JSON.parse(output.trim().split("\n").at(-1));
    expect(
      Object.keys(result.counts).length === 0,
      "calls during import",
      result.counts,
    );
    expect(result.changes.length === 0, "global changes", result.changes);
    expect(result.window === "undefined", "no window in Node", result.window);
    const source = readFileSync(`${dir}dist/index.js`, "latin1");
    const tokens = [
      "fetch",
      "XMLHttpRequest",
      "import(",
      "WebSocket",
      "sendBeacon",
      "EventSource",
      "Worker",
      "eval(",
      "Function(",
      "importScripts",
    ];
    const present = tokens.filter((token) => source.includes(token));
    expect(
      present.length === 0,
      "network, worker or eval tokens in the entry",
      present,
    );
    return { ...result, absentTokens: tokens };
  },
);

// F02: importing must not need optional host capabilities. Each set is
// deleted in a fresh process before the import.
for (const removed of [
  ["AbortController"],
  ["WebAssembly"],
  ["AbortController", "AbortSignal", "WebAssembly", "atob"],
])
  await check(
    5,
    `import without ${removed.join(", ")} succeeds and keeps the admission order`,
    () => {
      const script = `
    const removed = ${JSON.stringify(removed)};
    for (const name of removed) delete globalThis[name];
    const out = { missing: removed.filter((name) => !(name in globalThis)) };
    const code = (call) => {
      try { call(); return "accepted"; }
      catch (error) { return error?.name === "LoaderError" ? error.code : "other:" + error?.name + ":" + error?.message; }
    };
    try {
      const L = await import(${JSON.stringify(entry)});
      out.exports = Object.keys(L).sort();
      out.normalize = code(() => L.normalizeConfig({ preset: "orbit" }));
      out.invalidConfig = code(() => L.createLoader({ container: {}, config: { preset: "orbit", object: { size: -1 } } }));
      out.unsupportedPreset = code(() => L.createLoader({ container: {}, config: { preset: "none" } }));
      out.missingContainer = code(() => L.createLoader({ config: { preset: "orbit" } }));
      out.valid = code(() => L.createLoader({ container: {}, config: { preset: "orbit" } }));
    } catch (error) {
      out.importError = String(error);
    }
    console.log(JSON.stringify(out));
  `;
      const output = execFileSync(
        process.execPath,
        ["--input-type=module", "-e", script],
        { encoding: "utf8" },
      );
      const result = JSON.parse(output.trim().split("\n").at(-1));
      expect(
        result.missing.length === removed.length,
        "globals were not removed",
        result,
      );
      expect(result.importError === undefined, "import failed", result);
      expect(
        JSON.stringify(result.exports) ===
          JSON.stringify([
            "LoaderError",
            "createCameraLoader",
            "createLoader",
            "normalizeConfig",
          ]) &&
          result.normalize === "accepted" &&
          result.invalidConfig === "invalid-config" &&
          result.unsupportedPreset === "unsupported-config" &&
          result.missingContainer === "invalid-config" &&
          result.valid === "unsupported-environment",
        "admission order without the capability",
        result,
      );
      return result;
    },
  );

const L = await import(entry);

await check(1, "exactly four exports (ADR-0011) and the LoaderError model", () => {
  const exports = Object.keys(L).sort();
  expect(
    JSON.stringify(exports) ===
      JSON.stringify([
        "LoaderError",
        "createCameraLoader",
        "createLoader",
        "normalizeConfig",
      ]),
    "exports",
    exports,
  );
  let error;
  try {
    L.normalizeConfig({});
  } catch (caught) {
    error = caught;
  }
  expect(
    error instanceof L.LoaderError && error instanceof Error,
    "class",
    error,
  );
  expect(
    error.name === "LoaderError" && error.code === "invalid-config",
    "fields",
    error,
  );
  const descriptor = Object.getOwnPropertyDescriptor(error, "code");
  expect(
    descriptor.writable === false && descriptor.configurable === false,
    "read-only code",
    descriptor,
  );
  return { exports, name: error.name, code: error.code };
});

await check(1, "direct LoaderError construction for every public code", () => {
  const codes = [
    "invalid-config",
    "unsupported-config",
    "invalid-container",
    "unsupported-environment",
    "initialization",
    "evaluation",
    "presentation",
    "clock",
    "destroyed",
  ];
  assert.deepEqual(Object.getOwnPropertyDescriptor(L.LoaderError.prototype, "name"), {
    value: "LoaderError",
    writable: true,
    enumerable: false,
    configurable: true,
  });
  for (const code of codes) {
    const message = `Details for ${code}`;
    const error = new L.LoaderError(code, message);
    assert.ok(error instanceof L.LoaderError && error instanceof Error);
    assert.equal(error.name, "LoaderError");
    assert.equal(error.message, message);
    assert.deepEqual(Object.getOwnPropertyDescriptor(error, "message"),
      Object.getOwnPropertyDescriptor(new Error(message), "message"));
    assert.deepEqual(Object.getOwnPropertyDescriptor(error, "code"), {
      value: code,
      writable: false,
      enumerable: true,
      configurable: false,
    });
  }
  assert.equal(new L.LoaderError("invalid-config", "").message, "");
  return { codes };
});

await check(1, "LoaderError rejects invalid arguments without coercion", () => {
  const mustNotCoerce = {
    [Symbol.toPrimitive]() {
      assert.fail("constructor coerced an input");
    },
  };
  const inputs = [
    [],
    ["test"],
    ["invalid-config"],
    [undefined, "test"],
    ["unknown", "test"],
    ["__proto__", "test"],
    [mustNotCoerce, "test"],
    [Symbol("invalid-config"), "test"],
    ["invalid-config", undefined],
    ["invalid-config", null],
    ["invalid-config", 42],
    ["invalid-config", mustNotCoerce],
  ];
  for (const args of inputs) {
    assert.throws(
      () => new L.LoaderError(...args),
      (error) => Object.getPrototypeOf(error) === TypeError.prototype,
    );
  }
  return { cases: inputs.length };
});

await check(3, "Orbit spacing below, at and above count six", () => {
  const cases = [
    { count: 1, radius: 1, size: 0.5, accepted: true },
    { count: 5, radius: 1, size: 0.5, accepted: true },
    { count: 5, radius: 0.5, size: 0.25000000000000006, accepted: false },
    { count: 6, radius: 1, size: 0.49999999999999994, accepted: true },
    { count: 6, radius: 1, size: 0.5, accepted: false },
    { count: 7, radius: 1, size: 0.43388373911755806, accepted: true },
    { count: 7, radius: 1, size: 0.4338837391175581, accepted: false },
    { count: 7, radius: 1, size: 0.45, accepted: false },
  ];
  for (const { accepted, ...object } of cases) {
    const normalize = () => L.normalizeConfig({ preset: "orbit", object });
    if (accepted) assert.equal(normalize().object.size, object.size);
    else assert.throws(normalize, (error) =>
      error instanceof L.LoaderError && error.code === "invalid-config");
  }
  return { cases: cases.length };
});

await check(
  1,
  "server creation: B is unsupported-environment and A takes precedence",
  () => {
    const rows = {
      "valid config, container undefined": code(() =>
        L.createLoader({ container: undefined, config: { preset: "orbit" } }),
      ),
      "valid config, object container": code(() =>
        L.createLoader({ container: {}, config: { preset: "orbit" } }),
      ),
      repeated: code(() =>
        L.createLoader({ container: {}, config: { preset: "block" } }),
      ),
      "invalid config (A > B)": code(() =>
        L.createLoader({ container: {}, config: {} }),
      ),
      "unsupported config (A > B)": code(() =>
        L.createLoader({
          container: {},
          config: { preset: "orbit", material: {} },
        }),
      ),
      "options null (A)": code(() => L.createLoader(null)),
      // Phase 5B-R1: a missing own container is an options-shape failure.
      "container missing (A > B)": code(() =>
        L.createLoader({ config: { preset: "orbit" } }),
      ),
      "container inherited (A > B)": code(() =>
        L.createLoader(
          Object.assign(Object.create({ container: {} }), {
            config: { preset: "orbit" },
          }),
        ),
      ),
      "container accessor (A > B)": code(() =>
        L.createLoader(
          Object.defineProperty({ config: { preset: "orbit" } }, "container", {
            enumerable: true,
            get: () => ({}),
          }),
        ),
      ),
    };
    const expected = {
      "valid config, container undefined": "unsupported-environment",
      "valid config, object container": "unsupported-environment",
      repeated: "unsupported-environment",
      "invalid config (A > B)": "invalid-config",
      "unsupported config (A > B)": "unsupported-config",
      "options null (A)": "invalid-config",
      "container missing (A > B)": "invalid-config",
      "container inherited (A > B)": "invalid-config",
      "container accessor (A > B)": "invalid-config",
    };
    for (const [row, value] of Object.entries(expected))
      expect(rows[row] === value, row, rows[row]);
    return rows;
  },
);

await check(
  1,
  "server creation: createCameraLoader shares createLoader's precedence (ADR-0011)",
  () => {
    const inputs = [
      { container: undefined, config: { preset: "orbit" } },
      { container: {}, config: { preset: "block" } },
      { container: {}, config: {} },
      { container: {}, config: { preset: "orbit", material: {} } },
      null,
      { config: { preset: "orbit" } },
    ];
    const rows = inputs.map((input) => [
      code(() => L.createLoader(input)),
      code(() => L.createCameraLoader(input)),
    ]);
    expect(
      rows.every(([legacy, camera]) => legacy === camera) &&
        rows[0][1] === "unsupported-environment" &&
        rows[2][1] === "invalid-config",
      "same codes",
      rows,
    );
    return rows;
  },
);

await check(
  3,
  "P-8 matrix through normalizeConfig and options admission",
  () => {
    const { accepted, rejected, options, reads } = matrix();
    const rows = {};
    const failures = [];
    for (const [label, input] of accepted) {
      const normalized = L.normalizeConfig(input);
      const reference = L.normalizeConfig(JSON.parse(JSON.stringify(input)));
      const ok =
        !containsUndefined(normalized) &&
        JSON.stringify(normalized) === JSON.stringify(reference);
      rows[label] = ok ? "accepted" : "mismatch";
      if (!ok) failures.push(label);
    }
    for (const [label, input, expected] of rejected) {
      rows[label] = code(() => L.normalizeConfig(input));
      if (rows[label] !== expected) failures.push(label);
    }
    // Options in Node: step B follows admission, so admitted options report
    // unsupported-environment instead of the browser's container outcome.
    const server = {
      accepted: "unsupported-environment",
      "invalid-container": "unsupported-environment",
    };
    for (const [label, input, expected] of options({})) {
      const got = code(() => L.createLoader(input));
      rows[`options: ${label}`] = got;
      if (got !== (server[expected] ?? expected))
        failures.push(`options: ${label}`);
    }
    if (reads.accessor !== 0 || reads.option !== 0)
      failures.push("accessor invoked");
    expect(failures.length === 0, "rows", failures);
    return rows;
  },
);

const failed = results.filter((result) => !result.pass);
if (outFile) {
  await mkdir(dirname(outFile), { recursive: true });
  await writeFile(
    outFile,
    `${JSON.stringify({ node: process.version, results }, null, 2)}\n`,
  );
}
console.log(
  `${results.length - failed.length} passed, ${failed.length} failed`,
);
process.exitCode = failed.length === 0 ? 0 : 1;
