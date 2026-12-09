// D4 measurement runner. Writes one JSON object per line to stdout.
//   node measure.mjs footprint
//   node measure.mjs init <chromium|firefox|webkit> [repeats]
//   node measure.mjs frame <chromium|firefox|webkit> <plain|probe> <matrix> [repeats]
//   node measure.mjs conditions chromium
import { execFileSync } from "node:child_process";
import { readdir, readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import os from "node:os";
import { brotliCompressSync, constants, gzipSync } from "node:zlib";
import { createHash } from "node:crypto";
import { buildAll, out, root } from "./build.mjs";
import { runtimeWasm, startServer } from "./server.mjs";

const require = createRequire(`${root}packages/web/package.json`);
const playwright = require("playwright");
const [phase, engine = "chromium", variant = "plain", matrix = "core", repeatArg] =
  process.argv.slice(2);
const candidateOf = (name) => name.replace(/-?probe$/, "").replace(/^plain$/, "") || "baseline";
const probed = (name) => name.endsWith("probe");
const emit = (record) => process.stdout.write(`${JSON.stringify(record)}\n`);
const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();

const round = (value) => Math.round(value * 1000) / 1000;
export function stats(values) {
  if (!values || values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const at = (q) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
  const sum = sorted.reduce((a, b) => a + b, 0);
  return {
    n: sorted.length,
    mean: round(sum / sorted.length),
    p50: round(at(0.5)),
    p95: round(at(0.95)),
    max: round(sorted[sorted.length - 1]),
  };
}

function sizes(bytes) {
  return {
    raw: bytes.length,
    gzip: gzipSync(bytes, { level: 9 }).length,
    brotli: brotliCompressSync(bytes, {
      params: { [constants.BROTLI_PARAM_QUALITY]: 11 },
    }).length,
  };
}

async function footprint() {
  await buildAll();
  const wasm = await readFile(runtimeWasm);
  const plain = await readFile(`${out}plain.js`);
  const minified = await readFile(`${out}minified.js`);
  const meta = JSON.parse(await readFile(`${out}minified.meta.json`, "utf8"));
  const [output] = Object.values(meta.outputs);
  const composition = Object.entries(output.inputs)
    .map(([file, { bytesInOutput }]) => [file.replace(/^.*?(packages|research)\//, "$1/"), bytesInOutput])
    .sort((a, b) => b[1] - a[1]);
  const lock = JSON.parse(await readFile(`${root}packages/web/package-lock.json`, "utf8"));
  emit({
    kind: "footprint",
    wasm: { ...sizes(wasm), sha256: createHash("sha256").update(wasm).digest("hex") },
    bootstrapUnminified: sizes(plain),
    bootstrapMinifiedEstimate: sizes(minified),
    minifiedComposition: composition,
    runtimeDependencies: Object.keys(lock.packages[""].dependencies ?? {}),
    devDependencies: Object.keys(lock.packages[""].devDependencies ?? {}),
  });
}

async function metadata(browser, page) {
  return {
    kind: "environment",
    engine,
    browserVersion: browser.version(),
    commit: git("rev-parse", "HEAD"),
    tree: git("rev-parse", "HEAD^{tree}"),
    dirty: git("status", "--porcelain", "--untracked-files=no") !== "",
    os: `${os.type()} ${os.release()} ${os.arch()}`,
    cpus: os.cpus().length,
    cpuModel: os.cpus()[0]?.model,
    node: process.version,
    page: await page.evaluate(() => d4.environment()),
  };
}

async function openPage(browser, { dpr = 1, reduced = false, kind = "plain" } = {}) {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    deviceScaleFactor: dpr,
    reducedMotion: reduced ? "reduce" : "no-preference",
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await page.goto(`${server.origin}/d4?variant=${kind}`);
  await page.waitForFunction(() => document.documentElement.dataset.ready === "true");
  return { context, page, errors };
}

async function cdpMetrics(cdp) {
  if (!cdp) return null;
  const { metrics } = await cdp.send("Performance.getMetrics");
  const pick = {};
  for (const { name, value } of metrics)
    if (["TaskDuration", "ScriptDuration", "LayoutDuration", "RecalcStyleDuration", "JSHeapUsedSize", "Nodes"].includes(name))
      pick[name] = value;
  return pick;
}

// Sum of utime+stime ticks (/proc/<pid>/stat fields 14 and 15) over every
// process whose command line contains "pw-browsers" at the time of the scan.
// Process ownership by this benchmark is not verified, and processes that
// start or exit between two scans are only partly counted. Linux /proc only.
const clockTick = 10; // ms per tick, assuming CLK_TCK=100 (not recorded per run)
async function browserCpuMs() {
  let ticks = 0;
  for (const pid of await readdir("/proc")) {
    if (!/^\d+$/.test(pid)) continue;
    try {
      const command = await readFile(`/proc/${pid}/cmdline`, "utf8");
      if (!command.includes("pw-browsers")) continue;
      const stat = await readFile(`/proc/${pid}/stat`, "utf8");
      const fields = stat.slice(stat.lastIndexOf(")") + 2).split(" ");
      ticks += Number(fields[11]) + Number(fields[12]);
    } catch {
      // The process exited while it was being read.
    }
  }
  return ticks * clockTick;
}

async function clickDuring(page, durationMs, spacing = 200) {
  const box = await page.locator("#action").boundingBox();
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const until = Date.now() + durationMs - spacing;
  let issued = 0;
  while (Date.now() < until) {
    await new Promise((resolve) => setTimeout(resolve, spacing));
    await page.mouse.click(x, y);
    issued++;
  }
  return issued;
}

function frameTotals(callbacks) {
  const byFrame = new Map();
  for (const [key, value] of callbacks) {
    if (key === null) continue;
    byFrame.set(key, (byFrame.get(key) ?? 0) + value);
  }
  return [...byFrame.values()];
}

async function frameRun(browser, workload, kind) {
  const { count, size = [48, 48], dpr = 1, reduced = false, only, camera, particleCount, still, catalog, action } = workload;
  const { context, page, errors } = await openPage(browser, { dpr, reduced, kind });
  try {
    const cdp = engine === "chromium" ? await context.newCDPSession(page) : null;
    if (cdp) await cdp.send("Performance.enable");
    await page.evaluate((options) => d4.mount(options), { count, size, only, camera, particleCount, still, catalog });
    const first = count ? await page.evaluate(() => d4.ready()) : [];
    if (action) await page.evaluate(([a, v]) => d4.control(a, v), action);
    await page.waitForTimeout(1000);
    if (probed(kind)) await page.evaluate(() => loadometryD4Probe.clear());
    const before = await cdpMetrics(cdp);
    const dom = cdp ? await cdp.send("Memory.getDOMCounters") : null;
    const cpuBefore = await browserCpuMs();
    const measuring = page.evaluate((ms) => d4.measure(ms), 3000);
    const clicks = await clickDuring(page, 3000);
    const window = await measuring;
    const cpuAfter = await browserCpuMs();
    const after = await cdpMetrics(cdp);
    const probe = probed(kind) ? await page.evaluate(() => loadometryD4Probe.snapshot()) : null;
    const states = await page.evaluate(() => d4.control("noop"));
    const destroyed = await page.evaluate(() => d4.destroyAll());
    const frames = window.intervals.length;
    const record = {
      kind: "frame",
      candidate: candidateOf(kind),
      variant: kind,
      engine,
      workload,
      frames,
      elapsed: round(window.elapsed),
      clicks,
      firstSubmission: stats(first.map((entry) => entry.firstSubmission)),
      rafInterval: stats(window.intervals),
      intervalsOver20: window.intervals.filter((v) => v > 20).length,
      longTasks: window.longTasks && { count: window.longTasks.length, total: round(window.longTasks.reduce((a, [, d]) => a + d, 0)) },
      inputDelay: stats(window.interactions.map((r) => r.delay)),
      inputToNextFrame: stats(window.interactions.map((r) => r.next).filter((v) => v > 0)),
      eventTimingOver16: window.eventTimings && window.eventTimings.length,
      cdpPerFrameMs:
        before && after
          ? Object.fromEntries(
              ["TaskDuration", "ScriptDuration", "LayoutDuration", "RecalcStyleDuration"].map((name) => [
                name,
                round(((after[name] - before[name]) * 1000) / Math.max(1, frames)),
              ]),
            )
          : null,
      domNodes: dom?.nodes ?? null,
      browserCpuMsPerFrame: round((cpuAfter - cpuBefore) / Math.max(1, frames)),
      browserCpuCores: round((cpuAfter - cpuBefore) / window.elapsed),
      states: [...new Set(states.map((s) => s.status))],
      cleanupResidual: destroyed.reduce((n, d) => n + d.diagnostics.cleanup.length + d.diagnostics.droppedCleanupCount, 0),
      destroyedStates: [...new Set(destroyed.map((d) => d.state))],
      errors,
    };
    if (probe) {
      record.callbacksPerFrame = round(probe.series.callback ? probe.series.callback.count / Math.max(1, frames) : 0);
      record.stages = Object.fromEntries(
        Object.entries(probe.series).map(([name, s]) => [
          name,
          { count: s.count, perCallbackMean: round(s.sum / Math.max(1, s.count)), ...(name === "callback" ? { dist: stats(s.samples) } : {}) },
        ]),
      );
      record.perFrameCallbackSum = stats(frameTotals(probe.callbacks));
    }
    return record;
  } finally {
    await context.close();
  }
}

const matrices = {
  core: [
    { count: 0 },
    ...["block", "orbit", "helix", "crystal", "wave", "particle"].map((only) => ({ count: 1, only })),
    { count: 6 },
    { count: 8 },
    { count: 8, camera: "right" },
    { count: 32 },
  ],
  key: [{ count: 0 }, { count: 8 }, { count: 32 }],
  expand: [
    { count: 8, size: [24, 24] },
    { count: 8, size: [96, 96] },
    { count: 8, size: [160, 160] },
    { count: 32, size: [24, 24] },
    { count: 32, size: [160, 160] },
    { count: 8, size: [48, 48], dpr: 2 },
    { count: 8, size: [160, 160], dpr: 2 },
    { count: 32, size: [48, 48], dpr: 2 },
    { count: 8, size: [160, 48] },
    { count: 8, size: [48, 96] },
    { count: 1, only: "particle", particleCount: 64, size: [160, 160] },
    { count: 8, only: "particle", particleCount: 64, size: [160, 160] },
    { count: 32, camera: "right" },
  ],
  catalog: [
    { count: 8, catalog: true },
    { count: 32, catalog: true },
  ],
  "catalog-expand": [
    { count: 32, catalog: true, size: [24, 24] },
    { count: 32, catalog: true, size: [160, 160] },
    { count: 8, catalog: true, size: [160, 160], dpr: 2 },
    { count: 8, only: "particle", particleCount: 64, size: [160, 160] },
  ],
  "catalog-cpu": [
    { count: 0 },
    { count: 8, catalog: true },
    { count: 32, catalog: true },
    { count: 8, catalog: true, size: [160, 160], dpr: 2 },
    { count: 8 },
    { count: 32 },
  ],
  attr: [
    { count: 32 },
    { count: 32, catalog: true },
    { count: 8, only: "particle", particleCount: 64, size: [160, 160] },
  ],
  conditions: [
    { count: 32, action: ["pause"] },
    { count: 32, reduced: true },
    { count: 32, action: ["size", [0, 48]] },
    { count: 32, action: ["hide"] },
    { count: 32, only: "wave", still: true },
  ],
};

async function initRuns(browser, repeats) {
  for (let r = 0; r < repeats; r++) {
    for (const [label, options] of [
      ["single", { count: 1, only: ["block", "orbit", "helix", "crystal", "wave", "particle"][r % 6] }],
      ["mixed6", { count: 6 }],
      ["mixed32", { count: 32 }],
    ]) {
      const candidate = process.argv[5];
      for (const kind of candidate ? [candidate, `${candidate}-probe`] : ["plain", "probe"]) {
        const { context, page, errors } = await openPage(browser, { kind });
        try {
          const requests = server.wasmRequests();
          const cold = await initOnce(page, options, kind);
          const warm = [];
          for (let w = 0; w < 3; w++) {
            await page.waitForTimeout(100);
            warm.push(await initOnce(page, options, kind));
          }
          emit({
            kind: "init",
            wasmCache: process.env.D4_WASM_CACHE || "no-store",
            candidate: candidateOf(kind),
            variant: kind,
            engine,
            label,
            repeat: r,
            preset: options.only ?? "mixed",
            cold,
            warm,
            wasmRequests: server.wasmRequests() - requests,
            errors,
          });
        } finally {
          await context.close();
        }
      }
    }
  }
}

async function initOnce(page, options, kind) {
  if (probed(kind)) await page.evaluate(() => loadometryD4Probe.clear());
  await page.evaluate(() => performance.clearResourceTimings());
  await page.evaluate((o) => d4.mount(o), options);
  const first = await page.evaluate(() => d4.ready());
  const resources = await page.evaluate(() =>
    performance
      .getEntriesByType("resource")
      .filter((e) => e.name.endsWith("/wasm/runtime.wasm"))
      .map((e) => e.duration),
  );
  const events =
    probed(kind)
      ? await page.evaluate(() => loadometryD4Probe.snapshot().events.map(([n, s, e]) => [n, e - s]))
      : [];
  await page.evaluate(() => d4.destroyAll());
  return {
    firstSubmission: stats(first.map((e) => e.firstSubmission)),
    wasmFetch: stats(resources),
    compile: stats(events.filter(([n]) => n === "compile").map(([, d]) => d)),
    instantiate: stats(events.filter(([n]) => n === "instantiate").map(([, d]) => d)),
  };
}

let server;
if (phase === "footprint") {
  await footprint();
} else {
  server = await startServer({ wasmCache: process.env.D4_WASM_CACHE || "no-store" });
  const browser = await playwright[engine].launch();
  try {
    {
      const { context, page } = await openPage(browser);
      emit(await metadata(browser, page));
      await context.close();
    }
    if (phase === "init") await initRuns(browser, Number(variant) || 5);
    else if (phase === "frame") {
      const repeats = Number(repeatArg) || 1;
      for (let r = 0; r < repeats; r++)
        for (const workload of matrices[matrix.replace(/-probe$/, "")]) {
          const record = await frameRun(browser, workload, variant);
          emit({ ...record, repeat: r });
          process.stderr.write(`${engine} ${variant} ${JSON.stringify(workload)} p50=${record.rafInterval?.p50}\n`);
        }
    } else throw new Error(`Unknown phase ${phase}`);
  } finally {
    await browser.close();
    await server.close();
  }
}
