// exactOptionalPropertyTypes: false. `?: never` admits undefined statically;
// the runtime still rejects these (documented difference).
import type { MotionConfig } from "./loadometry.js";

export const blockCamera: MotionConfig = { preset: "block", camera: undefined };
export const material: MotionConfig = { preset: "orbit", material: undefined };
export const foreign: MotionConfig = { preset: "orbit", object: { amplitude: undefined } };
