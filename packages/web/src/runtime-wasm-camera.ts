/**
 * Private Phase 8F-1 binding of the camera transition exports (ADR-0011).
 * The legacy binders in runtime-wasm.ts are unchanged and remain the only
 * ones the runtime imports; nothing here runs on the legacy path. Every
 * success is copied and validated before it leaves the binding.
 */
import { failure } from "../experiments/wasm.js";
import type { Quaternion } from "./camera-pose.js";
import {
  type CatalogConfig,
  type CatalogFrame,
  crystalFaceCount,
  type Facet,
  type Mark,
} from "./catalog.js";
import type { Easing, NormalizedCameraMotion } from "./config.js";
import type { MathFailure, Sample } from "./evaluator.js";
import { freeze, push, uncurry } from "./intrinsics.js";
import type { OrbitFrame, OrbitGeometry } from "./orbit.js";
import {
  type CatalogExports,
  easingIds,
  exportsOf,
  type OrbitExports,
  pathIds,
  reader,
  validTime,
  type WasmReaders,
  type WireGeometry,
  wireGeometry,
} from "./runtime-wasm.js";
import type { ComposedSample } from "./track.js";

const NativeError = Error;
const read = uncurry(DataView.prototype.getFloat64);
const toBigInt = BigInt;
const isInteger = Number.isInteger;
const isSafeInteger = Number.isSafeInteger;
const finite = Number.isFinite;
const sqrt = Math.sqrt;
const applyFunction = Reflect.apply;

/** Pose and segment scalars shared by the private command-path exports. */
type PoseArguments = readonly [
  tag: number,
  startX: number,
  startY: number,
  startZ: number,
  startW: number,
  startZoom: number,
  targetX: number,
  targetY: number,
  targetZ: number,
  targetW: number,
  targetZoom: number,
  durationUs: bigint,
  elapsedUs: bigint,
  easing: number,
];

type CameraArguments = readonly [
  cameraPath: number,
  axisX: number,
  axisY: number,
  axisZ: number,
  angle: number,
  cameraRaw: bigint,
  cameraPingPong: number,
  cameraEasing: number,
];

type TransitionExports = WebAssembly.Exports & {
  memory: WebAssembly.Memory;
  pose_output_ptr(): number;
  /** Segment scalars of PoseArguments without the tag. */
  transition_pose(...args: (number | bigint)[]): number;
  /** Orbit geometry and object scalars, PoseArguments, CameraArguments. */
  orbit_transition?(...args: (number | bigint)[]): number;
  /** Catalog geometry and object scalars, PoseArguments, CameraArguments. */
  catalog_transition?(...args: (number | bigint)[]): number;
};

/** An exact stored base pose: admitted XYZW orientation and zoom. */
export type CameraPoseSnapshot = Readonly<{
  orientation: Quaternion;
  zoom: number;
}>;
export type TransitionSegment = Readonly<{
  kind: "segment";
  start: CameraPoseSnapshot;
  target: CameraPoseSnapshot;
  /** Integer microseconds in [0, 60 000 000]. */
  durationUs: number;
  /** Integer microseconds since the segment origin, at most MAX_SAFE_INTEGER. */
  elapsedUs: number;
  easing: Easing;
}>;
export type BaseSample =
  | Readonly<{ kind: "held"; pose: CameraPoseSnapshot }>
  | TransitionSegment;
/** A command-path view: base pose or segment with unchanged periodic motion. */
export type CommandView = Readonly<{
  base: BaseSample;
  motion: NormalizedCameraMotion;
  raw: bigint;
}>;
export type CommandResult<Frame> =
  | Readonly<{ status: "success"; frame: Frame; pose: CameraPoseSnapshot }>
  | Readonly<{ status: "failure"; category: MathFailure }>;
export type PoseResult =
  | Readonly<{ status: "success"; pose: CameraPoseSnapshot }>
  | Readonly<{ status: "failure"; category: MathFailure }>;
