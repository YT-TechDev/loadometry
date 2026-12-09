import assert from "node:assert/strict";
import test from "node:test";
import { runInNewContext } from "node:vm";
import {
  LoaderConfigError,
  normalizeConfig,
  snapshotConfig,
} from "../dist/src/config.js";

function rejects(input, code, label) {
  assert.throws(
    () => normalizeConfig(input),
    (error) =>
      error instanceof LoaderConfigError &&
      error.code === code &&
      error.message.length > 0,
    label,
  );
}

test("D1 config · defaults are explicit and reimport without view overrides", () => {
  const block = normalizeConfig({ preset: "block" });
  const orbit = normalizeConfig({ preset: "orbit" });
  const playback = { speed: 1, direction: "forward" };
  assert.deepEqual(block, {
    version: 1,
    preset: "block",
    playback,
    object: {
      durationMs: 1500,
      phase: 0,
      rate: 1,
      loop: "pingPong",
      easing: "easeInOutSine",
      halfEdge: 0.5,
      gap: 0.75,
    },
  });
  assert.deepEqual(orbit, {
    version: 1,
    preset: "orbit",
    playback,
    object: {
      durationMs: 1500,
      phase: 0,
      rate: 1,
      loop: "repeat",
      easing: "linear",
      count: 8,
      radius: 1.5,
      size: 0.25,
    },
  });
  for (const config of [block, orbit]) {
    assert.deepEqual(
      normalizeConfig(JSON.parse(JSON.stringify(config))),
      config,
    );
  }
  const foreign = runInNewContext(
    '({ preset: "orbit", object: { count: 4 } })',
  );
  assert.equal(normalizeConfig(foreign).object.count, 4);
});

test("D1 config · each snapshot owns normalized preset and playback data", () => {
  const object = Object.assign(Object.create(null), {
    durationMs: 4_294_967,
    easing: "linear",
    gap: -0,
    halfEdge: 1 / 1024,
    phase: -0,
  });
  const playback = Object.assign(Object.create(null), { speed: 1 });
  const raw = Object.assign(Object.create(null), {
    preset: "block",
    object,
    playback,
  });
  const config = normalizeConfig(raw);
  raw.preset = "orbit";
  object.durationMs = 1;
  playback.speed = 5;
  const snapshot = snapshotConfig(config);
  snapshot.object.halfEdge = 1;
  snapshot.playback.speed = 2;
  assert.notStrictEqual(config, snapshot);
  assert.deepEqual(config.playback, { speed: 1, direction: "forward" });
  assert.deepEqual(config.object, {
    durationMs: 4_294_967,
    phase: 0,
    rate: 1,
    loop: "pingPong",
    easing: "linear",
    halfEdge: 1 / 1024,
    gap: 0,
  });
  assert.deepEqual(normalizeConfig(JSON.parse(JSON.stringify(config))), config);
});

test("D1 config · typed rejection of malformed or non-JSON data", () => {
  const cases = [
    ["array", []],
    ["missing preset", {}],
    ["string version", { preset: "block", version: "1" }],
    ["explicit undefined", { preset: "block", object: undefined }],
    ["explicit undefined on Orbit", { preset: "orbit", object: undefined }],
    ["null playback", { preset: "block", playback: null }],
    ["unknown key", { preset: "block", durationMs: 10 }],
    ["wrong preset key", { preset: "orbit", object: { halfEdge: 0.5 } }],
    [
      "mixed preset keys",
      { preset: "orbit", object: { radius: 1.5, halfEdge: 0.5 } },
    ],
    ["infinite number", { preset: "block", object: { gap: Infinity } }],
    ["coercion", { preset: "orbit", object: { count: "8" } }],
    ["fractional count", { preset: "orbit", object: { count: 3.5 } }],
    [
      "duration overflow",
      { preset: "block", object: { durationMs: 4_294_968 } },
    ],
    ["non-JSON value", { preset: "block", object: { halfEdge: 1n } }],
    ["nonfinite number", { preset: "block", object: { halfEdge: NaN } }],
    ["unrecognized loop", { preset: "block", object: { loop: "bounce" } }],
    ["inherited field", Object.create({ preset: "block" })],
    ["symbol key", { preset: "block", [Symbol()]: 1 }],
    [
      "nonenumerable data",
      Object.defineProperty({}, "preset", { value: "orbit" }),
    ],
  ];
  const cyclic = { preset: "block", object: {} };
  cyclic.object.durationMs = cyclic;
  cases.push(["cycle", cyclic]);
  for (const [label, input] of cases) rejects(input, "invalid-config", label);

  let called = false;
  rejects(
    {
      preset: "orbit",
      object: {
        get size() {
          called = true;
          return 0.25;
        },
      },
    },
    "invalid-config",
    "accessor",
  );
  assert.equal(called, false);
});

test("D1 config · unavailable version, presets and settings fail explicitly", () => {
  const cases = [
    { preset: "block", version: 2 },
    { preset: "helix" },
    { preset: "block", playback: { speed: 1.2 } },
    { preset: "block", playback: { direction: "reverse" } },
    { preset: "block", object: { rate: 2 } },
    { preset: "orbit", object: { phase: 0.1 } },
    { preset: "block", object: { loop: "repeat" } },
    { preset: "orbit", object: { loop: "pingPong" } },
    { preset: "block", object: { easing: "easeInOutCubic" } },
    { preset: "orbit", object: { easing: "easeInOutSine" } },
    { preset: "orbit", camera: { motion: { type: "fixed" } } },
    { preset: "block", material: { opacity: 1 } },
  ];
  for (const input of cases)
    rejects(input, "unsupported-config", JSON.stringify(input));
});

test("D1 config · Orbit rejects contact and overlap at the hexagon boundary", () => {
  // A regular hexagon has chord length equal to the ring radius.
  const orbit = (size) => ({
    preset: "orbit",
    object: { count: 6, radius: 1, size },
  });
  assert.equal(
    normalizeConfig(orbit(0.5 - Number.EPSILON)).object.size,
    0.5 - Number.EPSILON,
  );
  rejects(orbit(0.5), "invalid-config", "hexagon contact");
  rejects(
    { preset: "orbit", object: { count: 12, radius: 1, size: 0.3 } },
    "invalid-config",
    "disks would overlap in the ring plane",
  );
  rejects(
    { preset: "orbit", object: { count: 1, radius: 0.25, size: 0.25 } },
    "invalid-config",
    "relative size applies to a single sphere",
  );
  const orbitConfig = normalizeConfig({
    preset: "orbit",
    object: { count: 32, radius: 3, size: 0.05, durationMs: 1 },
  });
  assert.deepEqual(
    normalizeConfig(JSON.parse(JSON.stringify(snapshotConfig(orbitConfig)))),
    orbitConfig,
  );
});
