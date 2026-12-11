import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { requireWeb } from "../../packages/loadometry/test/package.mjs";
import { decodePng } from "../../packages/loadometry/test/png.mjs";
import published from "./published-artifact.json" with { type: "json" };
import { serve } from "./serve.mjs";
import { compareTrials } from "./measurement/compare.ts";
import { loadQualifiedNormalizer } from "./measurement/qualified-normalizer.mjs";
import { validateEvidence } from "./measurement/validate.ts";
import { presets, regressionWorkloads } from "./measurement/workload.ts";

const normalizeConfig = await loadQualifiedNormalizer();

const playwright = requireWeb("playwright");
const engines = (process.env.PLAYGROUND_ENGINES ?? "chromium,firefox,webkit").split(",");
const capture = process.env.PLAYGROUND_SCREENSHOTS;
const server = await serve({ port: 0 });
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
const check = (page, source, arg) => page.waitForFunction(source, arg, { timeout: 12000 });
const state = (page, value) => check(page, (v) =>
  document.getElementById("state").dataset.state === v, value);
const output = (page, id, value) => check(page, ([key, text]) =>
  document.getElementById(key).textContent.includes(text), [id, value]);
const screenshot = async (page, name) => {
  if (capture) await page.screenshot({ path: join(capture, `${name}.png`), scale: "css" });
};
const pixelHash = async (locator) => sha(decodePng(await locator.screenshot()).pixels);

