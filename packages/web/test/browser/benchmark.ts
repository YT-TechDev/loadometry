import { browserPlatform } from "../../src/browser.js";
import type {
  Evaluate,
  Evaluation,
  Motion,
  Sample,
} from "../../src/evaluator.js";
import { Host } from "../../src/host.js";
import { stubSurfaces } from "./stub.js";

type BackendName = "wasm" | "typescript";
const motion: Motion = {
  h: 0.5,
  g: 0.75,
  duration: 1_500_000,
  curve: "EaseInOutSine",
};
const sizes = [
  [160, 160],
  [48, 48],
  [320, 180],
] as const;
const repetitions = 256;
const frames = 8;

async function load(name: BackendName) {
  const start = performance.now();
  if (name === "wasm") {
    const { bind, compile } = await import("../../experiments/wasm.js");
    const importMs = performance.now() - start;
    const { module, ...artifact } = await compile("/wasm/ordinary.wasm");
    const beginInstance = performance.now();
    const runtime = bind(await WebAssembly.instantiate(module));
    const initializeMs = performance.now() - beginInstance;
    const evaluate = (
      sample: Sample,
      clocks: { evaluateMs: number; transferMs: number },
    ): Evaluation => {
      const begin = performance.now();
      const status = runtime.run(motion, sample);
      const evaluated = performance.now();
      if (status !== 0) throw new Error(`Benchmark Wasm status ${status}`);
      const pose = runtime.readPose();
      clocks.evaluateMs += evaluated - begin;
      clocks.transferMs += performance.now() - evaluated;
      return { status: "success", pose };
    };
    return {
      evaluate,
      stages: {
        importMs,
        ...artifact,
        initializeMs,
        totalMs: performance.now() - start,
      },
    };
  }
  const { evaluate: baseline } = await import(
    "../../experiments/typescript.js"
  );
  const importMs = performance.now() - start;
  return {
    evaluate: (
      sample: Sample,
      clocks: { evaluateMs: number; transferMs: number },
    ) => {
      const begin = performance.now();
      const result = baseline(motion, sample);
      clocks.evaluateMs += performance.now() - begin;
      return result;
    },
    stages: { importMs, totalMs: performance.now() - start },
  };
}

async function mount(count: number, evaluate: Evaluate, redraws: number) {
  const group = document.createElement("section");
  group.style.cssText = "display:flex;flex-wrap:wrap";
  document.body.append(group);
  const metrics = {
    intentAt: 0,
    firstMs: 0,
    allMs: 0,
    preparationMs: 0,
    attachedMarkers: 0,
    frameGaps: [] as number[],
  };
  const hosts = Array.from({ length: count }, (_, index) => {
    const slot = document.createElement("div");
    const [width, height] = sizes[index % sizes.length];
    slot.style.cssText = `width:${width}px;height:${height}px;flex:none`;
    group.append(slot);
    return new Host(
      browserPlatform(slot, stubSurfaces(slot)),
      async () => ({
        evaluate,
        prepare(pose, context, sample) {
          const start = performance.now();
          const staging = JSON.stringify({
            width: context.width,
            height: context.height,
            center: pose[0].center,
            sample,
          });
          metrics.preparationMs += performance.now() - start;
          return staging;
        },
      }),
      motion,
    );
  });
  const start = performance.now();
  let observer: MutationObserver | undefined;
  let timeout: number | undefined;
  let remaining = 0;
  metrics.intentAt = start;
  try {
    const submission = new Promise<{ firstMs: number; allMs: number }>(
      (resolve, reject) => {
        let firstMs: number | undefined;
        observer = new MutationObserver(() => {
          const submitted = group.querySelectorAll(
            "[data-loadometry-stub]",
          ).length;
          if (submitted > 0 && firstMs === undefined)
            firstMs = performance.now() - start;
          if (submitted === count && firstMs !== undefined) {
            resolve({ firstMs, allMs: performance.now() - start });
          }
        });
        observer.observe(group, {
          subtree: true,
          childList: true,
          attributes: true,
          attributeFilter: ["data-loadometry-stub"],
        });
        timeout = window.setTimeout(
          () => reject(new Error("No complete stub submission")),
          8000,
        );
      },
    );
    const requests = hosts.map((host) => host.show());
    const submitted = await submission;
    observer?.disconnect();
    Object.assign(metrics, submitted);
    let previousFrame = performance.now();
    for (let frame = 0; frame < redraws; frame++) {
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => resolve()),
      );
      const now = performance.now();
      metrics.frameGaps.push(now - previousFrame);
      previousFrame = now;
    }
    metrics.attachedMarkers = group.querySelectorAll(
      "[data-loadometry-stub]",
    ).length;
    if (requests.some((request) => request?.diagnostics().length))
      throw new Error("Benchmark host failed");
  } finally {
    observer?.disconnect();
    if (timeout !== undefined) clearTimeout(timeout);
    for (const host of hosts) host.destroy();
    remaining = group.querySelectorAll("[data-loadometry-stub]").length;
    group.remove();
  }
  if (remaining) throw new Error("Owned marker remained attached");
  return metrics;
}

