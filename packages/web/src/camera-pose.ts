/**
 * Private Host-side M1 quaternion arithmetic for the accepted camera
 * transition contract (ADR-0011). Phase 8F-1 provides it for the private
 * binding and its validation only; no runtime path imports it yet.
 *
 * Quaternions are XYZW (scalar last), right-handed active rotations of column
 * vectors. Every expression keeps the normative binary64 operation order:
 * JavaScript numbers round each operation separately, never fuse or
 * reassociate, and Math.sqrt is correctly rounded.
 */
import { freeze } from "./intrinsics.js";

export type Quaternion = readonly [x: number, y: number, z: number, w: number];

const abs = Math.abs;
const floor = Math.floor;
const sqrt = Math.sqrt;
const finite = Number.isFinite;
/** binary64 0x1.1df46a2529d39p-6 (pi / 180). */
const radiansPerDegree = 0.017453292519943295;

const positiveZero = (value: number): number => (value === 0 ? 0 : value);

/** N(q). The caller guarantees finite components, not all zero. */
export function normalizeQuaternion(q: Quaternion): Quaternion {
  const x = q[0];
  const y = q[1];
  const z = q[2];
  const w = q[3];
  let m = abs(x);
  if (abs(y) > m) m = abs(y);
  if (abs(z) > m) m = abs(z);
  if (abs(w) > m) m = abs(w);
  const sx = x / m;
  const sy = y / m;
  const sz = z / m;
  const sw = w / m;
  const norm = sqrt(sx * sx + sy * sy + sz * sz + sw * sw);
  return freeze([sx / norm, sy / norm, sz / norm, sw / norm] as const);
}

/** C(q): first nonzero of (w, x, y, z) positive; signed zeros become +0. */
export function canonicalQuaternion(q: Quaternion): Quaternion {
  const x = q[0];
  const y = q[1];
  const z = q[2];
  const w = q[3];
  const lead = w !== 0 ? w : x !== 0 ? x : y !== 0 ? y : z;
  const sign = lead < 0 ? -1 : 1;
  return freeze([
    positiveZero(sign * x),
    positiveZero(sign * y),
    positiveZero(sign * z),
    positiveZero(sign * w),
  ] as const);
}

const inUnit = (value: number) => finite(value) && value >= -1 && value <= 1;

/**
 * Arithmetic external admission C(N(q)) of four finite numbers in [-1, 1],
 * not all zero; undefined otherwise. Tuple-shape admission (holes, accessors,
 * extra keys) belongs to the later Host command integration.
 */
export function admitQuaternion(q: Quaternion): Quaternion | undefined {
  const x = q[0];
  const y = q[1];
  const z = q[2];
  const w = q[3];
  if (!inUnit(x) || !inUnit(y) || !inUnit(z) || !inUnit(w)) return undefined;
  if (x === 0 && y === 0 && z === 0 && w === 0) return undefined;
  return canonicalQuaternion(normalizeQuaternion([x, y, z, w]));
}

/** Hamilton product a * b in the M1 operation order, unnormalized. */
function multiply(a: Quaternion, b: Quaternion): Quaternion {
  const ax = a[0];
  const ay = a[1];
  const az = a[2];
  const aw = a[3];
  const bx = b[0];
  const by = b[1];
  const bz = b[2];
  const bw = b[3];
  return [
    aw * bx + bw * ax + (ay * bz - az * by),
    aw * by + bw * ay + (az * bx - ax * bz),
    aw * bz + bw * az + (ax * by - ay * bx),
    aw * bw - (ax * bx + ay * by + az * bz),
  ];
}

/** Deterministic (sin, cos) of half of an angle in degrees, without Math.sin. */
function halfTurn(degrees: number): readonly [number, number] {
  if (degrees === 0 || degrees === 360 || degrees === -360) return [0, 1];
  const h = degrees / 2;
  const k = floor(h / 90 + 0.5);
  const r = (h - 90 * k) * radiansPerDegree;
  const square = r * r;
  let sineTerm = r;
  let sine = r;
  let cosineTerm = 1;
  let cosine = 1;
  for (let n = 1; n <= 9; n++) {
    sineTerm = (-sineTerm * square) / (2 * n * (2 * n + 1));
    sine = sine + sineTerm;
    cosineTerm = (-cosineTerm * square) / ((2 * n - 1) * (2 * n));
    cosine = cosine + cosineTerm;
  }
  switch (((k % 4) + 4) % 4) {
    case 0:
      return [sine, cosine];
    case 1:
      return [cosine, -sine];
    case 2:
      return [-sine, -cosine];
    default:
      return [-cosine, sine];
  }
}

/**
 * The single configured-origin adapter: Rz(roll) Rx(pitch) Ry(yaw) as
 * C(N((qz * qx) * qy)), from admitted degree values in [-360, 360]. Core
 * never derives another origin; legacy Euler evaluation is unchanged.
 */
export function configuredQuaternion(
  yawDeg: number,
  pitchDeg: number,
  rollDeg: number,
): Quaternion {
  const z = halfTurn(rollDeg);
  const x = halfTurn(pitchDeg);
  const y = halfTurn(yawDeg);
  const product = multiply(multiply([0, 0, z[0], z[1]], [x[0], 0, 0, x[1]]), [
    0,
    y[0],
    0,
    y[1],
  ]);
  return canonicalQuaternion(normalizeQuaternion(product));
}
