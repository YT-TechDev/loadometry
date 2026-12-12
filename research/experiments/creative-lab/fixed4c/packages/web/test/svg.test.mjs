import assert from "node:assert/strict";
import test from "node:test";
import { ownPose } from "../dist/src/evaluator.js";
import { outerRadius, svgPreparation } from "../dist/src/svg-geometry.js";
import { motion, pose, signs } from "./fixture.mjs";

// Exact signed integers in units of 2^-1074 for every finite binary64 value.
const wire = new DataView(new ArrayBuffer(8));
function bits(value) {
  wire.setFloat64(0, value);
  return wire.getBigUint64(0);
}
function number(word) {
  wire.setBigUint64(0, word);
  return wire.getFloat64(0);
}
function units(value) {
  const word = bits(value);
  const exponent = (word >> 52n) & 2047n;
  const fraction = word & (2n ** 52n - 1n);
  const magnitude = exponent
    ? (2n ** 52n + fraction) << (exponent - 1n)
    : fraction;
  return word >> 63n ? -magnitude : magnitude;
}

const oneStep = Number.EPSILON;
const configurations = [
  [0.5, 0.75],
  [0.5, 0],
  [2 ** -10, 4],
  [1, 2 ** -30],
  [1, 3 * 2 ** -53],
  [1, 5 * 2 ** -53],
  [1, oneStep],
  [0.625, 0.28125 + oneStep],
  [0.5, Number.MIN_VALUE],
];

test("SVG envelope is the least upper binary64 sum for exact M-POSE magnitudes", () => {
  let stepped = 0;
  let capRoundedUp = false;
  let capRoundedDown = false;
  for (const [h, g] of configurations) {
    const cap = h + g;
    const idealCap = units(h) + units(g);
    capRoundedUp ||= units(cap) > idealCap;
    capRoundedDown ||= units(cap) < idealCap;
    assert.ok(
      [bits(cap) - 1n, bits(cap) + 1n].every(
        (neighbor) =>
          absolute(idealCap - units(cap)) <=
          absolute(idealCap - units(number(neighbor))),
      ),
    );
    const radius = outerRadius(h, cap);
    const sum = units(h) + units(cap);
    assert.ok(units(radius) >= sum);
    assert.ok(units(number(bits(radius) - 1n)) < sum);
    if (radius !== h + cap) stepped++;
  }
  assert.ok(capRoundedUp && capRoundedDown);
  assert.ok(stepped > 0);
  assert.equal(outerRadius(1, 1 + oneStep), 2 + 2 * oneStep);
});
function absolute(value) {
  return value < 0n ? -value : value;
}

const timed = { kind: "timed", ticks: 2_500, duration: 10_000 };
const turn = { ...timed, ticks: 10_000 };
const rest = { kind: "direct", phase: 0 };
const context = (width, height) => ({ width, height, theme: "" });
function stage(config, rho, box = context(160, 160), k = 0.9, sample = timed) {
  const prepare = svgPreparation(config, k);
  return JSON.parse(
    prepare(ownPose(pose(config.h, rho), config, sample), box, sample),
  );
}

test("Host admission rejects sign, overlap, drift, identity and cap violations before projection", () => {
  const invalid = [
    pose(motion.h, number(bits(motion.h) - 1n)),
    pose(motion.h, number(bits(motion.h + motion.g) + 1n)),
    pose(motion.h),
    pose(motion.h),
    pose(motion.h),
    pose(motion.h),
  ];
  invalid[2][0].center[1] *= -1;
  invalid[3][0].center[2] = -number(bits(motion.h) + 1n);
  invalid[4][0].sign = invalid[4][1].sign;
  invalid[5][0].halfEdge += oneStep;
  const prepare = svgPreparation(motion);
  for (const candidate of invalid)
    assert.throws(
      () => prepare(ownPose(candidate, motion, timed), context(24, 24), timed),
      /Invalid/,
    );
  assert.throws(() => ownPose(pose(motion.h), motion, turn), /center/);
});

test("binary64 contact and first positive gap choose different topology before narrowing", () => {
  const config = { ...motion, h: 1, g: oneStep };
  assert.equal(1 + oneStep / 4, 1);
  assert.equal(stage(config, 1, undefined, undefined, rest).length - 3, 3);
  assert.equal(stage(config, 1).length - 3, 3);
  assert.equal(Math.fround(1 + oneStep), 1);
  assert.equal(
    stage(config, 1 + oneStep, undefined, undefined, turn).length - 3,
    24,
  );
  assert.equal(stage({ ...motion, g: 0 }, motion.h).length - 3, 3);
  assert.equal(stage({ ...config, g: 2 ** -30 }, 1 + 2 ** -30).length - 3, 24);
});

