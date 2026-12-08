import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import { dirname, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { gzipSync } from "node:zlib";
import { chromium, firefox, webkit } from "playwright";
import { startServer } from "../server.mjs";
import { sha256, startPerformanceServer, wasmPath } from "./server.mjs";
import { observeVisuals } from "./visual.mjs";

const engines = { chromium, webkit, firefox };
const overrides = {
  chromium: process.env.CHROMIUM_PATH,
  webkit: process.env.WEBKIT_PATH,
};
const [mode, name, output] = process.argv.slice(2);
const workload = [
  ["text", 0],
  ["moving", 1],
  ["moving", 8],
  ["moving", 32],
];
const delay = 80;
const windowMs = 860;
const warmupMs = 400;
const scope = {
  pilot: { primary: 1, cost: 1, quiet: 1, visual: 1 },
  main: { primary: 6, cost: 4, quiet: 4, visual: 3 },
};
const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();

function ordered(list, iteration) {
  const offset = Math.floor(iteration / 2) % list.length;
  const rotation = [...list.slice(offset), ...list.slice(0, offset)];
  return iteration % 2 === 0 ? rotation : rotation.reverse();
}

async function launch(action) {
  const browser = await engines[name].launch({
    executablePath: overrides[name],
    timeout: 30_000,
  });
  try {
    return await action(browser);
  } finally {
    await browser.close();
  }
}

async function pageFor(browser) {
  const context = await browser.newContext({
    viewport: { width: 1200, height: 900 },
    deviceScaleFactor: 1,
    reducedMotion: "no-preference",
  });
  const page = await context.newPage();
  page.setDefaultTimeout(5500);
  return page;
}

function assertStartup(startup, count) {
  assert.deepEqual(startup.faults, []);
  assert.equal(startup.mounts, count);
  if (count) {
    assert.equal(startup.marks.validPose.length, count);
    assert.equal(startup.marks.svgSubmission.length, count);
    assert.equal(startup.marks.delayGate.length, count);
    assert.equal(startup.marks.deadline.length, count);
    for (let index = 0; index < count; index++) {
      assert.ok(
        startup.marks.delayGate[index] >= Math.min(...startup.marks.deadline),
      );
      assert.ok(
        startup.marks.svgSubmission[index] >= startup.marks.validPose[index],
      );
    }
    assert.equal(startup.artifact.bytes, 11803);
  }
}

async function waitStartup(page, count) {
  await page.waitForFunction(
    (count) => {
      const api = globalThis.loadometryPerformance;
      if (document.documentElement.dataset.failure)
        throw new Error(document.documentElement.dataset.failure);
      return (
        api?.status() === "ready" && api.counters().mountedShells === count
      );
    },
    count,
    { polling: 32 },
  );
  const startup = await page.evaluate(() => loadometryPerformance.startup());
  assertStartup(startup, count);
  return startup;
}

function fixture(server, profile, kind, count) {
  const suffix = kind ? `?auto=${kind}&n=${count}&delay=${delay}` : "";
  return `${server.origin}/performance/${profile}${suffix}`;
}

async function activity(page) {
  await page.locator("#entry").focus();
  const coordinates = await page.locator("#finish").evaluate((button) => {
    const box = button.getBoundingClientRect();
    return [box.x + box.width / 2, box.y + box.height / 2];
  });
  let cdp;
  if (name === "chromium") {
    cdp = await page.context().newCDPSession(page);
    await cdp.send("Performance.enable");
  }
  const readMetrics = async () => {
    const metrics = (await cdp.send("Performance.getMetrics")).metrics;
    return Object.fromEntries(
      metrics
        .filter(({ name }) =>
          [
            "TaskDuration",
            "ScriptDuration",
            "LayoutDuration",
            "RecalcStyleDuration",
            "LayoutCount",
            "RecalcStyleCount",
            "Timestamp",
          ].includes(name),
        )
        .map(({ name, value }) => [name, value]),
    );
  };
  await sleep(warmupMs);
  const before = cdp ? await readMetrics() : null;
  const started = performance.now();
  await page.evaluate(() => loadometryPerformance.beginWindow());
  for (const letter of ["a", "b", "c"]) {
    await page.keyboard.press(letter);
    await sleep(55);
    await page.mouse.click(...coordinates);
    await page.locator("#entry").focus();
    await sleep(55);
  }
  await sleep(Math.max(0, windowMs - (performance.now() - started)));
  const result = await page.evaluate(() => loadometryPerformance.endWindow());
  const after = cdp ? await readMetrics() : null;
  if (cdp) await cdp.detach();
  assert.equal(result.inputs.length, 6);
  result.inputs.forEach((event, index) => {
    assert.equal(event.trusted, true);
    assert.ok(event.commit >= event.handler && event.handler >= event.dispatch);
    assert.equal(event.kind, index % 2 === 0 ? "typing" : "button");
  });
  assert.equal(result.inputs.at(-1).value, "Completed 3: abc");
  assert.ok(result.frames.length >= 3, "Foreground rAF sample did not run");
  return {
    ...result,
    cdp: cdp
      ? {
          before,
          after,
          delta: Object.fromEntries(
            Object.keys(before).map((key) => [key, after[key] - before[key]]),
          ),
        }
      : null,
  };
}

async function primary(server, kind, count) {
  return launch(async (browser) => {
    const page = await pageFor(browser);
    await page.goto(fixture(server, "minimal", kind, count), {
      waitUntil: "domcontentloaded",
    });
    const cold = await waitStartup(page, count);
    assert.equal(cold.reuse, false);
    await sleep(warmupMs);
    await page.evaluate(
      ({ kind, count, delay }) =>
        loadometryPerformance.start(kind, count, delay),
      { kind, count, delay },
    );
    const warm = await waitStartup(page, count);
    assert.equal(warm.reuse, count > 0);
    assert.equal(warm.compilation, null);
    const steady = await activity(page);
    await page.evaluate(() => loadometryPerformance.destroy());
    assert.equal(
      await page.evaluate(() => loadometryPerformance.counters().mountedShells),
      0,
    );
    return { version: browser.version(), kind, count, cold, warm, steady };
  });
}

async function diagnostics(browser, server, profile, count) {
  const page = await pageFor(browser);
  try {
    await page.goto(fixture(server, profile, "moving", count), {
      waitUntil: "domcontentloaded",
    });
    const startup = await waitStartup(page, count);
    const steady = await activity(page);
    if (profile === "cost") {
      assert.ok(steady.callbacks.length >= 3);
      for (const key of [
        "clock",
        "wasmCall",
        "bindingPoseCopy",
        "evaluatorInclusive",
        "hostPoseCopy",
        "geometry",
        "svgStage",
        "svgSubmission",
        "frameArm",
      ]) {
        assert.ok(steady.samples[key].length >= 3, key);
      }
    } else {
      assert.equal(steady.callbacks.length, 0);
    }
    return { count, profile, startup, steady };
  } finally {
    await page.context().close();
  }
}

async function quiet(browser, server, kind, count) {
  const page = await pageFor(browser);
  try {
    if (kind === "reduce") await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(fixture(server, "minimal", kind, count), {
      waitUntil: "domcontentloaded",
    });
    const startup = await waitStartup(page, kind === "inactive" ? 0 : count);
    const steady = await activity(page);
    return { kind, count, startup, steady };
  } finally {
    await page.context().close();
  }
}

async function ownership(browser, server) {
  const page = await pageFor(browser);
  const snapshot = (state) =>
    page.evaluate(
      (state) => ({
        state,
        ...loadometryPerformance.counters(),
      }),
      state,
    );
  const run = (kind, count, delay = 80) =>
    page.evaluate(
      ({ kind, count, delay }) =>
        loadometryPerformance.start(kind, count, delay),
      { kind, count, delay },
    );
  const zero = () =>
    page.waitForFunction(
      () => loadometryPerformance.counters().mountedShells === 0,
      null,
      { polling: 35 },
    );
  const parked = async (state) => {
    const initial = await snapshot(state);
    await sleep(235);
    const final = await snapshot(state);
    assert.equal(final.owned.frame ?? 0, 0, state);
    assert.equal(final.registrations.frame, initial.registrations.frame, state);
    return { initial, final };
  };
  try {
    await page.goto(fixture(server, "ownership"), {
      waitUntil: "domcontentloaded",
    });
    await page.waitForFunction(() => Boolean(globalThis.loadometryPerformance));
    const environment = await page.evaluate(() =>
      loadometryPerformance.environment(),
    );
    const baseline = await snapshot("baseline");
    await run("moving", 32, 280);
    await page.waitForFunction(
      () => loadometryPerformance.counters().owned.timer > 0,
      null,
      { polling: 15 },
    );
    const delayed = await snapshot("delayed");
    await waitStartup(page, 32);
    const active = await snapshot("active");
    assert.equal(active.closedShells, 32);
    assert.equal(active.owned.resizeObservers, 32);
    assert.ok(active.owned.frame > 0 && active.owned.frame <= 32);
    const other = await page.context().newPage();
    await other.goto("about:blank");
    await other.bringToFront();
    await sleep(160);
    const covered = await snapshot("other-tab-front");
    await page.bringToFront();
    await other.close();
    await page.evaluate(() => loadometryPerformance.pause(true));
    await sleep(100);
    const paused = await parked("paused");
    assert.equal(paused.final.mountedShells, 32);
    await page.evaluate(() => {
      loadometryPerformance.hide(true);
      loadometryPerformance.pause(false);
    });
    await zero();
    await sleep(100);
    const hidden = await parked("CSS-hidden");
    assert.equal(hidden.final.mountedShells, 0);
    await page.evaluate(() => loadometryPerformance.hide(false));
    await page.waitForFunction(
      () => loadometryPerformance.counters().mountedShells === 32,
    );
    const restored = await snapshot("restored");
    await page.evaluate(() => loadometryPerformance.destroy());
    const destroyed = await parked("destroyed");
    assert.ok(
      Object.values(destroyed.final.owned).every((value) => value === 0),
    );
    await page.emulateMedia({ reducedMotion: "reduce" });
    await run("reduce", 32);
    await waitStartup(page, 32);
    await sleep(100);
    const reduce = await parked("reduced-motion");
    assert.equal(reduce.final.reducedMotion, true);
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await run("static", 32);
    await waitStartup(page, 32);
    await sleep(100);
    const fixed = await parked("zero-gap");
    await run("inactive", 32);
    await zero();
    const inactive = await parked("inactive");
    await page.evaluate(() => loadometryPerformance.destroy());
    const final = await snapshot("final");
    assert.ok(Object.values(final.owned).every((value) => value === 0));
    return {
      environment,
      baseline,
      delayed,
      active,
      covered,
      paused,
      hidden,
      restored,
      destroyed,
      reduce,
      fixed,
      inactive,
      final,
    };
  } finally {
    await page.context().close();
  }
}

async function transfers(browser, encoding, baselineServer) {
  const server =
    encoding === "identity"
      ? baselineServer
      : await startPerformanceServer(0, encoding);
  const page = await pageFor(browser);
  try {
    const startIndex = server.requests.length;
    await page.goto(`${server.origin}/svg`);
    await page.waitForFunction(
      () => document.querySelectorAll("[data-loadometry-svg]").length === 6,
    );
    const entries = await page.evaluate(() => {
      return performance
        .getEntries()
        .filter((entry) => ["resource", "navigation"].includes(entry.entryType))
        .map((entry) => ({
          path: new URL(entry.name).pathname,
          initiator:
            entry.entryType === "navigation" ? "document" : entry.initiatorType,
          protocol: entry.nextHopProtocol,
          transfer: entry.transferSize,
          encoded: entry.encodedBodySize,
          decoded: entry.decodedBodySize,
        }));
    });
    const requests = server.requests.slice(startIndex);
    assert.ok(requests.some(({ path }) => path === wasmPath));
    assert.equal(requests.length, 5);
    return { encoding, entries, requests };
  } finally {
    await page.context().close();
    if (encoding !== "identity") await server.close();
  }
}

const packageLocks = [
  "Cargo.lock",
  "packages/web/experiments/wasm/Cargo.lock",
  "packages/web/package-lock.json",
  "rust-toolchain.toml",
];

async function system() {
  const linux = process.platform === "linux";
  const read = (path) => readFile(path, "utf8").catch(() => null);
  return {
    platform: process.platform,
    release: os.release(),
    arch: os.arch(),
    cpu: os.cpus()[0]?.model,
    availableParallelism: os.availableParallelism(),
    totalMemoryBytes: os.totalmem(),
    node: process.version,
    nodeCompression: {
      zlib: process.versions.zlib,
      brotli: process.versions.brotli,
    },
    distribution: linux ? await read("/etc/os-release") : null,
    loadStart: os.loadavg(),
    cpuCountersStart: linux ? (await read("/proc/stat"))?.split("\n")[0] : null,
    cpuMax: linux ? await read("/sys/fs/cgroup/cpu.max") : null,
  };
}

async function campaign(server, path) {
  const counts = scope[mode];
  const evidence = {
    schema: 1,
    mode,
    engine: name,
    startedAt: new Date().toISOString(),
    counts,
    delay,
    warmupMs,
    windowMs,
    source: {
      head: git("rev-parse", "HEAD"),
      tree: git("rev-parse", "HEAD^{tree}"),
    },
    artifacts: server.graph,
    locks: Object.fromEntries(
      await Promise.all(
        packageLocks.map(async (path) => [path, sha256(await readFile(path))]),
      ),
    ),
    system: await system(),
    primary: [],
    diagnostics: [],
    quiet: [],
    visual: [],
    transfers: [],
  };
  const save = () => writeFile(path, gzipSync(JSON.stringify(evidence)));
  try {
    for (let block = 0; block < counts.primary; block++) {
      for (const [kind, count] of ordered(workload, block)) {
        evidence.primary.push({
          block,
          ...(await primary(server, kind, count)),
        });
        console.log(name, "primary", block, kind, count);
      }
      await save();
    }
    for (let block = 0; block < counts.cost; block++) {
      await launch(async (browser) => {
        for (const count of ordered([1, 8, 32], block)) {
          for (const profile of block % 2 === 0
            ? ["minimal", "cost"]
            : ["cost", "minimal"]) {
            evidence.diagnostics.push({
              block,
              ...(await diagnostics(browser, server, profile, count)),
            });
          }
        }
      });
      console.log(name, "diagnostics", block);
      await save();
    }
    for (let block = 0; block < counts.quiet; block++) {
      await launch(async (browser) => {
        for (const [kind, count] of ordered(
          [workload[0], ["reduce", 32], ["static", 32], ["inactive", 32]],
          block,
        )) {
          evidence.quiet.push({
            block,
            ...(await quiet(browser, server, kind, count)),
          });
        }
      });
      console.log(name, "quiet", block);
      await save();
    }
    evidence.ownership = await launch((browser) => ownership(browser, server));
    for (let block = 0; block < counts.visual; block++) {
      for (const count of ordered([1, 32], block)) {
        const row = await launch(async (browser) => {
          const page = await pageFor(browser);
          await page.goto(fixture(server, "minimal"), {
            waitUntil: "domcontentloaded",
          });
          await page.waitForFunction(() =>
            Boolean(globalThis.loadometryPerformance),
          );
          const capture =
            block === 0 && mode === "main"
              ? resolve(dirname(path), `captures-${name}-${count}`)
              : undefined;
          if (capture) await mkdir(capture, { recursive: true });
          return observeVisuals(page, count, delay, capture);
        });
        evidence.visual.push({ block, count, ...row });
      }
      console.log(name, "visual", block);
      await save();
    }
    for (const coding of ["identity", "gzip", "br"]) {
      evidence.transfers.push(
        await launch((browser) => transfers(browser, coding, server)),
      );
    }
    evidence.completedAt = new Date().toISOString();
    evidence.loadEnd = os.loadavg();
  } catch (error) {
    evidence.failure = String(error);
    throw error;
  } finally {
    await save();
  }
}

assert.ok(
  mode === "serve" || (scope[mode] && engines[name] && output),
  "Usage: run.mjs pilot|main chromium|webkit|firefox OUTPUT.json.gz, or run.mjs serve [PORT]",
);
const server = await startPerformanceServer(
  mode === "serve" ? Number(name ?? 3000) : 0,
);
try {
  const reference = await startServer();
  try {
    // Confirm the measured demo document is byte-identical to the R3 fixture.
    const body = async (origin) =>
      Buffer.from(await (await fetch(`${origin}/svg`)).arrayBuffer());
    assert.deepEqual(await body(server.origin), await body(reference.origin));
  } finally {
    await reference.close();
  }
  if (mode === "serve") {
    console.log(
      `${server.origin}/performance/minimal?manual&auto=moving&n=1&delay=80`,
    );
    await new Promise((done) => {
      process.once("SIGINT", done);
      process.once("SIGTERM", done);
    });
  } else {
    await mkdir(dirname(resolve(output)), { recursive: true });
    await campaign(server, resolve(output));
  }
} finally {
  await server.close();
}
