import { type ComposedSample, cycleUnits } from "./track.js";

export type MathFailure =
  | "invalid-input"
  | "internal-invariant"
  | "unrepresentable-result";

export type Curve = "Linear" | "EaseInOutSine";
export type Motion = Readonly<{
  h: number;
  g: number;
  duration: number;
  curve: Curve;
}>;
export type Sample =
  | Readonly<{ kind: "direct"; phase: 0 }>
  | Readonly<{ kind: "timed"; ticks: number; duration: number }>;
export type BlockSample = Sample | ComposedSample;
export type EvaluateBlock = (motion: Motion, sample: BlockSample) => Evaluation;
export type Center = readonly [number, number, number];
export type Cube = Readonly<{ sign: string; halfEdge: number; center: Center }>;
export type Pose = readonly Cube[];
export type Evaluation =
  | { status: "success"; pose: Pose }
  | { status: "failure"; category: MathFailure };
export type Evaluate = (motion: Motion, sample: Sample) => Evaluation;

export function validMotion(motion: Motion): boolean {
  return (
    Number.isFinite(motion.h) &&
    motion.h >= 1 / 1024 &&
    motion.h <= 1 &&
    Number.isFinite(motion.g) &&
    motion.g >= 0 &&
    motion.g <= 4 &&
    Number.isInteger(motion.duration) &&
    motion.duration >= 1 &&
    motion.duration <= 0xffffffff &&
    (motion.curve === "Linear" || motion.curve === "EaseInOutSine")
  );
}

// Validate a translated or injected result before allowing it to outlive the
// evaluator call. Only exact endpoint identities are checked here.
export function ownPose(pose: Pose, motion: Motion, sample: BlockSample): Pose {
  const { h, g } = motion;
  const cap = h + g;
  const atStart =
    sample.kind === "composed"
      ? sample.raw === 0n
      : sample.kind === "direct" || sample.ticks % (2 * sample.duration) === 0;
  const atFarEnd =
    sample.kind === "composed"
      ? sample.loop === "pingPong" && sample.raw === cycleUnits / 2n
      : sample.kind === "timed" &&
        sample.ticks % (2 * sample.duration) === sample.duration;
  const required = g === 0 || atStart ? h : atFarEnd ? cap : undefined;
  if (!Array.isArray(pose) || pose.length !== 8) {
    throw new Error("Expected eight logical cubes");
  }

  const seen = new Set<string>();
  const owned: Cube[] = [];
  let common: number | undefined;
  for (let index = 0; index < 8; index++) {
    const { sign, halfEdge, center }: Cube = pose[index];
    if (
      typeof sign !== "string" ||
      sign.length !== 3 ||
      !/^[+-]{3}$/.test(sign) ||
      seen.has(sign) ||
      halfEdge !== h ||
      !Array.isArray(center) ||
      center.length !== 3
    ) {
      throw new Error("Invalid logical cube identity or extent");
    }
    const [x, y, z] = center;
    if (typeof x !== "number") throw new Error("Invalid logical center");
    const rho = Math.abs(x);
    if (
      !Number.isFinite(rho) ||
      rho < h ||
      rho > cap ||
      (required !== undefined && rho !== required) ||
      (common !== undefined && rho !== common) ||
      x !== (sign[0] === "+" ? rho : -rho) ||
      y !== (sign[1] === "+" ? rho : -rho) ||
      z !== (sign[2] === "+" ? rho : -rho)
    ) {
      throw new Error("Invalid common logical center");
    }
    common = rho;
    seen.add(sign);
    const copy: Center = Object.freeze([x, y, z]);
    owned.push(Object.freeze({ sign, halfEdge, center: copy }));
  }
  return Object.freeze(owned);
}