export type EvaluateOrbitCommand = (
  geometry: OrbitGeometry,
  sample: Sample | ComposedSample,
  view: CommandView,
) => CommandResult<OrbitFrame>;
export type EvaluateCatalogCommand = (
  config: CatalogConfig,
  sample: Extract<Sample, { kind: "direct" }> | ComposedSample,
  view: CommandView,
) => CommandResult<CatalogFrame>;
export type SampleTransitionPose = (segment: TransitionSegment) => PoseResult;

const maxDurationUs = 60_000_000;

/** The legacy Orbit record layout: far-to-near XYZ centers. */
function readOrbitFrame(
  viewOutput: (bytes: number) => DataView,
  count: number,
): OrbitFrame {
  const buffer = viewOutput(count * 24);
  const frame: (readonly [number, number, number])[] = [];
  for (let index = 0; index < count; index++) {
    const offset = index * 24;
    push(frame, [
      read(buffer, offset, true),
      read(buffer, offset + 8, true),
      read(buffer, offset + 16, true),
    ]);
  }
  return frame;
}

/** The legacy catalog record layout and count validation. */
function readCatalogFrame(
  viewOutput: (bytes: number) => DataView,
  config: CatalogConfig,
  wire: WireGeometry,
): CatalogFrame {
  const crystal = config.preset === "crystal";
  const capacity = crystal ? crystalFaceCount : wire[1];
  const stride = crystal ? 56 : 48;
  const buffer = viewOutput(16 + capacity * stride);
  const extent = read(buffer, 0, true);
  const count = read(buffer, 8, true);
  if (!isInteger(count) || count < 1 || count > capacity)
    throw new NativeError("Invalid catalog Wasm count");

  const marks: Mark[] = [];
  const facets: Facet[] = [];
  for (let i = 0; i < count; i++) {
    const offset = 16 + i * stride;
    const index = read(buffer, offset, true);
    const a = read(buffer, offset + 8, true);
    const b = read(buffer, offset + 16, true);
    const c = read(buffer, offset + 24, true);
    const d = read(buffer, offset + 32, true);
    const e = read(buffer, offset + 40, true);
    if (crystal) {
      push(facets, {
        index,
        vertices: [
          [a, b],
          [c, d],
          [e, read(buffer, offset + 48, true)],
        ],
      });
    } else {
      push(marks, { index, center: [a, b, c], radii: [d, e] });
    }
  }
  return { extent, marks, facets };
}

const isNumber = (value: unknown): value is number => typeof value === "number";

function validPose(pose: CameraPoseSnapshot): boolean {
  const { orientation, zoom } = pose;
  return (
    isNumber(orientation[0]) &&
    isNumber(orientation[1]) &&
    isNumber(orientation[2]) &&
    isNumber(orientation[3]) &&
    isNumber(zoom)
  );
}

/**
 * The private pose and segment scalars, or undefined for invalid private
 * input. Endpoints pass unchanged; Core validates without renormalizing.
 */
function poseArguments(base: BaseSample): PoseArguments | undefined {
  if (base.kind === "held") {
    const { orientation: q, zoom } = base.pose;
    if (!validPose(base.pose)) return undefined;
    return [0, q[0], q[1], q[2], q[3], zoom, 0, 0, 0, 0, 0, 0n, 0n, 0];
  }
  const { start, target, durationUs, elapsedUs, easing } = base;
  if (
    !validPose(start) ||
    !validPose(target) ||
    !isInteger(durationUs) ||
    durationUs < 0 ||
    durationUs > maxDurationUs ||
    !isSafeInteger(elapsedUs) ||
    elapsedUs < 0
  )
    return undefined;
  const id = easingIds[easing];
  if (!isInteger(id)) return undefined;
  const a = start.orientation;
  const b = target.orientation;
  return [
    1,
    a[0],
    a[1],
    a[2],
    a[3],
    start.zoom,
    b[0],
    b[1],
    b[2],
    b[3],
    target.zoom,
    toBigInt(durationUs),
    toBigInt(elapsedUs),
    id,
  ];
}