test("submitted vertices are centered and pre-clip contained at k=.90 and k=1", () => {
  for (const [h, g] of configurations) {
    const config = { ...motion, h, g };
    for (const k of [0.9, 1]) {
      for (const [width, height] of [
        [24, 24],
        [48, 48],
        [160, 160],
        [320, 180],
        [45, 130],
        [72.55555, 48.251],
        [2 ** -125, 2 ** 23],
        [2 ** 23, 2 ** -125],
      ]) {
        const bounds = [width, height].map((size) =>
          units(Math.min(size, Math.fround(size))),
        );
        const box = context(width, height);
        for (const [rho, sample] of [
          [h, rest],
          [h + g / 2, timed],
          [h + g, turn],
        ]) {
          const faces = stage(config, rho, box, k, sample).slice(3);
          for (const quad of faces) {
            assert.equal(quad.length, 8);
            quad.forEach((value, index) => {
              assert.ok(Number.isFinite(value));
              const exact = units(value);
              assert.ok(exact >= 0n && exact <= bounds[index & 1]);
            });
          }
        }
        // At the turn the signed extreme corners realize both full spans.
        const faces = stage(config, h + g, box, k, turn).slice(3);
        const flat = faces.flat();
        const spans = [width, height].map((size, axis) => {
          const coords = flat.filter((_, index) => (index & 1) === axis);
          const lo = Math.min(...coords);
          const hi = Math.max(...coords);
          assert.ok(Math.abs((lo + hi) / size - 1) <= 2 ** -22);
          return (hi - lo) / size;
        });
        assert.ok(Math.abs(Math.max(...spans) - k) < 2 ** -18);
      }
    }
  }
});

const right = [4 / 5, 0, -3 / 5];
const eye = [3, 2, 4].map((value) => value / Math.sqrt(29));
const up = [
  eye[1] * right[2],
  eye[2] * right[0] - eye[0] * right[2],
  -eye[1] * right[0],
];
const mean = (values) => values.reduce((a, b) => a + b, 0) / values.length;
const dot = (left, right) =>
  left.reduce((sum, value, i) => sum + value * right[i], 0);

test("face centroids follow exact sign-key order and one uniform fixed orthographic fit", () => {
  const cfg = motion;
  const box = context(320, 180);
  const prepare = svgPreparation(cfg);
  const [width, height] = [box.width, box.height];
  const realRadius = cfg.h + (cfg.h + cfg.g);
  const fit =
    0.9 *
    Math.min(
      ...[right, up].map(
        (axis, i) =>
          [width, height][i] /
          (2 * realRadius * dot(axis.map(Math.abs), [1, 1, 1])),
      ),
    );
  const signVectors = signs
    .map((sign) => Array.from(sign, (char) => (char === "+" ? 1 : -1)))
    .sort((a, b) => dot(a, [3, 2, 4]) - dot(b, [3, 2, 4]));
  let priorLengths;
  for (const rho of [0.5 + oneStep, 0.875, 1.25, 0.875]) {
    const result = ownPose(pose(cfg.h, rho).reverse(), cfg, timed);
    const faces = JSON.parse(prepare(result, box, timed)).slice(3);
    const lengths = [];
    faces.forEach((face, i) => {
      const axis = i % 3;
      const center = signVectors[Math.floor(i / 3)].map(
        (sign, index) => sign * rho + (axis === index ? cfg.h : 0),
      );
      const meanX = mean(face.filter((_, index) => index % 2 === 0));
      const meanY = mean(face.filter((_, index) => index % 2 === 1));
      // The independent analytic fit omits only the subpixel inward margin.
      assert.ok(
        Math.abs(meanX - (width / 2 + fit * dot(right, center))) < 0.0002,
      );
      assert.ok(
        Math.abs(meanY - (height / 2 - fit * dot(up, center))) < 0.0002,
      );
      lengths.push(Math.hypot(face[2] - face[0], face[3] - face[1]));
    });
    if (priorLengths)
      lengths.forEach((length, i) => {
        assert.ok(Math.abs(length - priorLengths[i]) < 0.00005);
      });
    priorLengths = lengths;
    for (let i = 0; i < faces.length; i += 3) {
      const [x, y, z] = faces.slice(i, i + 3);
      // The +X/+Y/+Z corner and all three other shared vertices.
      assert.deepEqual(x.slice(4, 6), y.slice(4, 6));
      assert.deepEqual(x.slice(4, 6), z.slice(4, 6));
      assert.deepEqual(x.slice(2, 4), y.slice(6, 8));
      assert.deepEqual(x.slice(6, 8), z.slice(2, 4));
      assert.deepEqual(y.slice(2, 4), z.slice(6, 8));
    }
  }
});

test("SVG rejects invalid or unusable extents and unknown local palettes", () => {
  const prepare = svgPreparation(motion);
  const admitted = ownPose(pose(motion.h), motion, rest);
  for (const extent of [
    NaN,
    Infinity,
    -1,
    0,
    Number.MIN_VALUE,
    2 ** 24,
    Number.MAX_VALUE,
  ]) {
    assert.throws(() => prepare(admitted, context(extent, 48), rest), /extent/);
    assert.throws(() => prepare(admitted, context(48, extent), rest), /extent/);
  }
  assert.throws(
    () => prepare(admitted, { width: 48, height: 48, theme: "red" }, rest),
    /palette/,
  );
});