async function explore(page, engine) {
  await page.goto(server.origin);
  await state(page, "submitted");
  await check(page, () => [...document.querySelectorAll(".thumbnail")].every((slot) => slot.childElementCount === 1));
  if (engine === "chromium") await screenshot(page, "explore-desktop");
  for (const preset of presets) {
    await page.locator(`.preset[value=${preset}]`).click();
    await state(page, "submitted");
    await output(page, "preview-heading", preset[0].toUpperCase() + preset.slice(1));
  }

  await page.locator(".preset[value=orbit]").click();
  await state(page, "submitted");
  await page.getByLabel("Count", { exact: true }).fill("12");
  await page.locator("#configure").click();
  await output(page, "feedback", "Configuration applied");
  await state(page, "submitted");
  await page.getByLabel("Speed", { exact: true }).fill("2");
  await page.locator("#camera-path").selectOption("orbit");
  await page.getByLabel("Angle (°)", { exact: true }).fill("180");
  await page.getByLabel("Axis X", { exact: true }).fill("1");
  await page.locator('select[name=loop]').last().selectOption("pingPong");
  await page.locator("#configure").click();
  await output(page, "feedback", "Configuration applied");
  await page.locator("#json-panel summary").click();
  await page.locator("#export").click();
  const serialized = await page.locator("#json").inputValue();
  const config = JSON.parse(serialized);
  assert.equal(config.object.count, 12);
  assert.equal(config.playback.speed, 2);
  assert.equal(config.camera.motion.angleDeg, 180);
  assert.deepEqual(config.camera.motion.axis, [1, 1, 0]);
  await page.locator("#import").click();
  await output(page, "json-feedback", "Imported and applied");
  await page.locator("#export").click();
  assert.equal(await page.locator("#json").inputValue(), serialized);
  await page.locator("#json").fill('{"preset":"block","camera":{}}');
  await page.locator("#import").click();
  await output(page, "json-feedback", "unsupported-config");
  await page.locator("#export").click();
  assert.equal(await page.locator("#json").inputValue(), serialized);
  await page.locator("#json").fill("{");
  await page.locator("#import").click();
  await check(page, () => document.getElementById("json-feedback").dataset.error === "true");
  await page.locator("#export").click();
  assert.equal(await page.locator("#json").inputValue(), serialized);
  await page.getByLabel("Speed", { exact: true }).fill("0");
  await page.locator("#configure").click();
  await output(page, "feedback", "invalid-config");
  await page.locator("#defaults").click();

  await page.locator("#gallery summary").click();
  await check(page, () => [...document.querySelectorAll(".thumbnail")].every((slot) => slot.childElementCount === 0));
  await page.locator("#size").selectOption("240 × 120");
  assert.deepEqual(await page.locator("#main-slot").evaluate((e) => [e.clientWidth, e.clientHeight]), [240, 120]);
  await page.locator("#size").selectOption("Custom");
  await page.locator("#width").fill("380");
  await page.locator("#height").fill("96");
  assert.deepEqual(await page.locator("#main-slot").evaluate((e) => [e.clientWidth, e.clientHeight]), [380, 96]);
  await page.locator("#background").selectOption("dark");
  await page.locator("#theme").selectOption("light");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await output(page, "motion", "Reduced motion");
  const slot = page.locator("#main-slot");
  const frozen = await pixelHash(slot);
  await page.waitForTimeout(250);
  assert.equal(await pixelHash(slot), frozen);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await output(page, "motion", "Motion enabled");
  let moved = false;
  for (let attempt = 0; attempt < 5 && !moved; attempt++) moved = (await pixelHash(slot)) !== frozen;
  assert.ok(moved, "Orbit moved after reduced motion switched off");

  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await output(page, "state", "paused");
  await page.getByRole("button", { name: "Reset motion" }).click();
  await page.getByRole("button", { name: "Resume", exact: true }).click();
  await page.getByRole("button", { name: "Hide", exact: true }).click();
  await state(page, "hidden");
  assert.equal(await slot.evaluate((e) => e.childElementCount), 0);
  await page.getByRole("button", { name: "Show", exact: true }).click();
  await state(page, "submitted");
  for (let cycle = 0; cycle < 3; cycle++) {
    await page.getByRole("button", { name: "Destroy", exact: true }).click();
    await state(page, "destroyed");
    assert.equal(await slot.evaluate((e) => e.childElementCount), 0);
    assert.equal(await page.locator("#configure").isDisabled(), true);
    await page.getByRole("button", { name: "Recreate & show" }).click();
    await state(page, "submitted");
  }
  await page.locator(".config > .disclosure").first().locator("summary").click();
  await page.locator("#delay").fill("450");
  await page.getByRole("button", { name: "Recreate & show" }).click();
  assert.equal(await slot.evaluate((e) => e.childElementCount), 0);
  await output(page, "active-delay", "450 ms");
  await state(page, "submitted");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(server.origin);
  await state(page, "submitted");
  await page.locator(".preset[value=crystal]").click();
  await state(page, "submitted");
  await page.locator("#theme").selectOption("light");
  await page.locator("#background").selectOption("dark");
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
  await page.evaluate(() => scrollTo(0, 0));
  if (engine === "chromium") await screenshot(page, "explore-mobile");
}

async function configureWorkload(page, { config, count, slotSizeCssPx, delayMs, warmupMs, durationMs }) {
  await page.locator("#measure-preset").selectOption(config.preset);
  await page.locator("#count").selectOption(String(count));
  await page.locator("#work-size").selectOption(String(slotSizeCssPx));
  await page.locator("#measure-delay").fill(String(delayMs));
  await page.locator("#warmup").fill(String(warmupMs));
  await page.locator("#duration").fill(String(durationMs));
}

async function downloadEvidence(page) {
  const detail = await page.locator("#summary").textContent();
  assert.doesNotMatch(detail, /Evidence invalid/);
  const pending = page.waitForEvent("download");
  await page.locator("#save").click();
  const record = JSON.parse(await readFile(await (await pending).path(), "utf8"));
  const validation = validateEvidence(record, normalizeConfig);
  assert.ok(validation.valid, JSON.stringify(validation));
  return validation;
}

