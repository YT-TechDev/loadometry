// Public entry (ADR-0008, public API specification) in Node: exports, error
// model, server precedence, option admission and the P-8 matrix. Browser
// creation, enrollment and configure() are covered by the packed-package
// acceptance tests.
import assert from "node:assert/strict";
import test from "node:test";
import * as api from "../dist/src/public/index.js";

const { createLoader, LoaderError, normalizeConfig } = api;

function code(call) {
  try {
    call();
  } catch (error) {
    assert.equal(error.name, "LoaderError");
    assert.ok(error instanceof LoaderError);
    assert.ok(error instanceof Error);
    assert.equal(typeof error.message, "string");
    return error.code;
  }
  return "accepted";
}

function containsUndefined(value) {
  if (value === undefined) return true;
  if (typeof value !== "object" || value === null) return false;
  return Object.keys(value).some((key) => containsUndefined(value[key]));
}

test("public · four exports (ADR-0011 adds createCameraLoader) and one error class", () => {
  assert.deepEqual(Object.keys(api).sort(), [
    "LoaderError",
    "createCameraLoader",
    "createLoader",
    "normalizeConfig",
  ]);
  const error = new LoaderError("invalid-config", "message");
  assert.equal(error.name, "LoaderError");
  assert.equal(error.code, "invalid-config");
  assert.equal(error.message, "message");
  assert.throws(() => new LoaderError("message"), TypeError);
  assert.equal(Object.keys(LoaderError.prototype).length, 0);
  const thrown = (() => {
    try {
      normalizeConfig({});
    } catch (caught) {
      return caught;
    }
  })();
  assert.equal(thrown.code, "invalid-config");
  assert.throws(() => {
    thrown.code = "destroyed";
  }, TypeError);
});

test("public · server creation reports A before B and never enrolls", () => {
  const container = {};
  // A: options and configuration fail first, even without a document.
  assert.equal(
    code(() => createLoader(undefined)),
    "invalid-config",
  );
  assert.equal(
    code(() => createLoader([])),
    "invalid-config",
  );
  assert.equal(
    code(() => createLoader({ container, config: { preset: "cube" } })),
    "unsupported-config",
  );
  assert.equal(
    code(() =>
      createLoader({ container, config: { preset: "orbit" }, delayMs: 1.5 }),
    ),
    "invalid-config",
  );
  assert.equal(
    code(() =>
      createLoader({ container, config: { preset: "orbit" }, delayMs: 60_001 }),
    ),
    "invalid-config",
  );
  // B: valid options on a server.
  assert.equal(
    code(() => createLoader({ container, config: { preset: "orbit" } })),
    "unsupported-environment",
  );
  // The server result leaves enrollment unattempted, so it repeats.
  assert.equal(
    code(() => createLoader({ container, config: { preset: "block" } })),
    "unsupported-environment",
  );
});

test("public · options admission (P-8 for options)", () => {
  const config = { preset: "orbit" };
  const container = {};
  const cases = [
    [
      "delayMs undefined",
      { container, config, delayMs: undefined },
      "unsupported-environment",
    ],
    [
      "delayMs 60000",
      { container, config, delayMs: 60_000 },
      "unsupported-environment",
    ],
    [
      "container undefined",
      { container: undefined, config },
      "unsupported-environment",
    ],
    ["container missing", { config }, "invalid-config"],
    [
      "container missing, delayMs invalid",
      { config, delayMs: -1 },
      "invalid-config",
    ],
    [
      "container inherited",
      Object.assign(Object.create({ container }), { config }),
      "invalid-config",
    ],
    [
      "container accessor",
      Object.defineProperty({ config }, "container", {
        get: () => container,
        enumerable: true,
      }),
      "invalid-config",
    ],
    ["config undefined", { container, config: undefined }, "invalid-config"],
    ["config missing", { container }, "invalid-config"],
    ["unknown option", { container, config, extra: 1 }, "invalid-config"],
    [
      "unknown option undefined",
      { container, config, extra: undefined },
      "invalid-config",
    ],
    [
      "option accessor",
      Object.defineProperty({ container, config }, "delayMs", {
        get: () => 0,
        enumerable: true,
      }),
      "invalid-config",
    ],
    [
      "inherited option",
      Object.assign(Object.create({ config }), { container }),
      "invalid-config",
    ],
    [
      "symbol option",
      { container, config, [Symbol("x")]: 1 },
      "invalid-config",
    ],
    [
      "null prototype",
      Object.assign(Object.create(null), { container, config }),
      "unsupported-environment",
    ],
  ];
  let invoked = 0;
  const watched = Object.defineProperty({ container, config }, "delayMs", {
    get() {
      invoked++;
      return 0;
    },
    enumerable: true,
  });
  for (const [label, options, expected] of cases)
    assert.equal(
      code(() => createLoader(options)),
      expected,
      label,
    );
  assert.equal(
    code(() => createLoader(watched)),
    "invalid-config",
  );
  assert.equal(invoked, 0, "an option accessor is rejected, not invoked");
});