export async function run(backend: BackendName, order: number[]) {
  if (
    document.visibilityState !== "visible" ||
    matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    throw new Error("Benchmark requires a foreground page with full motion");
  }
  const beforeLoad = performance.now();
  const adapter = await load(backend);
  const integrals = { evaluateMs: 0, transferMs: 0, calls: 0 };
  const evaluate: Evaluate = (_, sample) => {
    integrals.calls++;
    return adapter.evaluate(sample, integrals);
  };
  const coldSlot = await mount(1, evaluate, 0);
  const startToFirstMarkerMs =
    coldSlot.intentAt + coldSlot.firstMs - beforeLoad;
  const workloads = [];
  for (const count of order) {
    if (![1, 8, 32].includes(count))
      throw new Error("Invalid fixture instance count");
    integrals.evaluateMs = 0;
    integrals.transferMs = 0;
    integrals.calls = 0;
    const warm = await mount(count, evaluate, frames);
    const hostEval = { ...integrals };
    const calls = count * repetitions;
    const ticks = Array.from({ length: calls }, (_, i) => ({
      kind: "timed" as const,
      ticks: i * 8191,
      duration: motion.duration,
    }));
    const microbatch = { evaluateMs: 0, transferMs: 0, calls, totalMs: 0 };
    const start = performance.now();
    for (const sample of ticks) adapter.evaluate(sample, microbatch);
    microbatch.totalMs = performance.now() - start;
    workloads.push({ count, warm, hostEval, microbatch });
  }
  const resources = performance
    .getEntriesByType("resource")
    .filter(
      (entry): entry is PerformanceResourceTiming =>
        entry instanceof PerformanceResourceTiming &&
        /\.(js|wasm)$/.test(new URL(entry.name).pathname),
    )
    .map((entry) => ({
      path: new URL(entry.name).pathname,
      encodedBodySize: entry.encodedBodySize,
      decodedBodySize: entry.decodedBodySize,
      transferSize: entry.transferSize,
    }));
  return {
    backend,
    stages: adapter.stages,
    coldSlot,
    startToFirstMarkerMs,
    workloads,
    resources,
    device: {
      userAgent: navigator.userAgent,
      hardwareConcurrency: navigator.hardwareConcurrency,
      dpr: devicePixelRatio,
      screen: [screen.width, screen.height],
      viewport: [innerWidth, innerHeight],
      visibility: document.visibilityState,
    },
  };
}

if (location.pathname === "/") {
  const title = document.createElement("h1");
  title.textContent = "Loadometry Phase 4A measurement fixture";
  const control = document.createElement("button");
  control.textContent = "Run measurement";
  const output = document.createElement("pre");
  const params = new URLSearchParams(location.search);
  const backend =
    params.get("backend") === "typescript" ? "typescript" : "wasm";
  title.textContent += ` · ${backend}`;
  control.addEventListener("click", async () => {
    control.disabled = true;
    output.textContent = "Measuring…";
    try {
      output.textContent = JSON.stringify(
        await run(backend, [1, 8, 32]),
        null,
        2,
      );
    } catch (error) {
      output.textContent = String(error);
    } finally {
      control.disabled = false;
    }
  });
  document.body.append(title, control, output);
}
