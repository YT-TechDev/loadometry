// Phase 8F-2 bounded F06 pilot. NOT qualification evidence and never pooled
// with it: a small fixed design (6 pairs) that characterizes timer resolution,
// instrumentation overhead, warm-up and batch-to-batch spread for the
// preregistration the F06 protocol requires. No PASS/FAIL verdict is formed.
//
// A = legacy runtime loader (createLoader path), B = camera runtime loader
// with an orientation-only interior transition (zoom stays at the configured
// 1, so staging work matches A); both Orbit count 8 in the fake 160 px
// surface, the same logical frame times and the actual release Wasm. Each
// batch uses fresh loaders, discards warm-up frames and times whole frames
// (clock read, evaluation, staging, publish to the fixture surface). Command
// admission (transitionCamera retargets) and a zoom-changing transition (Bz,
// which rebuilds the zoom-dependent staging every frame) are timed
// separately on camera loaders, outside the A/B pairs.
//
// --spatial configures yawDeg 30 for both sides, so A also takes the legacy
// spatial-camera evaluation instead of the default fixed view.
//
// Usage (after `npm --prefix packages/web run build`):
//   node research/experiments/v020-8f2-pilot/pilot.mjs [wasm] [--spatial]
//     [--out file]
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import { relative } from "node:path";

const root = new URL("../../../", import.meta.url);
const web = (path) => new URL(`packages/web/${path}`, root).href;
const { normalizeConfig } = await import(web("dist/src/config.js"));
const { runtimeLoader } = await import(web("dist/src/loader.js"));
const { bindOrbit, bindTrack, wasmReaders } = await import(
  web("dist/src/runtime-wasm.js")
);
const { bindOrbitTransition, bindTransitionPose } = await import(
  web("dist/src/runtime-wasm-camera.js")
);
const { fixture, settle } = await import(web("test/fixture.mjs"));

const args = process.argv.slice(2);
const outIndex = args.indexOf("--out");
const out = outIndex < 0 ? undefined : args[outIndex + 1];
const spatial = args.includes("--spatial");
const config = spatial
  ? { preset: "orbit", camera: { yawDeg: 30 } }
  : { preset: "orbit" };
const wasmPath =
  args.find((arg, i) => !arg.startsWith("--") && i !== outIndex + 1) ??
  new URL(
    "target/wasm32-unknown-unknown/wasm-release/loadometry_wasm.wasm",
    root,
  ).pathname;
const bytes = await readFile(wasmPath);
const module = await WebAssembly.compile(bytes);
const readers = wasmReaders(WebAssembly);

const PAIRS = 6;
const WARMUP = 200;
const FRAMES = 300;
const COMMANDS = 300;
const STEP_MS = 16;

// F06 xorshift32 and draw(n) (rejection sampling), seeded per protocol.
function rng(seed) {
  let x = seed >>> 0;
  const next = () => {
    x ^= x << 13;
    x >>>= 0;
    x ^= x >>> 17;
    x ^= x << 5;
    x >>>= 0;
    return x;
  };
  return (n) => {
    const limit = n * Math.floor((2 ** 32 - 1) / n);
    for (;;) {
      const r = next() - 1;
      if (r >= 0 && r < limit) return r % n;
    }
  };
}
const draw = rng(805202);
const initial = [
  ...Array(PAIRS / 2).fill("AB"),
  ...Array(PAIRS / 2).fill("BA"),
];
const schedule = [...initial];
for (let i = schedule.length - 1; i >= 1; i--) {
  const j = draw(i + 1);
  [schedule[i], schedule[j]] = [schedule[j], schedule[i]];
}

const now = () => process.hrtime.bigint();
function timerQuality() {
  let min = Number.POSITIVE_INFINITY;
  const empty = [];
  for (let i = 0; i < 20_000; i++) {
    const a = now();
    const b = now();
    const delta = Number(b - a);
    if (delta > 0 && delta < min) min = delta;
    empty.push(delta);
  }
  empty.sort((p, q) => p - q);
  return { resolutionNs: min, emptyRegionP50Ns: empty[empty.length >> 1] };
}

