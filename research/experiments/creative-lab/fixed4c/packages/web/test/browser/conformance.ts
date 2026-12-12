import * as ts from "../../experiments/typescript.js";
import {
  bind,
  compile,
  curveId,
  failure,
  signs,
} from "../../experiments/wasm.js";
import type { Center, Curve, Pose } from "../../src/evaluator.js";

type Result = ["success", ...string[]] | ["failure", string];
type Worker = (operation: string, args: string[]) => readonly number[] | Pose;

const bits = new DataView(new ArrayBuffer(8));
function decode(hex: string): number {
  bits.setBigUint64(0, BigInt(`0x${hex}`));
  return bits.getFloat64(0);
}

function encode(value: number): string {
  bits.setFloat64(0, value);
  return bits.getBigUint64(0).toString(16).padStart(16, "0");
}

function vec(args: string[], offset: number): Center {
  return [
    decode(args[offset]),
    decode(args[offset + 1]),
    decode(args[offset + 2]),
  ];
}

function injected(args: string[]): Pose {
  const pose = [];
  for (let i = 4; i < args.length; i += 5) {
    pose.push({
      sign: args[i],
      halfEdge: decode(args[i + 1]),
      center: vec(args, i + 2),
    });
  }
  return pose;
}

function encodeResult(
  operation: string,
  value: readonly number[] | Pose,
): string[] {
  if (
    operation === "phasePose" ||
    operation === "timedPose" ||
    operation === "faultPose"
  ) {
    return (value as Pose).flatMap(({ sign, halfEdge, center }) => [
      sign,
      encode(halfEdge),
      ...center.map(encode),
    ]);
  }
  return (value as readonly number[]).map((number, i) =>
    (operation === "play" || operation === "samples") && i % 3 === 0
      ? number === 0
        ? "outward"
        : "return"
      : encode(number),
  );
}

const typescript: Worker = (op, a) => {
  switch (op) {
    case "ease":
      return [ts.ease(decode(a[0]), a[1] as Curve)];
    case "lerp":
      return [ts.lerp(decode(a[0]), decode(a[1]), decode(a[2]))];
    case "vlerp":
      return ts.vlerp(vec(a, 0), vec(a, 3), decode(a[6]));
    case "point":
      return ts.point(vec(a, 0), decode(a[3]), vec(a, 4));
    case "play":
      return ts.play(BigInt(a[0]), BigInt(a[1]));
    case "samples": {
      if (a.length < 2) throw new ts.MathError("invalid-input");
      return a.slice(1).flatMap((t) => ts.play(BigInt(t), BigInt(a[0])));
    }
    case "phasePose":
      return ts.phasePose(
        decode(a[0]),
        decode(a[1]),
        decode(a[2]),
        a[3] as Curve,
      );
    case "timedPose":
      return ts.timedPose(
        BigInt(a[0]),
        BigInt(a[1]),
        decode(a[2]),
        decode(a[3]),
        a[4] as Curve,
      );
    case "faultPose":
      return ts.faultPose(
        decode(a[0]),
        decode(a[1]),
        decode(a[2]),
        a[3] as Curve,
        injected(a),
      );
    default:
      throw new Error(`Unexpected fixture operation ${op}`);
  }
};

async function wasmWorker() {
  const ordinaryBlob = await compile("/wasm/ordinary.wasm");
  const testBlob = await compile("/wasm/conformance.wasm");
  const ordinary = bind(await WebAssembly.instantiate(ordinaryBlob.module));
  const test = bind(await WebAssembly.instantiate(testBlob.module));
  if (Object.keys(ordinary.wasm).some((key) => key.startsWith("test_"))) {
    throw new Error("Ordinary prototype exposes fault injection");
  }
  const { test_input_ptr: inputPointer, test_operation: execute } = test.wasm;
  if (!inputPointer || !execute)
    throw new Error("Missing Wasm test operations");
  const invoke = (
    op: number,
    args: number[],
    t = 0n,
    d = 0n,
    curve = 0,
    cubes = 0,
  ) => {
    const input = new DataView(
      test.wasm.memory.buffer,
      inputPointer(),
      args.length * 8,
    );
    args.forEach((value, index) => {
      input.setFloat64(index * 8, value, true);
    });
    const status = execute(op, t, d, curve, cubes);
    if (status !== 0) throw new ts.MathError(failure(status));
  };
  const playback = (t: string, d: string) => {
    invoke(4, [], BigInt(t), BigInt(d));
    return test.readNumbers(3);
  };
  const worker: Worker = (op, a) => {
    let status: number;
    switch (op) {
      case "phasePose":
        status = ordinary.wasm.phase(
          decode(a[0]),
          decode(a[1]),
          decode(a[2]),
          curveId(a[3] as Curve),
        );
        if (status !== 0) throw new ts.MathError(failure(status));
        return ordinary.readPose();
      case "timedPose":
        status = ordinary.wasm.timed(
          BigInt(a[0]),
          BigInt(a[1]),
          decode(a[2]),
          decode(a[3]),
          curveId(a[4] as Curve),
        );
        if (status !== 0) throw new ts.MathError(failure(status));
        return ordinary.readPose();
      case "ease":
        invoke(0, [decode(a[0])], 0n, 0n, curveId(a[1] as Curve));
        return test.readNumbers(1);
      case "lerp":
        invoke(1, a.map(decode));
        return test.readNumbers(1);
      case "vlerp":
      case "point":
        invoke(op === "vlerp" ? 2 : 3, a.map(decode));
        return test.readNumbers(3);
      case "play":
        return playback(a[0], a[1]);
      case "samples":
        if (a.length < 2) throw new ts.MathError("invalid-input");
        return a.slice(1).flatMap((t) => playback(t, a[0]));
      case "faultPose": {
        const pose = injected(a);
        const fields =
          pose.length <= 8
            ? pose.flatMap(({ sign, halfEdge, center }) => [
                signs.indexOf(sign as (typeof signs)[number]),
                halfEdge,
                ...center,
              ])
            : [];
        invoke(
          5,
          [decode(a[0]), decode(a[1]), decode(a[2]), ...fields],
          0n,
          0n,
          curveId(a[3] as Curve),
          pose.length,
        );
        return test.readPose();
      }
      default:
        throw new Error(`Unexpected fixture operation ${op}`);
    }
  };
  return {
    worker,
    wasm: [
      {
        role: "ordinary phasePose/timedPose",
        sha256: ordinaryBlob.sha256,
        bytes: ordinaryBlob.bytes,
        exports: Object.keys(ordinary.wasm),
      },
      {
        role: "test operations",
        sha256: testBlob.sha256,
        bytes: testBlob.bytes,
      },
    ],
  };
}

export async function run(
  backend: "wasm" | "typescript",
  requests: [string, string[]][],
) {
  const { worker, wasm } =
    backend === "wasm" ? await wasmWorker() : { worker: typescript, wasm: [] };
  const stats: Record<string, number> = {};
  const results: Result[] = requests.map(([op, args]) => {
    stats[op] = (stats[op] ?? 0) + 1;
    try {
      return ["success", ...encodeResult(op, worker(op, args))];
    } catch (error) {
      if (error instanceof ts.MathError) return ["failure", error.category];
      throw error;
    }
  });
  return { results, stats, wasm, browser: navigator.userAgent };
}
