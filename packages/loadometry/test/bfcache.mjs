// Item 7: actual BFCache restoration (P-4, BF-1) with the acceptance build.
// Playwright's own Firefox and WebKit automation disables back/forward
// caching, so each engine uses the driver under which restoration was
// actually observed:
//   chromium  Playwright, full Chromium build (channel "chromium") without
//             Playwright's --disable-back-forward-cache default argument
//   firefox   Playwright's Firefox build copied without Playwright's
//             automation config, driven by Marionette
//   webkit    Playwright's WPE MiniBrowser, driven by WPEWebDriver
// Usage: node packages/loadometry/test/bfcache.mjs [--engines ...] [--out <json>]
//   [--size-only]  runs only the Phase 5B-R1 restore size cycle
import { execFileSync, spawn } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import net from "node:net";
import { homedir } from "node:os";
import { dirname } from "node:path";
import { extracted, out, requireWeb } from "./package.mjs";
import { startServer } from "./server.mjs";

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const index = args.indexOf(name);
  return index < 0 ? fallback : args[index + 1];
};
const engines = option("--engines", "chromium,firefox,webkit").split(",");
const outFile = option("--out", undefined);
const sizeOnly = args.includes("--size-only");
// Playwright's browser directory: the configured path or its Linux default.
const browsers =
  process.env.PLAYWRIGHT_BROWSERS_PATH || `${homedir()}/.cache/ms-playwright`;
const work = `${out}bfcache/`;
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

class Unsupported extends Error {}

async function chromiumDriver() {
  const { chromium } = requireWeb("playwright");
  const browser = await chromium.launch({
    channel: "chromium",
    ignoreDefaultArgs: ["--disable-back-forward-cache"],
    args: ["--disable-background-networking", "--disable-component-update"],
  });
  const page = await browser.newPage();
  return {
    driver: "Playwright, full Chromium build (new headless)",
    version: browser.version(),
    goto: (url) => page.goto(url),
    evaluate: (source) => page.evaluate(source),
    back: () => page.goBack({ waitUntil: "commit" }),
    reducedMotion: (on) =>
      page.emulateMedia({ reducedMotion: on ? "reduce" : "no-preference" }),
    close: () => browser.close(),
  };
}