function cameraArguments(
  motion: NormalizedCameraMotion,
  raw: bigint,
): CameraArguments {
  const axis = motion.type === "orbit" ? motion.axis : ([0, 0, 0] as const);
  return [
    pathIds[motion.type],
    axis[0],
    axis[1],
    axis[2],
    motion.type === "orbit" ? motion.angleDeg : 0,
    raw,
    motion.type !== "fixed" && motion.loop === "pingPong" ? 1 : 0,
    motion.type !== "fixed" ? easingIds[motion.easing] : 0,
  ];
}

/** Ordered private arguments, appended by index without iteration. */
function argumentList(
  head: readonly (number | bigint)[],
  pose: PoseArguments,
  camera: CameraArguments,
): (number | bigint)[] {
  const list: (number | bigint)[] = [];
  for (let i = 0; i < head.length; i++) push(list, head[i] as number | bigint);
  for (let i = 0; i < pose.length; i++) push(list, pose[i] as number | bigint);
  for (let i = 0; i < camera.length; i++)
    push(list, camera[i] as number | bigint);
  return list;
}

/** Finite, in [-1, 1] and not negative zero. */
const unitComponent = (value: number) =>
  finite(value) && value >= -1 && value <= 1 && (value !== 0 || 1 / value > 0);

/** SameValue for finite numbers: identical binary64 bits, signed zero included. */
const same = (a: number, b: number) => a === b && (a !== 0 || 1 / a === 1 / b);

/** The accepted M1 unit-norm qualification bound, |‖q‖ − 1| ≤ 2^-46. */
const normBound = 2 ** -46;

/** The stored pose Core must return as an exact copy, if any. */
function storedPose(base: BaseSample): CameraPoseSnapshot | undefined {
  if (base.kind === "held") return base.pose;
  // Zero duration has no interior and also returns the target at elapsed 0.
  if (base.elapsedUs >= base.durationUs) return base.target;
  return base.elapsedUs === 0 ? base.start : undefined;
}

/**
 * Copies and validates the sampled pose record against the M1 pose
 * invariants; corrupted output throws and is never repaired.
 */
function readPose(
  viewPose: (bytes: number) => DataView,
  base: BaseSample,
): CameraPoseSnapshot {
  const buffer = viewPose(40);
  const x = read(buffer, 0, true);
  const y = read(buffer, 8, true);
  const z = read(buffer, 16, true);
  const w = read(buffer, 24, true);
  const zoom = read(buffer, 32, true);
  // Ordered binary64 sum as in Core; 1 ± 2^-46 are exact, so the range test
  // is exactly |norm − 1| ≤ 2^-46 for the computed norm.
  const norm = sqrt(x * x + y * y + z * z + w * w);
  if (
    !unitComponent(x) ||
    !unitComponent(y) ||
    !unitComponent(z) ||
    !unitComponent(w) ||
    !(norm >= 1 - normBound && norm <= 1 + normBound) ||
    // Canonical: the first nonzero of (w, x, y, z) is positive.
    !(
      w > 0 ||
      (w === 0 && (x > 0 || (x === 0 && (y > 0 || (y === 0 && z > 0)))))
    ) ||
    !finite(zoom) ||
    zoom < 0.25 ||
    zoom > 1
  )
    throw new NativeError("Invalid private camera pose result");
  const stored = storedPose(base);
  if (stored) {
    const q = stored.orientation;
    if (
      !same(x, q[0]) ||
      !same(y, q[1]) ||
      !same(z, q[2]) ||
      !same(w, q[3]) ||
      !same(zoom, stored.zoom)
    )
      throw new NativeError(
        base.kind === "held"
          ? "Invalid private held pose result"
          : "Invalid private endpoint pose result",
      );
  }
  return freeze({ orientation: freeze([x, y, z, w] as const), zoom });
}

function transitionExports(
  instance: WebAssembly.Instance,
  readers: WasmReaders,
): TransitionExports {
  const exports = exportsOf(instance, readers) as TransitionExports;
  if (
    typeof exports.pose_output_ptr !== "function" ||
    typeof exports.transition_pose !== "function"
  )
    throw new NativeError("Missing private camera transition Wasm exports");
  return exports;
}

/**
 * Private synchronous pose-only sampler of a running segment, on the
 * established spatial instance. No geometry evaluation.
 */
