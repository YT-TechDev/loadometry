import { curveId, failure, signs } from "../experiments/wasm.js";
import {
  type CatalogConfig,
  crystalFaceCount,
  type EvaluateCatalog,
  type Facet,
  type Mark,
} from "./catalog.js";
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

export type OrbitExports = WebAssembly.Exports & {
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

export type CatalogExports = WebAssembly.Exports & {
  memory: WebAssembly.Memory;
  catalog_output_ptr(): number;
  catalog_composed(
    kind: number,
    count: number,
    first: number,
    second: number,
    third: number,
    seed: number,
    objectRaw: bigint,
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

export const easingIds: Readonly<Record<Easing, number>> = freeze({
  linear: 0,
  easeInOutSine: 1,
  easeInOutCubic: 2,
});
export const pathIds: Readonly<Record<CameraPath, number>> = freeze({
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
/** Native Wasm accessors of one realm; a missing one fails at binding. */
export interface WasmReaders {
  readonly exports:
    | ((instance: WebAssembly.Instance) => WebAssembly.Exports)
    | undefined;
  readonly buffer: ((memory: WebAssembly.Memory) => ArrayBuffer) | undefined;
}

/**
 * Captures the accessors of one WebAssembly namespace. Never called at
 * import: Profile B captures them at enrollment, after its capability checks;
 * the private R3 bundle captures them in its trusted early script.
 */
export function wasmReaders(webAssembly: typeof WebAssembly): WasmReaders {
  const Instance = webAssembly.Instance;
  const Memory = webAssembly.Memory;
  const exportsGetter =
    typeof Instance === "function"
      ? descriptor(Instance.prototype, "exports")?.get
      : undefined;
  const bufferGetter =
    typeof Memory === "function"
      ? descriptor(Memory.prototype, "buffer")?.get
      : undefined;
  return freeze({
    exports: exportsGetter && uncurry(exportsGetter),
    buffer: bufferGetter && uncurry(bufferGetter),
  });
}

export function exportsOf(
  instance: WebAssembly.Instance,
  readers: WasmReaders,
): WebAssembly.Exports {
  if (!readers.exports)
    throw new NativeError("Missing private Wasm exports getter");
  return readers.exports(instance);
}

export function reader(
  memory: WebAssembly.Memory,
  output: () => number,
  readers: WasmReaders,
) {
  const readBuffer = readers.buffer;
  if (!readBuffer?.(memory))
    throw new NativeError("Missing private Wasm memory");
  return (bytes: number) => new View(readBuffer(memory), output(), bytes);
}

export function validTime(ticks: number, duration: number): boolean {
  return (
    isSafeInteger(ticks) &&
    ticks >= 0 &&
    isInteger(duration) &&
    duration >= 1 &&
    duration <= 0xffffffff
  );
}

export function bindTrack(
  instance: WebAssembly.Instance,
  readers: WasmReaders,
): AdvanceTrack {
  const { track_position: position } = exportsOf(
    instance,
    readers,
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
export function bindBlock(
  instance: WebAssembly.Instance,
  readers: WasmReaders,
): EvaluateBlock {
  const {
    memory,
    output_ptr: output,
    phase,
    timed,
    block_composed: composed,
  } = exportsOf(instance, readers) as BlockExports;
  if (
    typeof output !== "function" ||
    typeof phase !== "function" ||
    typeof timed !== "function"
  )
    throw new NativeError("Missing private Block Wasm exports");
  const viewOutput = reader(memory, output, readers);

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
export function bindOrbit(
  instance: WebAssembly.Instance,
  readers: WasmReaders,
): EvaluateOrbit {
  const {
    memory,
    orbit_output_ptr: output,
    orbit_timed: timed,
    orbit_composed: composed,
  } = exportsOf(instance, readers) as OrbitExports;
  if (
    typeof output !== "function" ||
    typeof timed !== "function" ||
    typeof composed !== "function"
  )
    throw new NativeError("Missing private Orbit Wasm exports");
  const viewOutput = reader(memory, output, readers);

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

export type WireGeometry = readonly [
  kind: number,
  count: number,
  first: number,
  second: number,
  third: number,
  seed: number,
];

export function wireGeometry(config: CatalogConfig): WireGeometry {
  switch (config.preset) {
    case "helix": {
      const { count, turns, radius, height } = config.object;
      return [0, count, turns, radius, height, 0];
    }
    case "crystal": {
      const { size, pulse } = config.object;
      return [1, 0, size, pulse, 0, 0];
    }
    case "wave": {
      const { count, amplitude, wavelength } = config.object;
      return [2, count, amplitude, wavelength, 0, 0];
    }
    case "particle": {
      const { count, radius, seed } = config.object;
      return [3, count, radius, 0, 0, seed];
    }
  }
}

/** Reads bounded numeric records from the private catalog extension. */
export function bindCatalog(
  instance: WebAssembly.Instance,
  readers: WasmReaders,
): EvaluateCatalog {
  const {
    memory,
    catalog_output_ptr: output,
    catalog_composed: composed,
  } = exportsOf(instance, readers) as CatalogExports;
  if (typeof output !== "function" || typeof composed !== "function")
    throw new NativeError("Missing private catalog Wasm exports");
  const viewOutput = reader(memory, output, readers);

  return (config, sample, view) => {
    const wire = wireGeometry(config);
    const { motion } = view;
    const axis = motion.type === "orbit" ? motion.axis : ([0, 0, 0] as const);
    const status = composed(
      wire[0],
      wire[1],
      wire[2],
      wire[3],
      wire[4],
      wire[5],
      sample.kind === "composed" ? sample.raw : 0n,
      sample.kind === "composed" && sample.loop === "pingPong" ? 1 : 0,
      sample.kind === "composed" ? easingIds[sample.easing] : 0,
      view.yawDeg,
      view.pitchDeg,
      view.rollDeg,
      pathIds[motion.type],
      axis[0],
      axis[1],
      axis[2],
      motion.type === "orbit" ? motion.angleDeg : 0,
      view.raw,
      motion.type !== "fixed" && motion.loop === "pingPong" ? 1 : 0,
      motion.type !== "fixed" ? easingIds[motion.easing] : 0,
    );
    if (status !== 0) return { status: "failure", category: failure(status) };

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
    return { status: "success", frame: { extent, marks, facets } };
  };
}
