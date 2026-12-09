import type { Motion } from "./evaluator.js";
import type { Session } from "./host.js";
import { uncurry } from "./intrinsics.js";

const NativeBuffer = ArrayBuffer;
const NativeView = DataView;
const readFloat = uncurry(NativeView.prototype.getFloat64);
const writeFloat = uncurry(NativeView.prototype.setFloat64);
const readBits = uncurry(NativeView.prototype.getBigUint64);
const writeBits = uncurry(NativeView.prototype.setBigUint64);

// Increasing 3*sigmaX + 2*sigmaY + 4*sigmaZ. The keys are distinct.
const painterOrder = ["---", "-+-", "+--", "--+", "++-", "-++", "+-+", "+++"];
export const svgFaceCount = 24;
const axes = [0, 1, 2] as const;
const faces = [
  [4, 6, 7, 5], // +X
  [2, 3, 7, 6], // +Y
  [1, 5, 7, 3], // +Z
] as const;

// Nearest binary64 to sqrt(29). Keep the basis independent of browser libm.
const sqrt29 = 5.385164807134504;
const denominator = 5 * sqrt29;
const ax = 4 / 5;
const az = -3 / 5;
const bx = -6 / denominator;
const by = 25 / denominator;
const bz = -8 / denominator;
const sumA = 7 / 5;
const sumB = 39 / denominator;

// Leaves room for binary64 projection and binary32 SVG coordinates at k=1.
const inward = 1 - 2 ** -20;
const minExtent = 2 ** -125; // representable binary32 half-extent
const maxExtent = 2 ** 23; // stay below browser layout saturation

export function usableSvgExtent(value: number): boolean {
  return value >= minExtent && value <= maxExtent;
}

/** RU(h + rhoMax) for the positive, bounded, validated M-POSE inputs. */
export function outerRadius(h: number, rhoMax: number): number {
  // FastTwoSum: rhoMax >= h, with no overflow or subnormal operands/results.
  const nearest = rhoMax + h;
  const remainder = h - (nearest - rhoMax);
  if (remainder <= 0) return nearest;
  const bits = new NativeView(new NativeBuffer(8));
  writeFloat(bits, 0, nearest);
  writeBits(bits, 0, readBits(bits, 0) + 1n);
  return readFloat(bits, 0);
}

type Fit = {
  width: number;
  height: number;
  scale: number;
};

function faceCoordinates(fit: Fit, endpoints: readonly (readonly number[])[]) {
  const { width, height, scale } = fit;
  const corners: (readonly [number, number] | undefined)[] = [];
  return faces.map((face) =>
    face.flatMap((corner) => {
      const existing = corners[corner];
      if (existing) return existing;
      const x = endpoints[0][corner >> 2];
      const y = endpoints[1][(corner >> 1) & 1];
      const z = endpoints[2][corner & 1];
      const u = ax * x + az * z;
      const v = bx * x + by * y + bz * z;
      const point = [
        Math.fround(width / 2 + scale * u),
        Math.fround(height / 2 - scale * v),
      ] as const;
      corners[corner] = point;
      return point;
    }),
  );
}

/** Private Session.prepare implementation. Its pose has passed Host admission. */
export function svgPreparation(motion: Motion, k = 0.9): Session["prepare"] {
  const { h, g } = motion;
  const radius = outerRadius(h, h + g);
  if (!(k > 0 && k <= 1)) throw new Error("Invalid SVG fit coefficient");
  let fit: Fit | undefined;
  return (pose, { width, height, theme }) => {
    // Select contact on the owned binary64 pose, before constructing endpoints.
    const rho = Math.abs(pose[0].center[0]);
    const unified = rho === h;
    if (!usableSvgExtent(width) || !usableSvgExtent(height))
      throw new Error("Unusable SVG content extent");
    if (theme !== "" && theme !== "violet")
      throw new Error("Unknown SVG palette");

    if (fit?.width !== width || fit.height !== height) {
      const scale =
        inward *
        k *
        Math.min(width / (2 * radius * sumA), height / (2 * radius * sumB));
      if (!(scale > 0)) throw new Error("Unusable SVG scale");
      fit = { width, height, scale };
    }
    const currentFit = fit;
    const outer = unified ? 2 * h : rho + h;
    const inner = unified ? -outer : rho - h;
    const positive = [inner, outer];
    const negative = [-outer, -inner];
    const geometry = unified
      ? faceCoordinates(currentFit, [positive, positive, positive])
      : painterOrder.flatMap((sign) =>
          faceCoordinates(
            currentFit,
            axes.map((axis) => (sign[axis] === "+" ? positive : negative)),
          ),
        );
    return JSON.stringify([width, height, theme, ...geometry]);
  };
}
