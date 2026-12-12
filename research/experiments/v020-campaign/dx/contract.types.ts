import type { MotionConfig } from "loadometry";

const blockCamera = { preset: "block", camera: { zoom: 0.7 } } as const;
const orbitGap = { preset: "orbit", object: { gap: 1 } } as const;

// @ts-expect-error The typed Block variant excludes camera even via aliases.
const rejectedBlock: MotionConfig = blockCamera;
// @ts-expect-error Preset-specific typed geometry excludes incompatible known keys.
const rejectedOrbit: MotionConfig = orbitGap;
// @ts-expect-error A custom orbit requires an axis.
const rejectedMotion: MotionConfig = { preset: "orbit", camera: { motion: { type: "orbit" } } };
// @ts-expect-error Material overrides are unavailable.
const rejectedMaterial: MotionConfig = { preset: "block", material: {} };

// These type-check: the runtime still supplies numeric/cross-field authority.
const numeric: MotionConfig = { preset: "orbit", camera: { zoom: 1.1 } };
const crossField: MotionConfig = { preset: "orbit", object: { count: 32, radius: 1.5, size: 0.25 } };
const optional: MotionConfig = { preset: "orbit", camera: { zoom: undefined } };
void [rejectedBlock, rejectedOrbit, rejectedMotion, rejectedMaterial, numeric, crossField, optional];
