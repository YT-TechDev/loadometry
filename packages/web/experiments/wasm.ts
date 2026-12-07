import type {
  Curve,
  Evaluation,
  MathFailure,
  Motion,
  Pose,
} from "../src/evaluator.js";
import { type PoseSample, validTime } from "./pose-input.js";

export const signs = [
  "---",
  "--+",
  "-+-",
  "-++",
  "+--",
  "+-+",
  "++-",
  "+++",
] as const;
export const categories: readonly MathFailure[] = [
  "invalid-input",
  "internal-invariant",
  "unrepresentable-result",
];
const invalidInput = 1;

export function curveId(curve: Curve): number {
  switch (curve) {
    case "Linear":
      return 0;
    case "EaseInOutSine":
      return 1;
    default:
      return -1;
  }
}

function inRange(value: number, min: number, max: number): boolean {
  return Number.isFinite(value) && value >= min && value <= max;
}

type Exports = WebAssembly.Exports & {
  memory: WebAssembly.Memory;
  output_ptr(): number;
  phase(p: number, h: number, g: number, easing: number): number;
  timed(t: bigint, d: bigint, h: number, g: number, easing: number): number;
  test_input_ptr?: () => number;
  test_operation?: (
    op: number,
    t: bigint,
    d: bigint,
    easing: number,
    count: number,
  ) => number;
};

export function failure(status: number): MathFailure {
  const category = categories[status - 1];
  if (!category) throw new Error(`Unknown Wasm result status ${status}`);
  return category;
}

export function bind(instance: WebAssembly.Instance) {
  const wasm = instance.exports as Exports;
  if (
    !(wasm.memory instanceof WebAssembly.Memory) ||
    typeof wasm.phase !== "function" ||
    typeof wasm.timed !== "function" ||
    typeof wasm.output_ptr !== "function"
  ) {
    throw new Error("Missing private Wasm exports");
  }

  const run = (motion: Motion, sample: PoseSample): number => {
    const { h, g, curve } = motion;
    const easing = curveId(curve);
    if (easing === -1 || !inRange(h, 2 ** -10, 1) || !inRange(g, 0, 4)) {
      return invalidInput;
    }
    if (sample.kind === "direct") {
      const { phase } = sample;
      return inRange(phase, 0, 1)
        ? wasm.phase(phase, h, g, easing)
        : invalidInput;
    }
    if (sample.kind === "timed") {
      const { ticks, duration } = sample;
      if (validTime(ticks, duration)) {
        return wasm.timed(BigInt(ticks), BigInt(duration), h, g, easing);
      }
    }
    return invalidInput;
  };

  const readNumbers = (count: number): number[] => {
    const view = new DataView(wasm.memory.buffer, wasm.output_ptr(), count * 8);
    return Array.from({ length: count }, (_, i) =>
      view.getFloat64(i * 8, true),
    );
  };

  const readPose = (): Pose => {
    const view = new DataView(wasm.memory.buffer, wasm.output_ptr(), 8 * 5 * 8);
    const pose = [];
    for (let offset = 0; offset < view.byteLength; offset += 40) {
      const sign = signs[view.getFloat64(offset, true)];
      if (sign === undefined) throw new Error("Unknown Wasm sign identity");
      const halfEdge = view.getFloat64(offset + 8, true);
      pose.push({
        sign,
        halfEdge,
        center: [
          view.getFloat64(offset + 16, true),
          view.getFloat64(offset + 24, true),
          view.getFloat64(offset + 32, true),
        ] as const,
      });
    }
    return pose;
  };

  const evaluate = (motion: Motion, sample: PoseSample): Evaluation => {
    const status = run(motion, sample);
    return status === 0
      ? { status: "success", pose: readPose() }
      : { status: "failure", category: failure(status) };
  };
  return { wasm, run, readNumbers, readPose, evaluate };
}

export async function compile(path: string) {
  const start = performance.now();
  const response = await fetch(path, { cache: "no-store" });
  if (!response.ok) throw new Error(`Wasm fetch HTTP ${response.status}`);
  const bytes = await response.arrayBuffer();
  const fetched = performance.now();
  const sha256 = Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
    (byte) => byte.toString(16).padStart(2, "0"),
  ).join("");
  const compileStart = performance.now();
  const module = await WebAssembly.compile(bytes);
  return {
    module,
    sha256,
    bytes: bytes.byteLength,
    fetchMs: fetched - start,
    digestMs: compileStart - fetched,
    compileMs: performance.now() - compileStart,
  };
}