async function measure(page, engine) {
  await page.setViewportSize({ width: 1300, height: 850 });
  await page.goto(`${server.origin}/measure`);
  const [delayed, multiInstance] = regressionWorkloads;
  await configureWorkload(page, multiInstance);
  await page.locator("#start").click();
  await output(page, "run-status", "Complete");
  const { record } = await downloadEvidence(page);
  const { baseline, tree, version, sha256 } = published;
  assert.deepEqual(record.artifact, { baseline, tree, version, sha256 });
  assert.equal(record.recordVersion, 1);
  assert.deepEqual(Object.keys(record).sort(), [
    "artifact", "derived", "environment", "limitations", "outcome", "parameters", "raw",
    "recordVersion", "skipped", "timing",
  ]);
  assert.deepEqual(Object.keys(record.raw).sort(), [
    "callbackClock", "callbackTimestampsMs", "events", "instances", "intervalsMs", "longTasks", "packageResources", "teardown",
  ]);
  const sorted = record.raw.intervalsMs.toSorted((a, b) => a - b);
  const length = sorted.length;
  assert.deepEqual(record.derived.callbackIntervalsMs, {
    sampleCount: length,
    median: (sorted[Math.floor((length - 1) / 2)] + sorted[Math.floor(length / 2)]) / 2,
    p95: sorted[Math.ceil(0.95 * length) - 1],
    p99: sorted[Math.ceil(0.99 * length) - 1],
  });
  assert.equal(record.parameters.count, 32);
  assert.equal(record.derived.destroyedCount, 32);
  assert.equal(record.derived.observedSubmissionMs.sampleCount, 32);
  assert.ok(record.timing.measurementEnd - record.timing.measurementStart >= 400);
  assert.ok(record.derived.callbackIntervalsMs.sampleCount > 0);
  assert.equal(record.raw.intervalsMs.length, record.raw.callbackTimestampsMs.length - 1);
  const { observedAtMs, timelineEndMs } = record.raw.callbackClock;
  assert.equal(observedAtMs.length, record.raw.callbackTimestampsMs.length);
  assert.equal(observedAtMs[0], record.timing.measurementStart);
  assert.equal(observedAtMs.at(-1), record.timing.measurementEnd);
  assert.equal(typeof timelineEndMs, "number");
  assert.ok(record.raw.callbackTimestampsMs.at(-1) <= timelineEndMs);
  assert.ok(record.raw.packageResources.some(({ name }) => name.endsWith("/vendor/loadometry.js")));
  assert.equal(await page.locator("#work-slots > *").count(), 0);
  if (engine === "chromium") await screenshot(page, "measurement");
  await configureWorkload(page, delayed);
  const repetitions = [];
  for (let trial = 0; trial < delayed.repetitions; trial++) {
    await page.locator("#start").click();
    await output(page, "run-status", "Complete");
    repetitions.push(await downloadEvidence(page));
  }
  const comparison = compareTrials(repetitions);
  assert.equal(comparison.compatible, true, JSON.stringify(comparison));
  assert.equal(comparison.trialCount, delayed.repetitions);

  await configureWorkload(page, { ...delayed, delayMs: 5000 });
  await page.locator("#start").click();
  await page.locator("#stop").click();
  await output(page, "run-status", "Stopped");
  const stopped = await downloadEvidence(page);
  assert.equal(stopped.completeness, "partial");
  assert.equal(stopped.record.derived.observedSubmissionMs.median, null);
  assert.equal(await page.locator("#work-slots > *").count(), 0);

  await configureWorkload(page, { ...delayed, durationMs: 5000 });
  await page.locator("#start").click();
  await output(page, "run-status", "Measuring");
  await page.evaluate(() => dispatchEvent(new PageTransitionEvent("pagehide")));
  await output(page, "run-status", "Interrupted");
  const interrupted = await downloadEvidence(page);
  assert.equal(interrupted.completeness, "partial");
  assert.equal(interrupted.record.timing.measurementEnd, null);
  const interruptedTimes = interrupted.record.raw.callbackClock.observedAtMs;
  assert.ok(interruptedTimes.length > 0);
  assert.ok(interruptedTimes.at(-1) <= interrupted.record.timing.end);
  assert.ok(interrupted.record.raw.events.some(({ type }) => type === "pagehide"));
  assert.equal(await page.locator("#work-slots > *").count(), 0);
}