test("public · P-8 admission matrix through normalizeConfig", () => {
  const accepted = {
    "orbit count undefined": { preset: "orbit", object: { count: undefined } },
    "version undefined": { version: undefined, preset: "orbit" },
    "playback undefined": { preset: "orbit", playback: undefined },
    "object undefined": { preset: "orbit", object: undefined },
    "camera undefined": { preset: "orbit", camera: undefined },
    "playback.speed undefined": {
      preset: "orbit",
      playback: { speed: undefined },
    },
    "camera.motion undefined": {
      preset: "orbit",
      camera: { motion: undefined },
    },
    "angleDeg undefined": {
      preset: "orbit",
      camera: {
        motion: { type: "orbit", axis: [0, 1, 0], angleDeg: undefined },
      },
    },
    "block object track undefined": {
      preset: "block",
      object: { durationMs: undefined, gap: undefined, easing: undefined },
    },
  };
  for (const [label, input] of Object.entries(accepted)) {
    const normalized = normalizeConfig(input);
    assert.equal(containsUndefined(normalized), false, label);
    assert.equal(JSON.stringify(normalized).includes("undefined"), false);
  }
  assert.deepEqual(
    normalizeConfig({ preset: "orbit", object: { count: undefined } }),
    normalizeConfig({ preset: "orbit" }),
  );
  assert.equal(
    normalizeConfig({
      preset: "orbit",
      camera: {
        motion: { type: "orbit", axis: [0, 1, 0], angleDeg: undefined },
      },
    }).camera.motion.angleDeg,
    360,
  );

  const cycle = { preset: "orbit", object: {} };
  cycle.object.self = cycle;
  const rejected = [
    [
      "unknown key undefined",
      { preset: "orbit", extra: undefined },
      "invalid-config",
    ],
    [
      "foreign geometry undefined",
      { preset: "orbit", object: { amplitude: undefined } },
      "invalid-config",
    ],
    [
      "block camera undefined",
      { preset: "block", camera: undefined },
      "unsupported-config",
    ],
    ["block camera {}", { preset: "block", camera: {} }, "unsupported-config"],
    [
      "material undefined",
      { preset: "orbit", material: undefined },
      "unsupported-config",
    ],
    ["material {}", { preset: "orbit", material: {} }, "unsupported-config"],
    ["preset undefined", { preset: undefined }, "invalid-config"],
    ["preset missing", {}, "invalid-config"],
    [
      "orbit axis undefined",
      {
        preset: "orbit",
        camera: { motion: { type: "orbit", axis: undefined } },
      },
      "invalid-config",
    ],
    [
      "orbit axis missing",
      { preset: "orbit", camera: { motion: { type: "orbit" } } },
      "invalid-config",
    ],
    [
      "fixed durationMs undefined",
      {
        preset: "orbit",
        camera: { motion: { type: "fixed", durationMs: undefined } },
      },
      "invalid-config",
    ],
    [
      "fixed durationMs 1",
      { preset: "orbit", camera: { motion: { type: "fixed", durationMs: 1 } } },
      "invalid-config",
    ],
    [
      "named path angleDeg undefined",
      {
        preset: "orbit",
        camera: { motion: { type: "swing", angleDeg: undefined } },
      },
      "invalid-config",
    ],
    [
      "motion type undefined",
      { preset: "orbit", camera: { motion: { type: undefined } } },
      "invalid-config",
    ],
    [
      "axis component undefined",
      {
        preset: "orbit",
        camera: { motion: { type: "orbit", axis: [undefined, 1, 0] } },
      },
      "invalid-config",
    ],
    [
      "accessor returning undefined",
      Object.defineProperty({ preset: "orbit" }, "object", {
        get: () => undefined,
        enumerable: true,
      }),
      "invalid-config",
    ],
    [
      "accessor returning valid data",
      Object.defineProperty({ preset: "orbit" }, "object", {
        get: () => ({}),
        enumerable: true,
      }),
      "invalid-config",
    ],
    [
      "inherited settings",
      { preset: "orbit", object: Object.create({ count: 3 }) },
      "invalid-config",
    ],
    ["symbol key", { preset: "orbit", [Symbol("x")]: 1 }, "invalid-config"],
    ["cycle", cycle, "invalid-config"],
    [
      "non-JSON value",
      { preset: "orbit", object: { count: 3n } },
      "invalid-config",
    ],
    ["config undefined", undefined, "invalid-config"],
  ];
  for (const [label, input, expected] of rejected)
    assert.equal(
      code(() => normalizeConfig(input)),
      expected,
      label,
    );
});

test("public · snapshots are owned, detached and exportable", () => {
  const input = { preset: "orbit", object: { count: 6 } };
  const first = normalizeConfig(input);
  input.object.count = 7;
  assert.equal(first.object.count, 6);
  first.object.count = 9;
  assert.equal(
    normalizeConfig({ preset: "orbit", object: { count: 6 } }).object.count,
    6,
  );
  assert.deepEqual(normalizeConfig(JSON.parse(JSON.stringify(first))), first);
});
