// Phase 5A-R1 React configuration and visibility regression.
// Installs the packed embedded prototype tarball into a scratch project
// outside the repository and drives react-r1/ in production (Vite build) and
// development (Vite dev, StrictMode) in Chromium, Firefox and WebKit. The
// legacy pattern runs as a negative control.
//   LOADOMETRY_5A_SCRATCH=/path/outside/repo node research/experiments/delivery-5a/consumers/run-react-r1.mjs
// Writes research/evidence/phase-5a-r1/raw/react-regression.json.
import { execFileSync, spawn } from "node:child_process";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import http from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { buildAll, out, root } from "../build.mjs";

const here = fileURLToPath(new URL("./", import.meta.url));
const scratch = join(process.env.LOADOMETRY_5A_SCRATCH ?? join(tmpdir(), "loadometry-5a"), "react-r1");
const require = createRequire(`${root}packages/web/package.json`);
const playwright = require("playwright");
const tools = { vite: "8.4.2", react: "19.3.1", "react-dom": "19.3.1" };
const engines = process.argv.slice(2).length ? process.argv.slice(2) : ["chromium", "firefox", "webkit"];
const evidence = `${root}research/evidence/phase-5a-r1/raw/`;

function serveStatic(base) {
  const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css" };
  const server = http.createServer(async (request, response) => {
    let path = normalize(decodeURIComponent(new URL(request.url, "http://x").pathname));
    if (path.endsWith("/")) path += "index.html";
    try {
      const body = await readFile(join(base, path));
      response.writeHead(200, { "Content-Type": types[extname(path)] ?? "application/octet-stream" }).end(body);
    } catch {
      response.writeHead(404).end();
    }
  });
  return new Promise((resolve) =>
    server.listen(0, "127.0.0.1", () =>
      resolve({ origin: `http://127.0.0.1:${server.address().port}`, close: () => server.close() }),
    ),
  );
}

