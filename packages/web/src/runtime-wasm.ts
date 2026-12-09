import { curveId, failure, signs } from "../experiments/wasm.js";
import type { CameraPath, Easing } from "./config.js";
import type { Cube, EvaluateBlock } from "./evaluator.js";
import { descriptor, freeze, push, uncurry } from "./intrinsics.js";
import type { EvaluateOrbit } from "./orbit.js";
import { type AdvanceTrack, cycleUnits } from "./track.js";

type BlockExports = WebAssembly.Exports & {
  memory: WebAssembly.Memory;
  output_ptr(): number;
  phase(p: number, h: number, g: number, easing: number): number;
  timed(t: bigint, d: bigint, h: number, g: number, easing: number): number;
  block_composed?(
    raw: bigint,
    h: number,
    g: number,
    easing: number,
    pingPong: number,
  ): number;
};

type OrbitExports = WebAssembly.Exports & {
  memory: WebAssembly.Memory;
  orbit_output_ptr(): number;
  orbit_timed(
    ticks: bigint,
    duration: bigint,
    count: number,
    radius: number,
    size: number,
  ): number;
  orbit_composed(
    count: number,
    radius: number,
    size: number,
    objectTickOrRaw: bigint,
    objectDuration: bigint,
    objectPingPong: number,
    objectEasing: number,
    yaw: number,
    pitch: number,
    roll: number,
    cameraPath: number,
    axisX: number,
    axisY: number,
    axisZ: number,
    angle: number,
    cameraRaw: bigint,
    cameraPingPong: number,
    cameraEasing: number,
  ): number;
};

const easingIds: Readonly<Record<Easing, number>> = freeze({
  linear: 0,
  easeInOutSine: 1,
  easeInOutCubic: 2,
});
const pathIds: Readonly<Record<CameraPath, number>> = freeze({
  fixed: 0,
  left: 1,
  right: 2,
  up: 3,
  down: 4,
  diagonalRight: 5,
  diagonalLeft: 6,
  swing: 7,
  orbit: 8,
});

const NativeError = Error;
const View = DataView;
const read = uncurry(View.prototype.getFloat64);
const toBigInt = BigInt;
const isInteger = Number.isInteger;
const isSafeInteger = Number.isSafeInteger;
const exportsGetter = descriptor(
  WebAssembly.Instance.prototype,
  "exports",
)?.get;
const bufferGetter = descriptor(WebAssembly.Memory.prototype, "buffer")?.get;
const readExports = exportsGetter && uncurry(exportsGetter);
const readBuffer = bufferGetter && uncurry(bufferGetter);

function exportsOf(instance: WebAssembly.Instance): WebAssembly.Exports {
  if (!readExports)
    throw new NativeError("Missing private Wasm exports getter");
  return readExports(instance);
}

function reader(memory: WebAssembly.Memory, output: () => number) {
  if (!readBuffer?.(memory))
    throw new NativeError("Missing private Wasm memory");
  return (bytes: number) => new View(readBuffer(memory), output(), bytes);
}

function validTime(ticks: number, duration: number): boolean {
  return (
    isSafeInteger(ticks) &&
    ticks >= 0 &&
    isInteger(duration) &&
    duration >= 1 &&
    duration <= 0xffffffff
  );
}

export function bindTrack(instance: WebAssembly.Instance): AdvanceTrack {
  const { track_position: position } = exportsOf(
    instance,
  ) as WebAssembly.Exports & {
    track_position(
      raw: bigint,
      elapsed: bigint,
      cycleUs: bigint,
      velocity: bigint,
    ): bigint;
  };
  if (typeof position !== "function")
    throw new NativeError("Missing private track reducer");
  return (raw, elapsed, cycleUs, velocity) => {
    if (
      !isSafeInteger(elapsed) ||
      !isSafeInteger(cycleUs) ||
      raw < 0n ||
      raw >= cycleUnits ||
      elapsed < 0 ||
      cycleUs < 1 ||
      cycleUs > 2 * 0xffffffff ||
      velocity < -25_000_000_000_000n ||
      velocity > 25_000_000_000_000n
    )
      throw new NativeError("Invalid private track arguments");
    const value = position(raw, toBigInt(elapsed), toBigInt(cycleUs), velocity);
    if (value < 0n || value >= cycleUnits)
      throw new NativeError("Track reducer rejected its input");
    return value;
  };
}

