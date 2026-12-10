// exactOptionalPropertyTypes: true. Excluded fields reject explicit undefined.
import type { MotionConfig } from "./loadometry.js";

// @ts-expect-error Block camera, even undefined
export const blockCamera: MotionConfig = { preset: "block", camera: undefined };
// @ts-expect-error material, even undefined
export const material: MotionConfig = { preset: "orbit", material: undefined };
// @ts-expect-error foreign geometry, even undefined
export const foreign: MotionConfig = { preset: "orbit", object: { amplitude: undefined } };