async function devServer(cwd) {
  const port = 5100 + Math.floor(Math.random() * 800);
  const child = spawn("npx", ["vite", "react-r1", "--port", String(port), "--strictPort", "--host", "127.0.0.1"], {
    cwd,
    stdio: ["ignore", "pipe", "pipe"],
    detached: true,
  });
  let output = "";
  child.stdout.on("data", (chunk) => (output += chunk));
  child.stderr.on("data", (chunk) => (output += chunk));
  const close = () => {
    try {
      process.kill(-child.pid);
    } catch {}
  };
  const origin = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 200; i++) {
    try {
      await fetch(origin);
      return { origin, close };
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  close();
  throw new Error(`Vite dev server did not start: ${output}`);
}

// Each case returns { pass, ...observations }. Waits poll the page state
// without touching `busy`, so a replacement must submit on its own.
async function scenario(page, url, strict) {
  const snap = () => page.evaluate(() => window.fixture.snapshot());
  const set = (patch) => page.evaluate((p) => window.fixture.set(p), patch);
  const until = async (predicate, timeout = 5000) => {
    const start = Date.now();
    let last;
    while (Date.now() - start < timeout) {
      last = await snap();
      if (predicate(last)) return { ok: true, ms: Date.now() - start, last };
      await page.waitForTimeout(10);
    }
    return { ok: false, ms: timeout, last };
  };
  const shown = (preset) => (s) =>
    s.status === "submitted" && s.config?.preset === preset && s.mountKind === preset && s.children === 1;
  const cases = {};

  await page.goto(url);
  await page.waitForFunction(() => window.fixture !== undefined);

  // 1. Initial mount with busy=true.
  let wait = await until(shown("orbit"));
  const initial = wait.last;
  cases["1 initial busy"] = {
    pass: wait.ok && (!strict || (initial.handles === 2 && initial.sameContainerAsPrevious === true)),
    ms: wait.ms,
    handles: initial.handles,
    log: initial.log,
  };

  // 2. Preset change while busy stays true.
  const before = await snap();
  await set({ config: { preset: "wave" } });
  const immediate = await snap();
  wait = await until(shown("wave"));
  cases["2 preset change while busy"] = {
    pass: wait.ok && wait.last.handleId === before.handleId,
    ms: wait.ms,
    statusRightAfterChange: immediate.status,
    childrenRightAfterChange: immediate.children,
    sameHandle: wait.last.handleId === before.handleId,
    final: { status: wait.last.status, preset: wait.last.config?.preset, mount: wait.last.mountKind },
  };

  // 3. Same-preset geometry and playback change while busy.
  await set({ config: { preset: "wave", playback: { speed: 2 }, object: { amplitude: 1.2 } } });
  wait = await until(
    (s) => shown("wave")(s) && s.config.playback.speed === 2 && s.config.object.amplitude === 1.2,
  );
  cases["3 same-preset change while busy"] = {
    pass: wait.ok && wait.last.handleId === before.handleId,
    ms: wait.ms,
    final: { status: wait.last.status, speed: wait.last.config?.playback.speed, amplitude: wait.last.config?.object.amplitude },
  };

  // 4. Configuration change while hidden, then show.
  await set({ busy: false });
  const hiddenNow = await snap();
  await set({ config: { preset: "helix" } });
  await page.waitForTimeout(200);
  const hiddenLater = await snap();
  await set({ busy: true });
  wait = await until(shown("helix"));
  cases["4 change while hidden"] = {
    pass:
      hiddenNow.status === "hidden" &&
      hiddenNow.children === 0 &&
      hiddenLater.status === "hidden" &&
      hiddenLater.children === 0 &&
      hiddenLater.config?.preset === "helix" &&
      wait.ok,
    hiddenRightAfterHide: { status: hiddenNow.status, children: hiddenNow.children },
    whileHiddenAfterConfigure: { status: hiddenLater.status, children: hiddenLater.children, preset: hiddenLater.config?.preset },
    showMs: wait.ms,
  };

  // 5. Busy transitions: each hide withdraws before the call returns.
  const withdrawals = [];
  for (let i = 0; i < 5; i++) {
    await set({ busy: false });
    const s = await snap();
    withdrawals.push(s.status === "hidden" && s.children === 0);
    await set({ busy: true });
  }
  wait = await until(shown("helix"));
  cases["5 busy transitions"] = { pass: withdrawals.every(Boolean) && wait.ok, withdrawals, finalMs: wait.ms };

  // 8. Invalid configuration keeps the previous valid state.
  const valid = await snap();
  await set({ config: { preset: "helix", object: { count: 0 } } });
  await set({ config: { preset: "block", camera: {} } });
  await page.waitForTimeout(100);
  const afterInvalid = await snap();
  await set({ config: { preset: "crystal" } });
  wait = await until(shown("crystal"));
  cases["8 invalid configuration"] = {
    pass:
      afterInvalid.reported.slice(-2).join(",") === "LoaderError:invalid-config,LoaderError:unsupported-config" &&
      JSON.stringify(afterInvalid.config) === JSON.stringify(valid.config) &&
      afterInvalid.status === "submitted" &&
      afterInvalid.mountKind === "helix" &&
      wait.ok,
    reported: afterInvalid.reported,
    retained: afterInvalid.config?.preset,
    status: afterInvalid.status,
    recoveredMs: wait.ms,
  };

  // 6. Unmount before and during initialization. (a) Unmount in the same
  // task as the mount, while the activation still awaits its first size
  // observation. (b) Poll in the page and unmount in the first task that sees
  // `pending` (initialization started, no commit yet); up to five attempts.
  await set({ mounted: false });
  const early = await page.evaluate(() => {
    window.fixture.set({ mounted: true });
    const atMount = window.fixture.snapshot();
    window.fixture.set({ mounted: false });
    return { statusAtUnmount: atMount.status, afterUnmount: window.fixture.snapshot().status };
  });
  const attempts = [];
  for (let attempt = 0; attempt < 5; attempt++) {
    const result = await page.evaluate(async () => {
      window.fixture.set({ mounted: true });
      const seen = [];
      for (let i = 0; i < 2000; i++) {
        const status = window.fixture.snapshot().status;
        if (seen[seen.length - 1] !== status) seen.push(status);
        if (status === "pending") {
          window.fixture.set({ mounted: false });
          return { seen, statusAtUnmount: status, afterUnmount: window.fixture.snapshot().status };
        }
        if (status === "submitted" || status === "failed") break;
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
      window.fixture.set({ mounted: false });
      return { seen, statusAtUnmount: null, afterUnmount: window.fixture.snapshot().status };
    });
    attempts.push(result);
    if (result.statusAtUnmount === "pending") break;
  }
  await page.waitForTimeout(500);
  const settled = await snap();
  const caught = attempts.find((a) => a.statusAtUnmount === "pending");
  cases["6 unmount during initialization"] = {
    pass:
      early.afterUnmount === "destroyed" &&
      Boolean(caught) &&
      caught.afterUnmount === "destroyed" &&
      settled.children === 0 &&
      settled.cleanup === 0 &&
      settled.errors.length === 0,
    beforeInitialization: early,
    duringInitialization: caught ?? null,
    attempts: attempts.length,
    childrenAfter: settled.children,
    cleanupDiagnostics: settled.cleanup,
  };

  // 7. Remount: StrictMode setup, cleanup, setup on one container, then submit.
  const count = settled.handles;
  await set({ mounted: true, config: { preset: "particle" } });
  wait = await until(shown("particle"));
  cases["7 remount and container reuse"] = {
    pass:
      wait.ok &&
      wait.last.handles === count + (strict ? 2 : 1) &&
      (!strict || wait.last.sameContainerAsPrevious === true),
    newHandles: wait.last.handles - count,
    sameContainerAsPrevious: wait.last.sameContainerAsPrevious,
    ms: wait.ms,
  };

  const final = await snap();
  return { cases, pageErrors: final.errors, log: final.log };
}

async function legacyControl(page, url) {
  const snap = () => page.evaluate(() => window.fixture.snapshot());
  await page.goto(url);
  await page.waitForFunction(() => window.fixture !== undefined);
  await page.waitForFunction(() => window.fixture.snapshot().status === "submitted", null, { timeout: 5000 });
  const initial = await snap();
  await page.evaluate(() => window.fixture.set({ config: { preset: "wave" } }));
  await page.waitForTimeout(1000);
  const afterPreset = await snap();
  await page.evaluate(() => window.fixture.set({ config: { preset: "wave", object: { amplitude: 1.2 } } }));
  await page.waitForTimeout(300);
  const afterGeometry = await snap();
  return {
    presetChangeWhileBusy: { status: afterPreset.status, preset: afterPreset.config?.preset, children: afterPreset.children },
    handlesCreatedByPresetChange: afterPreset.handles - initial.handles,
    geometryApplied: afterGeometry.config?.object.amplitude === 1.2,
    defectReproduced: afterPreset.status === "hidden" && afterPreset.children === 0 && afterGeometry.config?.object.amplitude !== 1.2,
    log: afterGeometry.log,
  };
}

await buildAll();
await rm(scratch, { recursive: true, force: true });
await mkdir(scratch, { recursive: true });
await cp(join(here, "react-r1"), join(scratch, "react-r1"), { recursive: true });
await writeFile(join(scratch, "package.json"), '{ "type": "module", "private": true }\n');
execFileSync(
  "npm",
  ["install", "--no-audit", "--no-fund", `${out}loadometry-embedded.tgz`, ...Object.entries(tools).map(([n, v]) => `${n}@${v}`)],
  { cwd: scratch, stdio: "pipe" },
);
execFileSync("npx", ["vite", "build", "react-r1", "--outDir", "../out/react-r1", "--emptyOutDir", "--logLevel", "warn"], {
  cwd: scratch,
  stdio: "pipe",
});

const report = { tools, package: "embedded prototype tarball", engines: {}, legacyControl: {} };
const built = await serveStatic(join(scratch, "out/react-r1"));
const dev = await devServer(scratch);
try {
  for (const name of engines) {
    const browser = await playwright[name].launch();
    report.engines[name] = { version: browser.version() };
    try {
      for (const [label, origin, strict] of [
        ["vite build (production)", built.origin, false],
        ["vite dev (StrictMode)", dev.origin, true],
      ]) {
        const context = await browser.newContext();
        const page = await context.newPage();
        const pageErrors = [];
        page.on("pageerror", (error) => pageErrors.push(String(error)));
        try {
          const result = await scenario(page, `${origin}/?pattern=corrected`, strict);
          report.engines[name][label] = { ...result, playwrightPageErrors: pageErrors };
        } catch (error) {
          report.engines[name][label] = { failure: String(error).slice(0, 500), playwrightPageErrors: pageErrors };
        } finally {
          await context.close();
        }
      }
      const context = await browser.newContext();
      try {
        report.legacyControl[name] = await legacyControl(await context.newPage(), `${dev.origin}/?pattern=legacy`);
      } catch (error) {
        report.legacyControl[name] = { failure: String(error).slice(0, 500) };
      } finally {
        await context.close();
      }
    } finally {
      await browser.close();
    }
  }
} finally {
  built.close();
  dev.close();
}

await mkdir(evidence, { recursive: true });
await writeFile(`${evidence}react-regression.json`, `${JSON.stringify(report, null, 2)}\n`);
for (const [name, result] of Object.entries(report.engines)) {
  for (const [label, run] of Object.entries(result)) {
    if (label === "version") continue;
    if (run.failure) {
      console.log(`${name} ${label}: FAILURE ${run.failure}`);
      continue;
    }
    const cases = Object.entries(run.cases).map(([key, value]) => `${key.split(" ")[0]}:${value.pass ? "pass" : "FAIL"}`);
    console.log(`${name} ${result.version} ${label}: ${cases.join(" ")} errors=${run.pageErrors.length + run.playwrightPageErrors.length}`);
  }
  console.log(`${name} legacy control: defectReproduced=${report.legacyControl[name]?.defectReproduced}`);
}
