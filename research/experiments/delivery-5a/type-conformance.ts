// Type-only check that the prototype public declaration and the private
// D3 types admit the same configurations. Compiled with tsc --noEmit by
// run-checks.mjs; it produces no JavaScript.
import type {
  MotionConfig as PrivateConfig,
  NormalizedConfig as PrivateNormalized,
} from "../../../packages/web/src/config.js";
import type {
  Loader as PrivateLoader,
  LoaderState as PrivateState,
} from "../../../packages/web/src/loader.js";
import type {
  Loader,
  LoaderState,
  MotionConfig,
  NormalizedMotionConfig,
} from "./package/index.js";

declare const privateConfig: PrivateConfig;
declare const publicConfig: MotionConfig;
declare const privateNormalized: PrivateNormalized;
declare const publicNormalized: NormalizedMotionConfig;
declare const privateLoader: PrivateLoader;
declare const privateState: PrivateState;

// Mutual assignability of input and normalized configurations.
export const inputToPublic: MotionConfig = privateConfig;
export const inputToPrivate: PrivateConfig = publicConfig;
export const normalizedToPublic: NormalizedMotionConfig = privateNormalized;
export const normalizedToPrivate: PrivateNormalized = publicNormalized;
// A normalized snapshot is a valid input for configure() and createLoader().
export const roundTrip: MotionConfig = publicNormalized;
// The private handle satisfies the public handle except getState(). The
// private failure type is wider than its runtime mapping (it admits every
// LoaderErrorCode); the public type lists only the codes failure() returns.
export const handle: Omit<Loader, "getState"> = privateLoader;
export const narrowedState: PrivateState = {} as LoaderState;
// @ts-expect-error Documents the discrepancy until Phase 5B narrows it.
export const state: LoaderState = privateState;

// Capability boundaries the public types must reject.
export const rejected: MotionConfig[] = [
  // @ts-expect-error Block has no explicit camera.
  { preset: "block", camera: { yawDeg: 10 } },
  // @ts-expect-error Material overrides are unsupported.
  { preset: "orbit", material: { color: "#fff" } },
  // @ts-expect-error Geometry of another preset.
  { preset: "orbit", object: { turns: 2 } },
  // @ts-expect-error A custom orbit requires an axis.
  { preset: "helix", camera: { motion: { type: "orbit" } } },
  // @ts-expect-error Fixed camera motion has no track.
  { preset: "wave", camera: { motion: { type: "fixed", durationMs: 10 } } },
  // @ts-expect-error Only version 1 exists.
  { version: 2, preset: "crystal" },
];
