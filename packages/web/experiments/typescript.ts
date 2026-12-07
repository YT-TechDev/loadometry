// Disposable comparison evaluator. This module is only loaded by Phase 4A fixtures.
import type {
  Center,
  Curve,
  Evaluation,
  MathFailure,
  Motion,
  Pose,
} from "../src/evaluator.js";
import { type PoseSample, validTime } from "./pose-input.js";

const directions = ["---", "--+", "-+-", "-++", "+--", "+-+", "++-", "+++"];
const minHalfEdge = 2 ** -10;

export class MathError extends Error {
  constructor(readonly category: MathFailure) {
    super(category);
  }
}

function real(value: number, min: number, max: number): number {
  if (!Number.isFinite(value) || value < min || value > max)
    throw new MathError("invalid-input");
  return value === 0 ? 0 : value;
}

function bounded(value: number, min: number, max: number): number {
  if (!Number.isFinite(value) || value < min || value > max)
    throw new MathError("internal-invariant");
  return value === 0 ? 0 : value;
}

export function ease(p: number, curve: Curve): number {
  const phase = real(p, 0, 1);
  if (curve !== "Linear" && curve !== "EaseInOutSine")
    throw new MathError("invalid-input");
  if (curve === "Linear" || phase === 0 || phase === 0.5 || phase === 1)
    return phase;
  const u = Math.sin((Math.PI / 2) * Math.min(phase, 1 - phase)) ** 2;
  return bounded(phase < 0.5 ? u : 1 - u, 0, 1);
}

export function lerp(a: number, b: number, parameter: number): number {
  const left = real(a, -8, 8);
  const right = real(b, -8, 8);
  const u = real(parameter, 0, 1);
  if (u === 0 || left === right) return left;
  if (u === 1) return right;
  const candidate = (1 - u) * left + u * right;
  if (!Number.isFinite(candidate)) throw new MathError("internal-invariant");
  return bounded(
    Math.max(Math.min(left, right), Math.min(Math.max(left, right), candidate)),
    -8,
    8,
  );
}

export function vlerp(a: Center, b: Center, u: number): Center {
  return [lerp(a[0], b[0], u), lerp(a[1], b[1], u), lerp(a[2], b[2], u)];
}

export function point(center: Center, h: number, reference: Center): Center {
  const scale = real(h, minHalfEdge, 1);
  const at = (axis: 0 | 1 | 2) =>
    bounded(
      real(center[axis], -5, 5) + scale * real(reference[axis], -1, 1),
      -6,
      6,
    );
  return [at(0), at(1), at(2)];
}

export function play(
  t: bigint,
  duration: bigint,
): readonly [number, number, number] {
  if (
    t < 0n ||
    t > 9007199254740991n ||
    duration < 1n ||
    duration > 4294967295n
  ) {
    throw new MathError("invalid-input");
  }
  const s = t % (2n * duration);
  if (s < duration) {
    const p = Number(s) / Number(duration);
    return [0, p, p];
  }
  const leg = s - duration;
  return [
    1,
    Number(leg) / Number(duration),
    Number(duration - leg) / Number(duration),
  ];
}

export function phasePose(p: number, h: number, g: number, curve: Curve): Pose {
  const halfEdge = real(h, minHalfEdge, 1);
  const gap = real(g, 0, 4);
  const rho = bounded(
    halfEdge + gap * ease(p, curve),
    halfEdge,
    halfEdge + gap,
  );
  return directions.map((sign) => ({
    sign,
    halfEdge,
    center: [
      sign[0] === "+" ? rho : -rho,
      sign[1] === "+" ? rho : -rho,
      sign[2] === "+" ? rho : -rho,
    ],
  }));
}

export function timedPose(
  t: bigint,
  duration: bigint,
  h: number,
  g: number,
  curve: Curve,
): Pose {
  return phasePose(play(t, duration)[2], h, g, curve);
}

export function faultPose(
  p: number,
  h: number,
  g: number,
  curve: Curve,
  pose: Pose,
): Pose {
  ease(p, curve);
  real(h, minHalfEdge, 1);
  real(g, 0, 4);
  if (pose.length !== 8) throw new MathError("internal-invariant");
  const rho = Math.abs(pose[0].center[0]);
  const upper = h + g;
  bounded(rho, h, upper);
  if (((p === 0 || g === 0) && rho !== h) || (p === 1 && rho !== upper)) {
    throw new MathError("internal-invariant");
  }
  const seen = new Set<string>();
  for (const { sign, halfEdge, center } of pose) {
    if (
      !directions.includes(sign) ||
      seen.has(sign) ||
      halfEdge !== h ||
      center.some((axis, i) => axis !== (sign[i] === "+" ? rho : -rho))
    ) {
      throw new MathError("internal-invariant");
    }
    seen.add(sign);
  }
  return pose;
}

export const evaluate = (
  { h, g, curve }: Motion,
  sample: PoseSample,
): Evaluation => {
  try {
    if (sample.kind === "direct") {
      return { status: "success", pose: phasePose(sample.phase, h, g, curve) };
    }
    if (sample.kind === "timed") {
      const { ticks, duration } = sample;
      if (validTime(ticks, duration)) {
        return {
          status: "success",
          pose: timedPose(BigInt(ticks), BigInt(duration), h, g, curve),
        };
      }
    }
    return { status: "failure", category: "invalid-input" };
  } catch (error) {
    if (error instanceof MathError)
      return { status: "failure", category: error.category };
    throw error;
  }
};
