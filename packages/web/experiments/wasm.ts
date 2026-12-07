import type {
  Curve,
  Evaluate,
  MathFailure,
  Motion,
  Pose,
  Sample,
} from "../src/evaluator.js";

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
export const curveId = (curve: Curve) => (curve === "Linear" ? 0 : 1);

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

  const run = (motion: Motion, sample: Sample): number => {
    const { h, g, curve } = motion;
    return sample.kind === "direct"
      ? wasm.phase(sample.phase, h, g, curveId(curve))
      : wasm.timed(
          BigInt(sample.ticks),
          BigInt(sample.duration),
          h,
          g,
          curveId(curve),
        );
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

  const evaluate: Evaluate = (motion, sample) => {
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
