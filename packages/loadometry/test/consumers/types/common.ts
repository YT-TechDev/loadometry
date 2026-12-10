// Cases whose static outcome is the same with and without
// exactOptionalPropertyTypes, checked against the installed declarations.
// Keep each @ts-expect-error case on the line after its directive: do not reformat.
import type { LoaderOptions, MotionConfig, NormalizedMotionConfig } from "loadometry";

declare const container: HTMLElement;

// Recognized optional properties accept explicit undefined (P-8).
export const optionalUndefined: MotionConfig[] = [
  { preset: "orbit", object: { count: undefined, radius: 1 } },
  { preset: "orbit", version: undefined, playback: { speed: undefined } },
  { preset: "orbit", object: undefined, playback: undefined, camera: undefined },
  { preset: "wave", camera: { yawDeg: undefined, motion: undefined } },
  { preset: "helix", camera: { motion: { type: "orbit", axis: [0, 1, 0], angleDeg: undefined } } },
  { preset: "block", object: { gap: undefined, easing: undefined } },
];
export const options: LoaderOptions = { container, config: { preset: "orbit" }, delayMs: undefined };

// Required properties reject undefined.
// @ts-expect-error preset is required
export const missingPreset: MotionConfig = { preset: undefined };
export const missingAxis: MotionConfig = {
  preset: "orbit",
  // @ts-expect-error orbit motion requires axis
  camera: { motion: { type: "orbit", axis: undefined } },
};
// @ts-expect-error container is required
export const missingContainer: LoaderOptions = { container: undefined, config: { preset: "orbit" } };

// Defined values of excluded fields are rejected.
// @ts-expect-error Block has no camera
export const blockCamera: MotionConfig = { preset: "block", camera: {} };
// @ts-expect-error material is unsupported
export const material: MotionConfig = { preset: "orbit", material: {} };
// @ts-expect-error foreign geometry
export const foreign: MotionConfig = { preset: "orbit", object: { amplitude: 1 } };
// @ts-expect-error fixed motion has no track fields
export const fixedTrack: MotionConfig = { preset: "orbit", camera: { motion: { type: "fixed", durationMs: 1 } } };
// @ts-expect-error unknown key in an object literal
export const unknownLiteral: MotionConfig = { preset: "orbit", extra: 1 };

// Documented static/runtime differences: accepted statically, rejected at runtime.
const unknownVariable = { preset: "orbit" as const, extra: 1 };
export const unknownThroughVariable: MotionConfig = unknownVariable;
export const outOfRange: MotionConfig = { preset: "orbit", object: { count: 0 } };

// Normalized snapshots contain no undefined.
declare const normalized: NormalizedMotionConfig;
export const speed: number = normalized.playback.speed;
export const roundTrip: MotionConfig = normalized;