/** The accepted evaluator, with private bindings to the early native accesses. */
export function bindBlock(instance: WebAssembly.Instance): EvaluateBlock {
  const {
    memory,
    output_ptr: output,
    phase,
    timed,
    block_composed: composed,
  } = exportsOf(instance) as BlockExports;
  if (
    typeof output !== "function" ||
    typeof phase !== "function" ||
    typeof timed !== "function"
  )
    throw new NativeError("Missing private Block Wasm exports");
  const viewOutput = reader(memory, output);

  return ({ h, g, curve }, sample) => {
    const easing = curveId(curve);
    if (easing === -1) return { status: "failure", category: "invalid-input" };
    let status: number;
    if (sample.kind === "direct") status = phase(sample.phase, h, g, easing);
    else if (sample.kind === "composed") {
      if (typeof composed !== "function")
        throw new NativeError("Missing private Block composition evaluator");
      status = composed(
        sample.raw,
        h,
        g,
        easingIds[sample.easing],
        sample.loop === "pingPong" ? 1 : 0,
      );
    } else {
      const { ticks, duration } = sample;
      if (!validTime(ticks, duration))
        return { status: "failure", category: "invalid-input" };
      status = timed(toBigInt(ticks), toBigInt(duration), h, g, easing);
    }
    if (status !== 0) return { status: "failure", category: failure(status) };

    const view = viewOutput(8 * 40);
    const pose: Cube[] = [];
    for (let offset = 0; offset < 8 * 40; offset += 40) {
      const sign = signs[read(view, offset, true)];
      if (sign === undefined)
        throw new NativeError("Unknown Wasm sign identity");
      push(pose, {
        sign,
        halfEdge: read(view, offset + 8, true),
        center: [
          read(view, offset + 16, true),
          read(view, offset + 24, true),
          read(view, offset + 32, true),
        ],
      });
    }
    return { status: "success", pose };
  };
}

/** Private binding to the Orbit-enabled experiment. Copies every success. */
export function bindOrbit(instance: WebAssembly.Instance): EvaluateOrbit {
  const {
    memory,
    orbit_output_ptr: output,
    orbit_timed: timed,
    orbit_composed: composed,
  } = exportsOf(instance) as OrbitExports;
  if (
    typeof output !== "function" ||
    typeof timed !== "function" ||
    typeof composed !== "function"
  )
    throw new NativeError("Missing private Orbit Wasm exports");
  const viewOutput = reader(memory, output);

  return ({ count, radius, size }, sample, view) => {
    const ticks = sample.kind === "timed" ? sample.ticks : 0;
    const duration = sample.kind === "timed" ? sample.duration : 1;
    if (
      !isInteger(count) ||
      count < 1 ||
      count > 32 ||
      !validTime(ticks, duration)
    )
      return { status: "failure", category: "invalid-input" };

    const motion = view?.motion;
    const axis = motion?.type === "orbit" ? motion.axis : ([0, 0, 0] as const);
    const status =
      sample.kind !== "composed" && !view
        ? timed(toBigInt(ticks), toBigInt(duration), count, radius, size)
        : composed(
            count,
            radius,
            size,
            sample.kind === "composed" ? sample.raw : toBigInt(ticks),
            sample.kind === "composed" ? 0n : toBigInt(duration),
            sample.kind === "composed" && sample.loop === "pingPong" ? 1 : 0,
            sample.kind === "composed" ? easingIds[sample.easing] : 0,
            view?.yawDeg ?? 20,
            view?.pitchDeg ?? 25,
            view?.rollDeg ?? 0,
            pathIds[motion?.type ?? "fixed"],
            axis[0],
            axis[1],
            axis[2],
            motion?.type === "orbit" ? motion.angleDeg : 0,
            view?.raw ?? 0n,
            motion && motion.type !== "fixed" && motion.loop === "pingPong"
              ? 1
              : 0,
            motion && motion.type !== "fixed" ? easingIds[motion.easing] : 0,
          );
    if (status !== 0) return { status: "failure", category: failure(status) };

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
    return { status: "success", frame };
  };
}