async function firefoxDriver() {
  const source = readdirSync(browsers)
    .filter((name) => name.startsWith("firefox-"))
    .map((name) => `${browsers}/${name}/firefox`)[0];
  const copy = `${work}firefox/`;
  if (!existsSync(`${copy}firefox`)) {
    await mkdir(work, { recursive: true });
    execFileSync("cp", ["-a", source, copy]);
    // Without this file Firefox does not load Playwright's automation config.
    await rm(`${copy}browser/defaults/preferences/00-playwright-prefs.js`);
  }
  const profile = await mkdtemp(`${work}profile-`);
  const port = 2900 + Math.floor(Math.random() * 500);
  await writeFile(
    `${profile}/user.js`,
    `user_pref("marionette.port", ${port});\nuser_pref("ui.prefersReducedMotion", 0);\n`,
  );
  // Marionette with system access can change a preference in the chrome
  // context, which is how reduced motion is changed while a page is frozen.
  const child = spawn(
    `${copy}firefox`,
    [
      "-headless",
      "-no-remote",
      "-profile",
      profile,
      "-marionette",
      "-remote-allow-system-access",
    ],
    { stdio: "ignore" },
  );
  let socket;
  for (let index = 0; index < 150 && !socket; index++) {
    socket = await new Promise((resolve) => {
      const connection = net.connect(port, "127.0.0.1", () =>
        resolve(connection),
      );
      connection.on("error", () => resolve(undefined));
    });
    if (!socket) await delay(200);
  }
  if (!socket) throw new Error("Marionette did not start");
  let buffer = Buffer.alloc(0);
  const queue = [];
  let wake;
  socket.on("data", (data) => {
    buffer = Buffer.concat([buffer, data]);
    for (;;) {
      const colon = buffer.indexOf(":");
      if (colon < 0) break;
      const length = Number(buffer.subarray(0, colon).toString());
      if (buffer.length < colon + 1 + length) break;
      queue.push(
        JSON.parse(buffer.subarray(colon + 1, colon + 1 + length).toString()),
      );
      buffer = buffer.subarray(colon + 1 + length);
      wake?.();
    }
  });
  const receive = async () => {
    while (queue.length === 0) await new Promise((resolve) => (wake = resolve));
    return queue.shift();
  };
  await receive();
  let next = 0;
  const command = async (name, parameters) => {
    const message = JSON.stringify([0, ++next, name, parameters]);
    socket.write(`${Buffer.byteLength(message)}:${message}`);
    const [, , error, result] = await receive();
    if (error) throw new Error(`${error.error}: ${error.message}`);
    return result;
  };
  const session = await command("WebDriver:NewSession", { capabilities: {} });
  await command("WebDriver:SetTimeouts", { script: 60_000, pageLoad: 60_000 });
  return {
    driver:
      "Marionette, Playwright Firefox build without its automation config",
    version: session.capabilities.browserVersion,
    goto: (url) => command("WebDriver:Navigate", { url }),
    evaluate: async (source) => {
      const result = await command("WebDriver:ExecuteAsyncScript", {
        script: `const done = arguments[0]; Promise.resolve().then(() => ${source}).then((value) => done({ value }), (error) => done({ error: String(error) }));`,
        args: [],
      });
      if (result.value.error) throw new Error(result.value.error);
      return result.value.value;
    },
    back: () => command("WebDriver:Back", {}),
    reducedMotion: async (on) => {
      await command("Marionette:SetContext", { value: "chrome" });
      try {
        await command("WebDriver:ExecuteScript", {
          script: `Services.prefs.setIntPref("ui.prefersReducedMotion", ${on ? 1 : 0});`,
          args: [],
        });
      } finally {
        await command("Marionette:SetContext", { value: "content" });
      }
    },
    close: async () => {
      await command("WebDriver:DeleteSession", {}).catch(() => {});
      socket.end();
      child.kill();
      await delay(200);
      await rm(profile, { recursive: true, force: true });
    },
  };
}

