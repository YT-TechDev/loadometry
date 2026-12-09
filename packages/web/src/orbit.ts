import type { NormalizedCameraMotion } from "./config.js";
import type { Sample } from "./evaluator.js";
import type { Context, FrameResult } from "./host.js";
import { push } from "./intrinsics.js";
import type { ComposedSample } from "./track.js";

export interface OrbitGeometry {
  readonly count: number;
  readonly radius: number;
  readonly size: number;
}

type Center = readonly [number, number, number];
export type OrbitFrame = readonly Center[];
export interface OrbitView {
  readonly yawDeg: number;
  readonly pitchDeg: number;
  readonly rollDeg: number;
  readonly motion: NormalizedCameraMotion;
  readonly raw: bigint;
}

export type EvaluateOrbit = (
  geometry: OrbitGeometry,
  sample: Sample | ComposedSample,
  view?: OrbitView,
) => FrameResult<OrbitFrame>;

const NativeError = Error;
const isArray = Array.isArray;
const abs = Math.abs;
const min = Math.min;

export function usableOrbitExtent(value: number): boolean {
  // Keep the CSS values below browser layout saturation.
  return value > 0 && value <= 2 ** 23;
}

/** Checks binding integrity. Geometric admission and order are owned by Rust. */
export function ownOrbitFrame(
  frame: OrbitFrame,
  geometry: OrbitGeometry,
): OrbitFrame {
  if (!isArray(frame) || frame.length !== geometry.count)
    throw new NativeError("Wrong Orbit center count");
  const limit = geometry.radius * (1 + 2 ** -44);
  const owned: Center[] = [];
  let previousDepth = -Infinity;
  for (let index = 0; index < frame.length; index++) {
    const center: unknown = frame[index];
    if (!isArray(center) || center.length !== 3)
      throw new NativeError("Invalid Orbit center");
    const x: unknown = center[0];
    const y: unknown = center[1];
    const z: unknown = center[2];
    if (
      typeof x !== "number" ||
      typeof y !== "number" ||
      typeof z !== "number" ||
      !(abs(x) <= limit && abs(y) <= limit && abs(z) <= limit) ||
      z < previousDepth
    )
      throw new NativeError("Orbit center or order escaped binding bounds");
    push(owned, [x, y, z]);
    previousDepth = z;
  }
  return owned;
}

/** Produces primitive staging in back-to-front order. Coordinates are CSS px. */
export function orbitPreparation(geometry: OrbitGeometry, zoom = 1) {
  const { radius, size } = geometry;
  return (frame: OrbitFrame, { width, height }: Context): string => {
    if (!usableOrbitExtent(width) || !usableOrbitExtent(height))
      throw new NativeError("Unusable Orbit content extent");

    const scale = ((0.45 * min(width, height)) / (radius + size)) * zoom;
    const half = scale * size;
    let staging = `[${width},${height},${2 * half}`;
    for (let index = 0; index < frame.length; index++) {
      const center = frame[index];
      const left = width / 2 + scale * center[0] - half;
      const top = height / 2 - scale * center[1] - half;
      staging += `,${left},${top}`;
    }
    return `${staging}]`;
  };
}
