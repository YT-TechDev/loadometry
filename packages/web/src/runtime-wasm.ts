import { curveId, failure, signs } from "../experiments/wasm.js";
import type { Cube, Evaluate } from "./evaluator.js";
import { descriptor, push, uncurry } from "./intrinsics.js";
import type { EvaluateOrbit } from "./orbit.js";

type BlockExports = WebAssembly.Exports & {
  memory: WebAssembly.Memory;
  output_ptr(): number;
  phase(p: number, h: number, g: number, easing: number): number;
  timed(t: bigint, d: bigint, h: number, g: number, easing: number): number;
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
};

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

/** The accepted evaluator, with private bindings to the early native accesses. */
export function bindBlock(instance: WebAssembly.Instance): Evaluate {
  const {
    memory,
    output_ptr: output,
    phase,
    timed,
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
    else {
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
  } = exportsOf(instance) as OrbitExports;
  if (typeof output !== "function" || typeof timed !== "function")
    throw new NativeError("Missing private Orbit Wasm exports");
  const viewOutput = reader(memory, output);

  return ({ count, radius, size }, sample) => {
    const ticks = sample.kind === "direct" ? 0 : sample.ticks;
    const duration = sample.kind === "direct" ? 1 : sample.duration;
    if (
      !isInteger(count) ||
      count < 1 ||
      count > 32 ||
      !validTime(ticks, duration)
    )
      return { status: "failure", category: "invalid-input" };

    const status = timed(
      toBigInt(ticks),
      toBigInt(duration),
      count,
      radius,
      size,
    );
    if (status !== 0) return { status: "failure", category: failure(status) };

    const view = viewOutput(count * 24);
    const frame: (readonly [number, number, number])[] = [];
    for (let index = 0; index < count; index++) {
      const offset = index * 24;
      push(frame, [
        read(view, offset, true),
        read(view, offset + 8, true),
        read(view, offset + 16, true),
      ]);
    }
    return { status: "success", frame };
  };
}
