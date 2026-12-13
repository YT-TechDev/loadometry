// Phase 8F-3 bounded F06 pilot (appearance). NOT qualification evidence and
// never pooled with it: a small fixed design (6 pairs per profile) that
// describes the steady-state per-frame cost of an explicit base color on the
// loader, Host and staging path. No PASS/FAIL verdict is formed.
//
// A = omitted appearance, B = appearance.baseColor #3366CC; identical
// geometry, logical frame times and the actual release Wasm, in Node with
// the real runtime loader and Host over the test fixture platform (fake
// 160 px surface: browser decode, DOM writes and paint are NOT measured).
// Each batch uses fresh loaders, discards warm-up frames and times whole
// frames. The pair order follows the protocol's Fisher-Yates shuffle with
// xorshift32 seed 805202. A separate descriptive measurement times
// color-only configure calls (admission, role table, revision).
//
// Usage (after `npm --prefix packages/web run build`):
//   node research/experiments/v020-8f3-appearance/pilot.mjs [wasm] [--out file]
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import { relative } from "node:path";

const root = new URL("../../../", import.meta.url);
const web = (path) => new URL(`packages/web/${path}`, root).href;
const { normalizeConfig } = await import(web("dist/src/config.js"));
const { runtimeLoader } = await import(web("dist/src/loader.js"));
const { bindBlock, bindCatalog, bindOrbit, bindTrack, wasmReaders } =
  await import(web("dist/src/runtime-wasm.js"));
const { fixture, settle } = await import(web("test/fixture.mjs"));

const args = process.argv.slice(2);
const outIndex = args.indexOf("--out");
const out = outIndex < 0 ? undefined : args[outIndex + 1];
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
const CONFIGURES = 300;
const STEP_MS = 16;
const profiles = {
  block: { preset: "block" },
  orbit: { preset: "orbit" },
  helix: { preset: "helix" },
  particle: { preset: "particle", object: { count: 64 } },
};
const color = { baseColor: "#3366CC" };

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

async function loader(config) {
  const f = fixture();
  const init = (bind) => async () => {
    const instance = await WebAssembly.instantiate(module);
    return {
      evaluate: bind(instance, readers),
      advance: bindTrack(instance, readers),
    };
  };
  const handle = runtimeLoader(normalizeConfig(config), f.platform, {
    initializeBlock: init(bindBlock),
    initializeOrbit: init(bindOrbit),
    initializeCatalog: init(bindCatalog),
  });
  handle.show();
  await settle();
  f.frame(0);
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

async function frames(config) {
  const { f, handle } = await loader(config);
  const samples = [];
  for (let k = 1; k <= WARMUP + FRAMES; k++) {
    const start = now();
    f.frame(k * STEP_MS);
    const ns = Number(now() - start);
    if (k > WARMUP) samples.push(ns);
  }
  const painted = /,\["#/.test(f.commits.at(-1));
  if (painted !== Boolean(config.appearance))
    throw new Error("unexpected staging");
  handle.destroy();
  return summary(samples);
}

async function configures(config) {
  const { f, handle } = await loader(config);
  const colors = ["#3366CC", "#CC6633"];
  const samples = [];
  for (let k = 1; k <= WARMUP + CONFIGURES; k++) {
    f.time(k);
    const next = { ...config, appearance: { baseColor: colors[k % 2] } };
    const start = now();
    handle.configure(next);
    const ns = Number(now() - start);
    if (k > WARMUP) samples.push(ns);
  }
  handle.destroy();
  return summary(samples);
}

const timer = timerQuality();
const results = {};
for (const [name, config] of Object.entries(profiles)) {
  const pairs = [];
  for (const [index, order] of schedule.entries()) {
    const pair = { id: index + 1, order };
    for (const side of order)
      pair[side] = await frames(
        side === "B" ? { ...config, appearance: color } : config,
      );
    pair.configure = await configures(config);
    pairs.push(pair);
  }
  const meanA = pairs.reduce((s, p) => s + p.A.p95, 0) / PAIRS;
  const meanB = pairs.reduce((s, p) => s + p.B.p95, 0) / PAIRS;
  results[name] = {
    config,
    descriptive: {
      meanP95A: meanA,
      meanP95B: meanB,
      meanP95Difference: meanB - meanA,
      defaultAllowance: Math.max(100_000, 0.05 * meanA),
      p50RangeA: [
        Math.min(...pairs.map((p) => p.A.p50)),
        Math.max(...pairs.map((p) => p.A.p50)),
      ],
      p50RangeB: [
        Math.min(...pairs.map((p) => p.B.p50)),
        Math.max(...pairs.map((p) => p.B.p50)),
      ],
      configureP95s: pairs.map((p) => p.configure.p95),
    },
    pairs,
  };
}
const record = {
  kind: "phase-8f-3 F06 appearance pilot (not qualification evidence; do not pool)",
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
    color,
    pairs: PAIRS,
    warmupFrames: WARMUP,
    framesPerBatch: FRAMES,
    configuresPerBatch: CONFIGURES,
    frameStepMs: STEP_MS,
    seed: 805202,
    initial,
    schedule,
  },
  timer,
  results,
};
if (out) await writeFile(out, `${JSON.stringify(record)}\n`);
console.log(
  JSON.stringify({
    timer,
    descriptive: Object.fromEntries(
      Object.entries(results).map(([k, v]) => [k, v.descriptive]),
    ),
  }),
);