async function fixtures(page, engine) {
  await page.goto(`${server.origin}/fixtures/csp`);
  await page.getByRole("button", { name: "Show all presets" }).click();
  await output(page, "fixture-state", Array(6).fill("submitted").join(" / "));
  assert.ok(!(await page.locator("#fixture-log").textContent()).includes("csp-violation"));
  await page.getByRole("button", { name: "Destroy all" }).click();
  assert.equal(await page.locator(".csp-cell").count(), 0);
  await page.goto(`${server.origin}/fixtures`);
  await page.locator("#start-fixture").click();
  await output(page, "fixture-state", "submitted");
  await page.locator("#resize-fixture").click();
  await output(page, "fixture-log", '"width": 240');
  await page.locator("#zero-fixture").click();
  await output(page, "fixture-state", "suspended");
  await page.locator("#zero-fixture").click();
  await output(page, "fixture-state", "submitted");
  await page.locator("#remove-fixture").click();
  await output(page, "fixture-state", "destroyed");
  await page.locator("#repeat-fixture").click();
  await output(page, "fixture-log", '"index": 9');
  await page.locator("#mount-frame").click();
  await page.frameLocator("iframe").getByText("submitted", { exact: true }).waitFor();
  await output(page, "fixture-log", '"event": "iframe-state"');
  await page.locator("#remove-frame").click();
  assert.equal(await page.locator("iframe").count(), 0);
  await page.locator("#start-fixture").click();
  await output(page, "fixture-state", "submitted");
  await page.getByText("Navigate away", { exact: true }).click();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goBack({ waitUntil: "commit" });
  await check(page, () => JSON.parse(document.getElementById("fixture-log").textContent || "[]")
    .some(({ event, persisted, navigationType }) => event === "pageshow" &&
      (persisted || navigationType === "back_forward")));
  const events = JSON.parse(await page.locator("#fixture-log").textContent());
  const restored = events.filter(({ event }) => event === "pageshow").at(-1);
  if (engine === "chromium") {
    assert.equal(restored.persisted, true);
    assert.equal(restored.reducedMotion, true);
    await output(page, "fixture-state", "submitted");
    const before = await pixelHash(page.locator(".fixture-slot"));
    await page.waitForTimeout(250);
    assert.equal(await pixelHash(page.locator(".fixture-slot")), before);
  }
  console.log(`  BFCache: pageshow.persisted=${restored.persisted}; reduced-motion preference at pageshow=${restored.reducedMotion}`);
}

try {
  if (capture) await mkdir(capture, { recursive: true });
  const response = await fetch(`${server.origin}/vendor/loadometry.js`);
  assert.equal(sha(Buffer.from(await response.arrayBuffer())), published.sha256.entry);
  assert.equal(response.headers.get("content-security-policy"),
    "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'");
  assert.equal((await fetch(`${server.origin}/vendor/index.d.ts`)).status, 404);
  assert.equal((await fetch(`${server.origin}/vendor/config.schema.json`)).status, 404);
  for (const engine of engines) {
    const browser = await playwright[engine].launch(engine === "chromium" ? {
      channel: "chromium", ignoreDefaultArgs: ["--disable-back-forward-cache"],
    } : {});
    try {
      const page = await browser.newPage({ viewport: { width: 1300, height: 1040 } });
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await explore(page, engine);
      await measure(page, engine);
      await fixtures(page, engine);
      assert.deepEqual(errors, []);
      console.log(`PASS ${engine} ${browser.version()} · Explore, Measure and Fixtures`);
    } finally {
      await browser.close();
    }
  }
} finally {
  await server.close();
}