export function bindTransitionPose(
  instance: WebAssembly.Instance,
  readers: WasmReaders,
): SampleTransitionPose {
  const exports = transitionExports(instance, readers);
  const { memory, pose_output_ptr: output, transition_pose: sample } = exports;
  const viewPose = reader(memory, output, readers);
  return (segment) => {
    const args = poseArguments(segment);
    if (!args || segment.kind !== "segment")
      return { status: "failure", category: "invalid-input" };
    const list: (number | bigint)[] = [];
    for (let i = 1; i < args.length; i++)
      push(list, args[i] as number | bigint);
    const status = applyFunction(sample, undefined, list) as number;
    if (status !== 0) return { status: "failure", category: failure(status) };
    return { status: "success", pose: readPose(viewPose, segment) };
  };
}

/** Private Orbit command path: one evaluating call per frame. */
export function bindOrbitTransition(
  instance: WebAssembly.Instance,
  readers: WasmReaders,
): EvaluateOrbitCommand {
  const exports = transitionExports(instance, readers);
  const {
    memory,
    orbit_output_ptr: output,
    pose_output_ptr: poseOutput,
    orbit_transition: evaluate,
  } = exports as TransitionExports & OrbitExports;
  if (typeof output !== "function" || typeof evaluate !== "function")
    throw new NativeError("Missing private Orbit transition Wasm export");
  const viewOutput = reader(memory, output, readers);
  const viewPose = reader(memory, poseOutput, readers);

  return ({ count, radius, size }, sample, view) => {
    const ticks = sample.kind === "timed" ? sample.ticks : 0;
    const duration = sample.kind === "timed" ? sample.duration : 1;
    const pose = poseArguments(view.base);
    if (
      !pose ||
      !isInteger(count) ||
      count < 1 ||
      count > 32 ||
      !validTime(ticks, duration)
    )
      return { status: "failure", category: "invalid-input" };
    const head = [
      count,
      radius,
      size,
      sample.kind === "composed" ? sample.raw : toBigInt(ticks),
      sample.kind === "composed" ? 0n : toBigInt(duration),
      sample.kind === "composed" && sample.loop === "pingPong" ? 1 : 0,
      sample.kind === "composed" ? easingIds[sample.easing] : 0,
    ];
    const list = argumentList(
      head,
      pose,
      cameraArguments(view.motion, view.raw),
    );
    const status = applyFunction(evaluate, undefined, list) as number;
    if (status !== 0) return { status: "failure", category: failure(status) };
    return {
      status: "success",
      frame: readOrbitFrame(viewOutput, count),
      pose: readPose(viewPose, view.base),
    };
  };
}

/** Private catalog command path: one evaluating call per frame. */
export function bindCatalogTransition(
  instance: WebAssembly.Instance,
  readers: WasmReaders,
): EvaluateCatalogCommand {
  const exports = transitionExports(instance, readers);
  const {
    memory,
    catalog_output_ptr: output,
    pose_output_ptr: poseOutput,
    catalog_transition: evaluate,
  } = exports as TransitionExports & CatalogExports;
  if (typeof output !== "function" || typeof evaluate !== "function")
    throw new NativeError("Missing private catalog transition Wasm export");
  const viewOutput = reader(memory, output, readers);
  const viewPose = reader(memory, poseOutput, readers);

  return (config, sample, view) => {
    const pose = poseArguments(view.base);
    if (!pose) return { status: "failure", category: "invalid-input" };
    const wire = wireGeometry(config);
    const head = [
      wire[0],
      wire[1],
      wire[2],
      wire[3],
      wire[4],
      wire[5],
      sample.kind === "composed" ? sample.raw : 0n,
      sample.kind === "composed" && sample.loop === "pingPong" ? 1 : 0,
      sample.kind === "composed" ? easingIds[sample.easing] : 0,
    ];
    const list = argumentList(
      head,
      pose,
      cameraArguments(view.motion, view.raw),
    );
    const status = applyFunction(evaluate, undefined, list) as number;
    if (status !== 0) return { status: "failure", category: failure(status) };
    return {
      status: "success",
      frame: readCatalogFrame(viewOutput, config, wire),
      pose: readPose(viewPose, view.base),
    };
  };
}
