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

test("config · D1 inputs retain their defaults across D2 JSON import", () => {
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
    camera: {
      yawDeg: 20,
      pitchDeg: 25,
      rollDeg: 0,
      zoom: 1,
      motion: { type: "fixed" },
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

test("config · unsupported versions, presets, paths and combinations fail explicitly", () => {
  const cases = [
    { preset: "block", version: 2 },
    { preset: "helix" },
    { preset: "block", object: { loop: "repeat" } },
    { preset: "block", camera: { motion: { type: "fixed" } } },
    { preset: "block", material: { opacity: 1 } },
    { preset: "orbit", material: { opacity: 1 } },
    { preset: "orbit", camera: { motion: { type: "spiral" } } },
    { preset: "orbit", camera: { motion: { type: "swing", loop: "repeat" } } },
    {
      preset: "orbit",
      camera: {
        motion: {
          type: "orbit",
          axis: [0, 1, 0],
          angleDeg: 359,
          loop: "repeat",
        },
      },
    },
  ];
  for (const input of cases)
    rejects(input, "unsupported-config", JSON.stringify(input));
});

test("config · D2 names, timing defaults and closing paths round-trip", () => {
  const block = normalizeConfig({
    preset: "block",
    playback: { speed: 0.1, direction: "reverse" },
    object: {
      gap: 0,
      loop: "repeat",
      easing: "easeInOutCubic",
      phase: 0.75,
      rate: 5,
    },
  });
  assert.equal(block.object.loop, "repeat");
  assert.equal(block.object.easing, "easeInOutCubic");
  assert.equal(block.object.phase, 0.75);
  assert.equal(block.object.rate, 5);
  assert.deepEqual(block.playback, { speed: 0.1, direction: "reverse" });
  assert.deepEqual(normalizeConfig(JSON.parse(JSON.stringify(block))), block);

  for (const type of [
    "left",
    "right",
    "up",
    "down",
    "diagonalRight",
    "diagonalLeft",
    "swing",
  ]) {
    const config = normalizeConfig({
      preset: "orbit",
      object: { durationMs: 1400, loop: "pingPong", easing: "easeInOutSine" },
      camera: { zoom: 0.25, rollDeg: -360, motion: { type } },
    });
    assert.deepEqual(config.camera.motion, {
      type,
      durationMs: 5000,
      rate: 1,
      phase: 0,
      easing: "linear",
      loop: type === "swing" ? "pingPong" : "repeat",
    });
    assert.equal(config.object.durationMs, 1400);
    assert.equal(config.camera.zoom, 0.25);
    assert.equal(config.camera.rollDeg, -360);
    assert.deepEqual(
      normalizeConfig(JSON.parse(JSON.stringify(config))),
      config,
    );
  }
  for (const [angleDeg, loop] of [
    [0, "repeat"],
    [60, "pingPong"],
    [360, "repeat"],
  ]) {
    const config = normalizeConfig({
      preset: "orbit",
      camera: { motion: { type: "orbit", axis: [1, 0, 0], angleDeg } },
    });
    assert.equal(config.camera.motion.loop, loop);
  }
});

test("config · custom axis validation rejects holes, accessors and extraneous properties", () => {
  const input = (axis) => ({
    preset: "orbit",
    camera: { motion: { type: "orbit", axis } },
  });
  let read = false;
  const accessor = Object.defineProperty([0, 1, 0], "1", {
    get() {
      read = true;
      return 1;
    },
  });
  const hidden = Object.defineProperty([0, 1, 0], "1", { enumerable: false });
  const hole = [1, 0, 0];
  delete hole[1];
  for (const axis of [
    [0, 0, 0],
    [0, 1],
    [0, 1, 0, 0],
    [0, 1, Infinity],
    [0, 2, 0],
    ["0", 1, 0],
    { 0: 0, 1: 1, 2: 0, length: 3 },
    Object.assign([0, 1, 0], { toJSON: () => [0, 1, 0] }),
    Object.assign([0, 1, 0], { [Symbol()]: 1 }),
    Object.setPrototypeOf([0, 1, 0], {}),
    accessor,
    hidden,
    hole,
  ]) {
    rejects(input(axis), "invalid-config");
  }
  assert.equal(read, false);
  const foreignAxis = runInNewContext("[-0, Number.MIN_VALUE, 0]");
  const raw = input(foreignAxis);
  const config = normalizeConfig(raw);
  foreignAxis[1] = 1;
  raw.camera.motion.type = "fixed";
  const snapshot = snapshotConfig(config);
  snapshot.camera.motion.axis[1] = -1;
  assert.deepEqual(config.camera.motion.axis, [0, Number.MIN_VALUE, 0]);
  assert.deepEqual(normalizeConfig(JSON.parse(JSON.stringify(config))), config);
});

test("config · camera and playback bounds reject malformed values", () => {
  for (const config of [
    { playback: { speed: 0.0999 } },
    { playback: { speed: 5.0001 } },
    { object: { phase: 1 } },
    { object: { rate: -1 } },
    { camera: { yawDeg: 360.1 } },
    { camera: { pitchDeg: -361 } },
    { camera: { rollDeg: NaN } },
    { camera: { zoom: 0.24 } },
    { camera: { zoom: 1.01 } },
    { camera: { motion: {} } },
    { camera: { motion: undefined } },
    { camera: { motion: { type: "fixed", phase: 0 } } },
    { camera: { motion: { type: "left", angleDeg: 360 } } },
    { camera: { motion: { type: "orbit", angleDeg: 360 } } },
    { camera: { motion: { type: "orbit", axis: [1, 0, 0], angleDeg: -1 } } },
  ])
    rejects({ preset: "orbit", ...config }, "invalid-config");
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