async function webkitDriver() {
  const dir = readdirSync(browsers)
    .filter((name) => name.startsWith("webkit-"))
    .map((name) => `${browsers}/${name}/minibrowser-wpe`)[0];
  const port = 4444 + Math.floor(Math.random() * 1000);
  const child = spawn(`${dir}/WPEWebDriver`, [`--port=${port}`], {
    stdio: "ignore",
  });
  const base = `http://127.0.0.1:${port}`;
  const call = async (method, path, body) => {
    const response = await fetch(base + path, {
      method,
      headers: { "content-type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = await response.json();
    if (json.value?.error)
      throw new Error(`${json.value.error}: ${json.value.message}`);
    return json.value;
  };
  for (let index = 0; index < 100; index++) {
    try {
      await fetch(`${base}/status`);
      break;
    } catch {
      await delay(100);
    }
  }
  const session = await call("POST", "/session", {
    capabilities: {
      alwaysMatch: {
        "wpe:browserOptions": {
          binary: `${dir}/MiniBrowser`,
          args: ["--automation", "--headless"],
        },
      },
    },
  });
  const id = session.sessionId;
  await call("POST", `/session/${id}/timeouts`, {
    script: 60_000,
    pageLoad: 60_000,
  });
  const version = await call("POST", `/session/${id}/execute/sync`, {
    script: "return navigator.userAgent",
    args: [],
  });
  return {
    driver: "WPEWebDriver with Playwright's WPE MiniBrowser",
    version: `${session.capabilities.browserName} ${session.capabilities.browserVersion} (${version})`,
    goto: (url) => call("POST", `/session/${id}/url`, { url }),
    evaluate: async (source) => {
      const result = await call("POST", `/session/${id}/execute/async`, {
        script: `const done = arguments[0]; Promise.resolve().then(() => ${source}).then((value) => done({ value }), (error) => done({ error: String(error) }));`,
        args: [],
      });
      if (result.error) throw new Error(result.error);
      return result.value;
    },
    back: () => call("POST", `/session/${id}/back`, {}),
    reducedMotion: () => {
      throw new Unsupported("WPEWebDriver offers no preference emulation");
    },
    close: async () => {
      await call("DELETE", `/session/${id}`).catch(() => {});
      child.kill();
    },
  };
}

const drivers = {
  chromium: chromiumDriver,
  firefox: firefoxDriver,
  webkit: webkitDriver,
};

/** Evaluates an in-page async function with a JSON argument; returns parsed JSON. */
async function run(driver, fn, argument = null) {
  const value = await driver.evaluate(
    `(${fn.toString()})(${JSON.stringify(argument)}).then((value) => JSON.stringify(value))`,
  );
  return JSON.parse(value);
}

async function waitFor(driver, fn, timeout = 15_000) {
  const end = Date.now() + timeout;
  for (;;) {
    try {
      const value = await run(driver, fn);
      if (value) return value;
    } catch {
      // The context may be between documents.
    }
    if (Date.now() > end) throw new Error(`timed out waiting for ${fn.name}`);
    await delay(100);
  }
}

// In-page functions. They run in the page and must not close over Node values.
async function ready() {
  return window.__ready === true;
}
async function pageState() {
  return {
    url: location.href,
    marker: window.__marker ?? null,
    lifecycle: (window.__lifecycle ?? []).map(({ type, persisted, at }) => ({
      type,
      persisted,
      at,
    })),
    navigation: performance.getEntriesByType("navigation")[0]?.type ?? null,
  };
}
async function restored() {
  return (window.__lifecycle ?? []).some(
    (entry) => entry.type === "pageshow" && entry.persisted,
  );
}
async function setupRestore() {
  const h = window.__harness;
  const test = window.__loadometryTest;
  const { createLoader } = window.L;
  window.__marker = Math.random();
  // Catalog presets advance the Wasm track reducer, which the probe samples
  // per activation: animating = 1, paused = 2, pending = 3.
  const animating = createLoader({
    container: h.slot(),
    config: { preset: "helix" },
  });
  animating.show();
  await h.until(animating, ["submitted", "failed"]);
  const paused = createLoader({
    container: h.slot({ left: 250 }),
    config: { preset: "crystal" },
  });
  paused.show();
  await h.until(paused, ["submitted", "failed"]);
  await h.sleep(300);
  paused.pause();
  const pausedAt = performance.now();
  test.hold();
  const pending = createLoader({
    container: h.slot({ left: 500 }),
    config: { preset: "wave" },
  });
  pending.show();
  await h.sleep(300);
  window.__loaders = { animating, paused, pending };
  window.__pausedAt = pausedAt;
  const log = [];
  window.__lifecycle = log;
  const statuses = () =>
    Object.fromEntries(
      Object.entries(window.__loaders).map(([name, loader]) => [
        name,
        loader.getState(),
      ]),
    );
  const record = (type) => (event) =>
    log.push({
      type,
      persisted: event.persisted,
      at: performance.now(),
      states: statuses(),
    });
  addEventListener("pagehide", record("pagehide"));
  addEventListener("pageshow", record("pageshow"));
  return {
    marker: window.__marker,
    states: statuses(),
    compiles: test.state.compiles,
    pausedAt,
  };
}

async function afterRestore() {
  const h = window.__harness;
  const test = window.__loadometryTest;
  const { animating, paused, pending } = window.__loaders;
  await h.sleep(400);
  const states = {
    animating: animating.getState(),
    paused: paused.getState(),
    pending: pending.getState(),
  };
  test.release();
  const completed = await h.until(pending, ["submitted", "failed"]);
  await h.sleep(300);
  const resumedAt = performance.now();
  paused.resume();
  await h.sleep(300);
  return {
    marker: window.__marker,
    lifecycle: window.__lifecycle,
    states,
    completed,
    resumed: paused.getState(),
    pausedAt: window.__pausedAt,
    resumedAt,
    samples: test.state.samples,
    errors: h.errors,
  };
}

async function setupReduced() {
  const h = window.__harness;
  const test = window.__loadometryTest;
  const animating = window.L.createLoader({
    container: h.slot(),
    config: { preset: "helix" },
  });
  animating.show();
  await h.until(animating, ["submitted", "failed"]);
  window.__loaders = { animating };
  window.__marker = Math.random();
  const start = performance.now();
  await h.sleep(600);
  const end = performance.now();
  const samplesBeforeLeaving = test.state.samples.filter(
    ([at]) => at >= start && at <= end,
  ).length;
  const log = [];
  window.__lifecycle = log;
  const record = (type) => (event) =>
    log.push({
      type,
      persisted: event.persisted,
      at: performance.now(),
      reduced: matchMedia("(prefers-reduced-motion: reduce)").matches,
    });
  addEventListener("pagehide", record("pagehide"));
  addEventListener("pageshow", record("pageshow"));
  await h.sleep(300);
  return {
    marker: window.__marker,
    reduced: matchMedia("(prefers-reduced-motion: reduce)").matches,
    samplesBeforeLeaving,
  };
}

async function afterReduced() {
  const h = window.__harness;
  const test = window.__loadometryTest;
  await h.sleep(500);
  const start = performance.now();
  await h.sleep(600);
  const end = performance.now();
  return {
    marker: window.__marker,
    lifecycle: window.__lifecycle,
    status: window.__loaders.animating.getState(),
    reduced: matchMedia("(prefers-reduced-motion: reduce)").matches,
    samplesInWindow: test.state.samples.filter(
      ([at]) => at >= start && at <= end,
    ).length,
    errors: h.errors,
  };
}

async function setupNonPersisted() {
  const h = window.__harness;
  sessionStorage.removeItem("loadometry-pagehide");
  const animating = window.L.createLoader({
    container: h.slot(),
    config: { preset: "helix" },
  });
  animating.show();
  await h.until(animating, ["submitted", "failed"]);
  window.__marker = Math.random();
  addEventListener("pagehide", (event) => {
    sessionStorage.setItem(
      "loadometry-pagehide",
      JSON.stringify({
        persisted: event.persisted,
        status: animating.getState().status,
      }),
    );
  });
  return { marker: window.__marker, status: animating.getState().status };
}

async function reload() {
  setTimeout(() => location.reload(), 0);
  return true;
}

async function afterNonPersisted() {
  return {
    marker: window.__marker ?? null,
    record: JSON.parse(sessionStorage.getItem("loadometry-pagehide") ?? "null"),
    lifecycle: window.__lifecycle ?? null,
  };
}

// Phase 5B-R1: three Orbit loaders whose containers change size, become
// empty or keep their size in the restoring task. The page's capture listener
// is registered before enrollment, so it runs before the package's own
// pageshow listener and before any size observation of the restored page.
// Every presentation change is recorded after the package's write sequence.
async function setupSize() {
  const h = window.__harness;
  window.__marker = Math.random();
  const log = [];
  window.__lifecycle = log;
  const slots = {
    changed: h.slot({ width: 240, height: 160 }),
    zero: h.slot({ width: 240, height: 160, left: 250 }),
    same: h.slot({ width: 240, height: 160, left: 500 }),
  };
  addEventListener(
    "pageshow",
    (event) => {
      log.push({
        type: "pageshow",
        persisted: event.persisted,
        at: performance.now(),
      });
      if (!event.persisted) return;
      slots.changed.style.width = "120px";
      slots.changed.style.height = "80px";
      slots.zero.style.width = "0px";
    },
    true,
  );
  addEventListener(
    "pagehide",
    (event) =>
      log.push({
        type: "pagehide",
        persisted: event.persisted,
        at: performance.now(),
      }),
    true,
  );
  const loaders = {};
  for (const [name, slot] of Object.entries(slots)) {
    loaders[name] = window.L.createLoader({
      container: slot,
      config: { preset: "orbit" },
    });
    loaders[name].show();
  }
  for (const loader of Object.values(loaders))
    await h.until(loader, ["submitted", "failed"]);
  await h.frames(3);
  const records = {};
  const before = {};
  const discs = {};
  for (const [name, slot] of Object.entries(slots)) {
    const [mount, root] = h.shadows.find(
      ([element]) => element.parentNode === slot,
    );
    const disc = () => root.firstChild?.firstChild ?? null;
    discs[name] = () => ({
      attached: mount.parentNode === slot && root.firstChild !== null,
      width: disc()?.style.width ?? null,
    });
    const list = [];
    records[name] = list;
    before[name] = disc()?.style.width ?? null;
    const sample = () =>
      list.push({
        at: performance.now(),
        attached: mount.parentNode === slot && root.firstChild !== null,
        width: disc()?.style.width ?? null,
        status: loaders[name].getState().status,
      });
    new MutationObserver(sample).observe(slot, { childList: true });
    new MutationObserver(sample).observe(root, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["style"],
    });
  }
  window.__loaders = loaders;
  window.__records = records;
  window.__discs = discs;
  return {
    marker: window.__marker,
    before,
    states: Object.fromEntries(
      Object.entries(loaders).map(([name, loader]) => [
        name,
        loader.getState().status,
      ]),
    ),
  };
}

async function afterSize() {
  const h = window.__harness;
  await h.sleep(600);
  const pageshow = window.__lifecycle.find(
    (entry) => entry.type === "pageshow",
  );
  const pagehide = window.__lifecycle.find(
    (entry) => entry.type === "pagehide",
  );
  const result = {};
  for (const [name, list] of Object.entries(window.__records)) {
    const after = pageshow
      ? list.filter((entry) => entry.at >= pageshow.at)
      : [];
    const last = list
      .filter((entry) => !pageshow || entry.at < pagehide.at)
      .at(-1);
    result[name] = {
      lastBeforeFreeze: last ?? null,
      firstAfterRestore: after.slice(0, 4),
      firstAttached: after.find((entry) => entry.attached) ?? null,
      attachedAfterRestore: after.filter((entry) => entry.attached).length,
      status: window.__loaders[name].getState().status,
      settled: window.__discs[name](),
    };
  }
  return {
    marker: window.__marker,
    lifecycle: window.__lifecycle,
    result,
    errors: h.errors,
  };
}

function bf1(result) {
  const pagehide = result.lifecycle.find((entry) => entry.type === "pagehide");
  const pageshow = result.lifecycle.find((entry) => entry.type === "pageshow");
  const samples = result.samples.filter(([, , activation]) => activation === 1);
  const before = samples.filter(([at]) => at <= pagehide.at).at(-1);
  const after = samples.find(([at]) => at >= pageshow.at);
  if (!before || !after)
    return {
      samples: samples.length,
      before: before ?? null,
      after: after ?? null,
      pagehide: pagehide.at,
      pageshow: pageshow.at,
    };
  const wallGapMs = after[0] - before[0];
  const logicalGapMs = (after[1] - before[1]) / 1000;
  const runningMs = pagehide.at - before[0] + (after[0] - pageshow.at);
  return {
    frozenMs: pageshow.at - pagehide.at,
    wallGapMs,
    logicalGapMs,
    runningMs,
    excessMs: logicalGapMs - runningMs,
  };
}

function pauseHeld(result) {
  const paused = result.samples.filter(([, , activation]) => activation === 2);
  const held = paused.filter(
    ([at]) => at > result.pausedAt && at < result.resumedAt,
  );
  const heldElapsed = [...new Set(held.map(([, elapsed]) => elapsed))];
  const resumed = paused.find(([at]) => at > result.resumedAt);
  const lastBeforePause = paused.filter(([at]) => at <= result.pausedAt).at(-1);
  // After resume, logical time continues from the held value: the frozen
  // interval and the paused interval add nothing.
  const resumeExcessMs =
    resumed && heldElapsed.length === 1
      ? (resumed[1] - heldElapsed[0]) / 1000 - (resumed[0] - result.resumedAt)
      : null;
  return {
    lastBeforePause: lastBeforePause?.[1] ?? null,
    heldSamples: held.map(([at, elapsed]) => [Math.round(at), elapsed]),
    heldElapsed,
    firstAfterResume: resumed ? [Math.round(resumed[0]), resumed[1]] : null,
    resumeExcessMs,
  };
}

async function engineRun(name, origin) {
  const driver = await drivers[name]();
  const page = (query) =>
    `${origin}/page?${new URLSearchParams({ pkg: "test", csp: "none", ...query })}`;
  const checks = [];
  const check = (label, pass, details) =>
    checks.push({ label, pass: Boolean(pass), details });
  const report = {
    engine: name,
    driver: driver.driver,
    version: driver.version,
    checks,
  };
  try {
    if (!sizeOnly) {
      // Cycle 1: persisted restore with animating, paused and pending loaders.
      await driver.goto(page({}));
      await waitFor(driver, ready);
      const setup = await run(driver, setupRestore);
      await driver.goto(`${origin}/blank`);
      await delay(2000);
      await driver.back();
      const wasRestored = await waitFor(driver, restored, 10_000).catch(
        () => false,
      );
      const result = await run(driver, afterRestore);
      report.raw = { setup, result };
      const pagehide = result.lifecycle.find(
        (entry) => entry.type === "pagehide",
      );
      const pageshow = result.lifecycle.find(
        (entry) => entry.type === "pageshow",
      );
      check(
        "actual restoration: pageshow.persisted and surviving marker",
        wasRestored &&
          result.marker === setup.marker &&
          pageshow?.persisted === true,
        {
          marker: result.marker === setup.marker,
          pagehide: pagehide && { persisted: pagehide.persisted },
          pageshow: pageshow && { persisted: pageshow.persisted },
        },
      );
      check(
        "no revocation at persisted pagehide or after restore",
        pagehide?.persisted === true &&
          pagehide.states.animating.status === "submitted" &&
          result.states.animating.status === "submitted",
        { atPagehide: pagehide?.states, afterRestore: result.states },
      );
      const continuity = bf1(result);
      check(
        "BF-1: the frozen interval contributes no logical time",
        continuity.frozenMs >= 1500 &&
          continuity.logicalGapMs >= 0 &&
          Math.abs(continuity.excessMs) <= 100,
        continuity,
      );
      check(
        "pending initialization completes after restore",
        result.states.pending.status === "pending" &&
          result.completed.status === "submitted",
        {
          beforeRelease: result.states.pending,
          completed: result.completed,
          compilesAtSetup: setup.compiles,
        },
      );
      const held = pauseHeld(result);
      check(
        "explicit pause preserved across restore",
        result.states.paused.paused === true &&
          held.heldElapsed.length === 1 &&
          held.heldElapsed[0] >= held.lastBeforePause &&
          Math.abs(held.resumeExcessMs) <= 50 &&
          result.resumed.paused === false,
        { afterRestore: result.states.paused, held, resumed: result.resumed },
      );
      check("no page errors", result.errors.length === 0, result.errors);

      // Cycle 2: reduced motion changed while frozen is re-read at pageshow.
      try {
        await driver.goto(page({ cycle: "reduced" }));
        await waitFor(driver, ready);
        const reducedSetup = await run(driver, setupReduced);
        await driver.goto(`${origin}/blank`);
        await driver.reducedMotion(true);
        await delay(1000);
        await driver.back();
        await waitFor(driver, restored, 10_000);
        const reduced = await run(driver, afterReduced);
        await driver.reducedMotion(false);
        check(
          "reduced motion re-read after restore",
          reducedSetup.reduced === false &&
            reducedSetup.samplesBeforeLeaving > 10 &&
            reduced.marker === reducedSetup.marker &&
            reduced.reduced === true &&
            reduced.status.status === "submitted" &&
            reduced.samplesInWindow === 0,
          { setup: reducedSetup, after: { ...reduced, lifecycle: undefined } },
        );
      } catch (error) {
        // Where the page ended up: restored, reloaded (no marker) or elsewhere.
        const observed = await run(driver, pageState).catch((failure) => ({
          unavailable: String(failure.message),
        }));
        check("reduced motion re-read after restore", false, {
          blocked: error instanceof Unsupported,
          reason: String(error.message),
          observed,
        });
      }

      // Cycle 3: reload is never cached; its pagehide is not persisted and
      // must revoke. The listener records after the package's own listener.
      await driver.goto(page({ cycle: "reload" }));
      await waitFor(driver, ready);
      const before = await run(driver, setupNonPersisted);
      await run(driver, reload);
      await delay(500);
      await waitFor(driver, ready);
      const nonPersisted = await run(driver, afterNonPersisted);
      check(
        "non-persisted pagehide revokes",
        before.status === "submitted" &&
          nonPersisted.record?.persisted === false &&
          nonPersisted.record?.status === "destroyed" &&
          nonPersisted.marker !== before.marker,
        { trigger: "reload", before, after: nonPersisted },
      );

      // Informative: whether the engine caches a Cache-Control: no-store page.
      // Either way the package must revoke exactly when pagehide is not persisted.
      await driver.goto(page({ cache: "no-store" }));
      await waitFor(driver, ready);
      const noStoreBefore = await run(driver, setupNonPersisted);
      await driver.goto(`${origin}/blank`);
      await delay(500);
      await driver.back();
      await delay(500);
      await waitFor(driver, ready);
      const noStore = await run(driver, afterNonPersisted);
      const consistent =
        noStore.record &&
        (noStore.record.persisted
          ? noStore.record.status === "submitted"
          : noStore.record.status === "destroyed");
      check(
        "no-store navigation: revocation follows pagehide.persisted",
        consistent,
        {
          cachedNoStorePage: noStore.record?.persisted ?? null,
          before: noStoreBefore,
          after: noStore,
        },
      );
    }

    // Phase 5B-R1 cycle: restore-time size revalidation (BF-1 re-read).
    await driver.goto(page({ cycle: "size", mode: "inspect" }));
    await waitFor(driver, ready);
    const sizeSetup = await run(driver, setupSize);
    await driver.goto(`${origin}/blank`);
    await delay(2000);
    await driver.back();
    const sizeRestored = await waitFor(driver, restored, 10_000).catch(
      () => false,
    );
    const sized = await run(driver, afterSize);
    report.size = { setup: sizeSetup, after: sized };
    const sizeShow = sized.lifecycle.find((entry) => entry.type === "pageshow");
    check(
      "R1 size cycle: actual restoration",
      sizeRestored &&
        sized.marker === sizeSetup.marker &&
        sizeShow?.persisted === true,
      { marker: sized.marker === sizeSetup.marker, pageshow: sizeShow ?? null },
    );
    const { changed, zero, same } = sized.result;
    check(
      "R1 size cycle: changed size, first restored presentation uses current dimensions",
      changed.firstAttached !== null &&
        changed.settled.attached &&
        changed.firstAttached.width === changed.settled.width &&
        changed.settled.width !== sizeSetup.before.changed &&
        changed.status === "submitted",
      { before: sizeSetup.before.changed, ...changed },
    );
    check(
      "R1 size cycle: zero size, no presentation after restore",
      zero.attachedAfterRestore === 0 &&
        !zero.settled.attached &&
        zero.status === "suspended",
      { before: sizeSetup.before.zero, ...zero },
    );
    check(
      "R1 size cycle: unchanged size, restored presentation keeps its size",
      same.firstAttached !== null &&
        same.firstAttached.width === sizeSetup.before.same &&
        same.settled.width === sizeSetup.before.same &&
        same.status === "submitted",
      { before: sizeSetup.before.same, ...same },
    );
    check(
      "R1 size cycle: no page errors",
      sized.errors.length === 0,
      sized.errors,
    );
  } catch (error) {
    check("driver run", false, String(error?.stack ?? error));
  } finally {
    await driver.close();
  }
  for (const entry of checks)
    console.log(`${entry.pass ? "PASS" : "FAIL"} ${name} #7 ${entry.label}`);
  return report;
}

const { dir } = await extracted();
const server = await startServer({
  packageDir: dir,
  testBuildDir: `${out}test/`,
});
const reports = [];
try {
  for (const name of engines)
    reports.push(await engineRun(name, server.origins[0]));
} finally {
  await server.close();
}
if (outFile) {
  await mkdir(dirname(outFile), { recursive: true });
  await writeFile(outFile, `${JSON.stringify(reports, null, 2)}\n`);
}
const failed = reports
  .flatMap((report) => report.checks)
  .filter((entry) => !entry.pass);
console.log(`${failed.length} failed`);
process.exitCode = failed.length === 0 ? 0 : 1;
