import assert from "node:assert/strict";
import { test } from "node:test";
import {
  admitQuaternion,
  configuredQuaternion,
} from "../dist/src/camera-pose.js";
import {
  bindCatalogTransition,
  bindOrbitTransition,
  bindTransitionPose,
} from "../dist/src/runtime-wasm-camera.js";
import { bitsOf, records, sameBits } from "./camera-vectors.mjs";

test("Host admission matches the independent exact bits", () => {
  let count = 0;
  for (const fields of records("admit")) {
    const raw = fields.quaternion();
    const expected = fields.quaternion();
    assert.ok(sameBits(admitQuaternion(raw), expected), `${raw}`);
    assert.ok(sameBits(admitQuaternion(raw.map((v) => -v)), expected));
    count++;
  }
  assert.equal(count, 65);
  for (const invalid of [
    [0, 0, 0, 0],
    [-0, 0, -0, 0],
    [Number.NaN, 0, 0, 1],
    [Number.POSITIVE_INFINITY, 0, 0, 1],
    [1 + Number.EPSILON, 0, 0, 0],
    [0, 0, 0, -1 - Number.EPSILON],
  ])
    assert.equal(admitQuaternion(invalid), undefined);
});

test("configured-origin adapter matches exact bits and the D2 basis", () => {
  assert.equal(0.017453292519943295, Math.PI / 180);
  assert.equal(bitsOf(Math.PI / 180), 0x3f91df46a2529d39n);
  let count = 0;
  for (const fields of records("config")) {
    const [yaw, pitch, roll] = [fields.float(), fields.float(), fields.float()];
    const expected = fields.quaternion();
    const q = configuredQuaternion(yaw, pitch, roll);
    assert.ok(sameBits(q, expected), `${yaw} ${pitch} ${roll}`);
    // Independent D2 transform Rz(roll) Rx(pitch) Ry(yaw) of the basis.
    const r = (deg) => (deg * Math.PI) / 180;
    const [cz, sz, cx, sx, cy, sy] = [
      Math.cos(r(roll)),
      Math.sin(r(roll)),
      Math.cos(r(pitch)),
      Math.sin(r(pitch)),
      Math.cos(r(yaw)),
      Math.sin(r(yaw)),
    ];
    const mul = (a, b) =>
      a.map((row) =>
        [0, 1, 2].map((j) => row.reduce((s, v, k) => s + v * b[k][j], 0)),
      );
    const reference = mul(
      mul(
        [
          [cz, -sz, 0],
          [sz, cz, 0],
          [0, 0, 1],
        ],
        [
          [1, 0, 0],
          [0, cx, -sx],
          [0, sx, cx],
        ],
      ),
      [
        [cy, 0, sy],
        [0, 1, 0],
        [-sy, 0, cy],
      ],
    );
    const [x, y, z, w] = q;
    const matrix = [
      [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
      [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
      [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
    ];
    for (let i = 0; i < 3; i++)
      for (let j = 0; j < 3; j++)
        assert.ok(Math.abs(matrix[i][j] - reference[i][j]) < 2 ** -48);
    count++;
  }
  assert.equal(count, 24);
  // Exact identity for 0 and +-360 degrees.
  assert.deepEqual(configuredQuaternion(360, -360, 0), [0, 0, 0, 1]);
});

/** A fake private module whose exports write chosen records. */
function fake({ pose = [0, 0, 0, 1, 1], status = 0, frame = [] } = {}) {
  const memory = new WebAssembly.Memory({ initial: 1 });
  const values = new Float64Array(memory.buffer);
  const calls = [];
  const write = () => {
    values.set(frame, 0);
    values.set(pose, 1024);
  };
  const exports = {
    memory,
    pose_output_ptr: () => 8192,
    orbit_output_ptr: () => 0,
    catalog_output_ptr: () => 0,
    transition_pose(...args) {
      calls.push(args);
      write();
      return status;
    },
    orbit_transition(...args) {
      calls.push(args);
      write();
      return status;
    },
    catalog_transition(...args) {
      calls.push(args);
      write();
      return status;
    },
  };
  const readers = { exports: () => exports, buffer: (m) => m.buffer };
  return { exports, readers, calls };
}

const identity = { orientation: [0, 0, 0, 1], zoom: 1 };
const segment = {
  kind: "segment",
  start: identity,
  target: { orientation: [1, 0, 0, 0], zoom: 0.25 },
  durationUs: 1000,
  elapsedUs: 500,
  easing: "easeInOutCubic",
};
const fixed = { type: "fixed" };

test("private transition binders pass exact ordered scalars", () => {
  const { readers, calls } = fake({ pose: [0.5, 0.5, 0.5, 0.5, 0.625] });
  const sample = bindTransitionPose({}, readers);
  const result = sample(segment);
  assert.deepEqual(result, {
    status: "success",
    pose: { orientation: [0.5, 0.5, 0.5, 0.5], zoom: 0.625 },
  });
  assert.ok(
    Object.isFrozen(result.pose) && Object.isFrozen(result.pose.orientation),
  );
  assert.deepEqual(calls[0], [0, 0, 0, 1, 1, 1, 0, 0, 0, 0.25, 1000n, 500n, 2]);

  const orbit = fake({ pose: [0, 0, 0, 1, 1], frame: [1, 2, 3] });
  const evaluate = bindOrbitTransition({}, orbit.readers);
  const held = evaluate(
    { count: 1, radius: 1, size: 0.25 },
    { kind: "composed", raw: 7n, loop: "pingPong", easing: "easeInOutSine" },
    {
      base: { kind: "held", pose: identity },
      motion: {
        type: "orbit",
        axis: [0, 1, 0],
        angleDeg: 90,
        loop: "pingPong",
        easing: "linear",
      },
      raw: 9n,
    },
  );
  assert.deepEqual(held.frame, [[1, 2, 3]]);
  assert.deepEqual(orbit.calls[0], [
    1,
    1,
    0.25,
    7n,
    0n,
    1,
    1,
    0,
    0,
    0,
    0,
    1,
    1,
    0,
    0,
    0,
    0,
    0,
    0n,
    0n,
    0,
    8,
    0,
    1,
    0,
    90,
    9n,
    1,
    0,
  ]);

  const catalog = fake({
    pose: [0, 0, 0, 1, 0.5],
    frame: [2, 1, 0, 0.1, 0.2, 0.3, 0.04, 0.05],
  });
  const evaluateCatalog = bindCatalogTransition({}, catalog.readers);
  const result2 = evaluateCatalog(
    { preset: "wave", object: { count: 2, amplitude: 1, wavelength: 4 } },
    { kind: "direct", phase: 0 },
    { base: segment, motion: fixed, raw: 0n },
  );
  assert.equal(result2.status, "success");
  assert.equal(result2.pose.zoom, 0.5);
  assert.equal(catalog.calls[0].length, 31);
  assert.equal(catalog.calls[0][9], 1);
});

test("invalid private input fails before any Wasm call", () => {
  const { readers, calls } = fake();
  const sample = bindTransitionPose({}, readers);
  for (const corrupt of [
    { ...segment, elapsedUs: -1 },
    { ...segment, elapsedUs: 2 ** 53 },
    { ...segment, elapsedUs: 0.5 },
    { ...segment, durationUs: 60_000_001 },
    { ...segment, durationUs: -1 },
    { ...segment, easing: "bounce" },
    { ...segment, start: { orientation: [0, 0, "0", 1], zoom: 1 } },
    { ...segment, target: { orientation: [0, 0, 0, 1], zoom: 1n } },
    { kind: "held", pose: identity },
  ])
    assert.deepEqual(sample(corrupt), {
      status: "failure",
      category: "invalid-input",
    });
  assert.equal(calls.length, 0);
  const orbit = fake();
  const evaluate = bindOrbitTransition({}, orbit.readers);
  const view = {
    base: { kind: "held", pose: { orientation: [0, 0, 0, {}], zoom: 1 } },
    motion: fixed,
    raw: 0n,
  };
  assert.equal(
    evaluate(
      { count: 1, radius: 1, size: 0.25 },
      { kind: "direct", phase: 0 },
      view,
    ).status,
    "failure",
  );
  assert.equal(orbit.calls.length, 0);
});

test("Wasm failures map to categories and malformed results throw", () => {
  for (const [status, category] of [
    [1, "invalid-input"],
    [2, "internal-invariant"],
    [3, "unrepresentable-result"],
  ]) {
    const { readers } = fake({ status });
    assert.deepEqual(bindTransitionPose({}, readers)(segment), {
      status: "failure",
      category,
    });
  }
  assert.throws(
    () => bindTransitionPose({}, fake({ status: 9 }).readers)(segment),
    /status/,
  );
  for (const pose of [
    [0, 0, 0, 1, Number.NaN],
    [0, 0, 0, 1, 0.25 - 2 ** -54],
    [0, 0, 0, 1, 1 + Number.EPSILON],
    [0, 0, Number.POSITIVE_INFINITY, 1, 1],
    [0, 0, 0, 1 + Number.EPSILON, 1],
    [0, 0, 0, 0, 1],
  ])
    assert.throws(
      () => bindTransitionPose({}, fake({ pose }).readers)(segment),
      /camera pose result/,
    );
  // A held pose must come back as the exact stored copy.
  const orbit = fake({ pose: [0, 0, 0, 1, 0.5], frame: [0, 0, 1] });
  assert.throws(
    () =>
      bindOrbitTransition({}, orbit.readers)(
        { count: 1, radius: 1, size: 0.25 },
        { kind: "direct", phase: 0 },
        { base: { kind: "held", pose: identity }, motion: fixed, raw: 0n },
      ),
    /held pose result/,
  );
});

/**
 * The common result path of all three binders: run `base` against a fake
 * module returning `pose`. Held bases have no pose-only sampler.
 */
function bindings(base, pose) {
  const view = { base, motion: fixed, raw: 0n };
  const runs = [
    () =>
      bindOrbitTransition({}, fake({ pose, frame: [0, 0, 1] }).readers)(
        { count: 1, radius: 1, size: 0.25 },
        { kind: "direct", phase: 0 },
        view,
      ),
    () =>
      bindCatalogTransition(
        {},
        fake({ pose, frame: [2, 1, 0, 0.1, 0.2, 0.3, 0.04, 0.05] }).readers,
      )(
        { preset: "wave", object: { count: 2, amplitude: 1, wavelength: 4 } },
        { kind: "direct", phase: 0 },
        view,
      ),
  ];
  if (base.kind === "segment")
    runs.push(() => bindTransitionPose({}, fake({ pose }).readers)(base));
  return runs;
}

const accepts = (base, pose) => {
  for (const run of bindings(base, pose)) {
    const result = run();
    assert.equal(result.status, "success");
    assert.ok(sameBits([...result.pose.orientation, result.pose.zoom], pose));
  }
};
const rejects = (base, pose, pattern) => {
  for (const run of bindings(base, pose)) assert.throws(run, pattern);
};

test("pose results satisfy the M1 unit, canonical and signed-zero invariants", () => {
  // Interior sample: no exact-copy obligation, only the pose invariants.
  const bound = 2 ** -46;
  for (const pose of [
    [0.5, 0.5, 0.5, 0.5, 0.625],
    [1, 0, 0, 0, 0.5],
    [0, 0.6, 0.8, 0, 0.5],
    [0, 0, 1, 0, 0.5],
    [0, 0, 0, 1 - bound, 0.5],
    [2 ** -23, 0, 0, 1, 0.5],
  ])
    accepts(segment, pose);
  for (const pose of [
    [0.5, 0, 0, 0, 0.5],
    [0, 0, 0, 0.5, 0.5],
    [0, 0, 0, 1 - bound - 2 ** -53, 0.5],
    [2 ** -22, 0, 0, 1, 0.5],
    [0, 0, 0, -1, 0.5],
    [-1, 0, 0, 0, 0.5],
    [0, -0.6, 0.8, 0, 0.5],
    [0, 0, -1, 0, 0.5],
    [-0, 0, 0, 1, 0.5],
    [0, -0, 0, 1, 0.5],
    [0, 0, -0, 1, 0.5],
    [1, 0, 0, -0, 0.5],
  ])
    rejects(segment, pose, /camera pose result/);
});

test("stored poses come back as exact component copies", () => {
  const start = { orientation: [0, 0.6, 0, 0.8], zoom: 0.75 };
  const target = { orientation: [1, 0, 0, 0], zoom: 0.25 };
  const ends = { ...segment, start, target, durationUs: 1000 };
  const copy = ({ orientation, zoom }) => [...orientation, zoom];

  const held = { kind: "held", pose: start };
  accepts(held, copy(start));
  for (const pose of [copy(target), [0, 0.6, 0, 0.8, 0.5]])
    rejects(held, pose, /held pose result/);
  // Numeric equality would accept +0 for a stored -0.
  rejects(
    { kind: "held", pose: { orientation: [-0, 0, 0, 1], zoom: 1 } },
    [0, 0, 0, 1, 1],
    /held pose result/,
  );

  const first = { ...ends, elapsedUs: 0 };
  accepts(first, copy(start));
  for (const pose of [copy(target), [0, 0.6, 0, 0.8, 0.5]])
    rejects(first, pose, /endpoint pose result/);
  for (const elapsedUs of [1000, 5000]) {
    const last = { ...ends, elapsedUs };
    accepts(last, copy(target));
    for (const pose of [copy(start), [1, 0, 0, 0, 0.5]])
      rejects(last, pose, /endpoint pose result/);
  }
  // Zero duration has no interior: elapsed 0 already returns the target.
  for (const elapsedUs of [0, 7]) {
    const zero = { ...ends, durationUs: 0, elapsedUs };
    accepts(zero, copy(target));
    rejects(zero, copy(start), /endpoint pose result/);
  }
  // A running interior may return any valid pose, including either endpoint.
  accepts({ ...ends, elapsedUs: 500 }, copy(start));
});

test("binders require their private exports", () => {
  const { exports, readers } = fake();
  delete exports.orbit_transition;
  assert.throws(() => bindOrbitTransition({}, readers), /Orbit transition/);
  delete exports.transition_pose;
  assert.throws(() => bindTransitionPose({}, readers), /camera transition/);
  assert.throws(() => bindCatalogTransition({}, readers), /camera transition/);
});