async function loader(commands, zoom = 1) {
  const f = fixture();
  const init = (bind, bindCommand) => async () => {
    const instance = await WebAssembly.instantiate(module);
    return {
      evaluate: bind(instance, readers),
      advance: bindTrack(instance, readers),
      command: commands ? bindCommand(instance, readers) : undefined,
      pose: commands ? bindTransitionPose(instance, readers) : undefined,
    };
  };
  const handle = runtimeLoader(
    normalizeConfig(config),
    f.platform,
    {
      initializeOrbit: init(bindOrbit, bindOrbitTransition),
      initializeBlock: async () => {
        throw new Error("unused");
      },
      initializeCatalog: async () => {
        throw new Error("unused");
      },
    },
    0,
    () => {},
    undefined,
    commands,
  );
  handle.show();
  await settle();
  f.frame(0);
  if (commands)
    handle.transitionCamera({
      target: { orientation: [1, 0, 0, 0], zoom },
      durationMs: 60_000,
    });
  return { f, handle };
}

const quantile = (sorted, q) =>
  sorted[Math.ceil((q * sorted.length) / 100) - 1];
function summary(samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  return {
    n: sorted.length,
    p50: quantile(sorted, 50),
    p95: quantile(sorted, 95),
    raw: samples,
  };
}

async function frames(commands, zoom = 1) {
  const { f, handle } = await loader(commands, zoom);
  const samples = [];
  for (let k = 1; k <= WARMUP + FRAMES; k++) {
    const start = now();
    f.frame(k * STEP_MS);
    const ns = Number(now() - start);
    if (k > WARMUP) samples.push(ns);
  }
  if (commands) {
    const { orientation } = handle.getCameraPose();
    if (!(orientation[0] > 0 && orientation[0] < 1))
      throw new Error("transition was not interior");
  }
  handle.destroy();
  return summary(samples);
}

async function admission() {
  const { f, handle } = await loader(true);
  const targets = [
    { target: { orientation: [0, 1, 0, 0], zoom: 0.75 }, durationMs: 1_000 },
    { target: { orientation: [1, 0, 0, 0], zoom: 0.5 }, durationMs: 1_000 },
  ];
  const samples = [];
  for (let k = 1; k <= WARMUP + COMMANDS; k++) {
    f.time(k);
    const start = now();
    const accepted = handle.transitionCamera(targets[k % 2]);
    const ns = Number(now() - start);
    if (!accepted) throw new Error("command rejected");
    if (k > WARMUP) samples.push(ns);
  }
  handle.destroy();
  return summary(samples);
}

const timer = timerQuality();
const pairs = [];
for (const [index, order] of schedule.entries()) {
  const pair = { id: index + 1, order };
  for (const side of order) pair[side] = await frames(side === "B");
  pair.admission = await admission();
  pair.Bz = await frames(true, 0.5);
  pairs.push(pair);
}
const meanA = pairs.reduce((s, p) => s + p.A.p95, 0) / PAIRS;
const meanB = pairs.reduce((s, p) => s + p.B.p95, 0) / PAIRS;
const record = {
  kind: "phase-8f-2 F06 pilot (not qualification evidence; do not pool)",
  environment: {
    node: process.version,
    platform: `${os.platform()} ${os.release()} ${os.arch()}`,
    cpu: os.cpus()[0]?.model,
    cpus: os.cpus().length,
    wasm: {
      path: relative(root.pathname, wasmPath),
      sha256: createHash("sha256").update(bytes).digest("hex"),
      bytes: bytes.length,
    },
  },
  design: {
    config,
    pairs: PAIRS,
    warmupFrames: WARMUP,
    framesPerBatch: FRAMES,
    commandsPerBatch: COMMANDS,
    frameStepMs: STEP_MS,
    seed: 805202,
    initial,
    schedule,
  },
  timer,
  descriptive: {
    meanP95A: meanA,
    meanP95B: meanB,
    meanP95Difference: meanB - meanA,
    defaultAllowance: Math.max(100_000, 0.05 * meanA),
    admissionP95s: pairs.map((p) => p.admission.p95),
    zoomTransitionP95s: pairs.map((p) => p.Bz.p95),
  },
  pairs,
};
if (out) await writeFile(out, `${JSON.stringify(record)}\n`);
const short = pairs.map((p) => ({
  id: p.id,
  order: p.order,
  A: [p.A.p50, p.A.p95],
  B: [p.B.p50, p.B.p95],
  admission: [p.admission.p50, p.admission.p95],
  Bz: [p.Bz.p50, p.Bz.p95],
}));
console.log(
  JSON.stringify({ timer, descriptive: record.descriptive, pairs: short }),
);
