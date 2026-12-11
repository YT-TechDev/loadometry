import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import phase5e from "./artifact.json" with { type: "json" };
import published from "./published-artifact.json" with { type: "json" };
import { compareTrials } from "./measurement/compare.ts";
import { recomputeStatistics } from "./measurement/evidence.ts";
import { statistics } from "./measurement/statistics.ts";
import { loadQualifiedNormalizer } from "./measurement/qualified-normalizer.mjs";
import { evidenceSchemaIssue } from "./measurement/schema.ts";
import { validateEvidence } from "./measurement/validate.ts";
import { defineWorkload, instanceCounts, presets, regressionWorkloads } from "./measurement/workload.ts";

const normalizeConfig = await loadQualifiedNormalizer();

const stat = (sampleCount, median, p95 = median, p99 = p95) => ({ sampleCount, median, p95, p99 });

test("median and nearest-rank statistics use every sample without mutating input", () => {
  assert.deepEqual(statistics([]), stat(0, null));
  assert.deepEqual(statistics([0]), stat(1, 0));
  const unsorted = Object.freeze([9, 1, 2]);
  assert.deepEqual(statistics(unsorted), stat(3, 2, 9));
  assert.deepEqual(statistics([6, 2, 6, 2]), stat(4, 4, 6));
  assert.deepEqual(statistics(Array.from({ length: 100 }, (_, index) => 100 - index)), stat(100, 50.5, 95, 99));
  assert.deepEqual(statistics([Number.MAX_VALUE, Number.MAX_VALUE]), stat(2, Number.MAX_VALUE));
  for (const sample of [-1, NaN, Infinity, -Infinity, null, "4"]) {
    assert.throws(() => statistics([sample]), RangeError);
  }
});

test("workload matrix, repetition and browser bounds are validated before normalization", () => {
  for (const preset of presets) {
    for (const count of instanceCounts) {
      const input = { ...regressionWorkloads[0], config: { preset }, count };
      const workload = defineWorkload(input, (config) => config);
      assert.deepEqual(workload, { ...input, submissionTimeoutMs: 10080 });
    }
  }
  for (const invalid of [{ count: 3 }, { slotSizeCssPx: 63 }, { delayMs: Infinity },
    { warmupMs: -1 }, { durationMs: 99 }, { durationMs: 500.5 }, { repetitions: 0 }]) {
    assert.throws(() => defineWorkload({ ...regressionWorkloads[0], ...invalid },
      () => assert.fail("validation must precede normalization")), RangeError);
  }
});

const submitted = { status: "submitted", paused: false };
const destroyed = { status: "destroyed", paused: false };

function fixture(manifest = published, timeOrigin = 1797000000000) {
  const { baseline, tree, version, sha256 } = manifest;
  const snapshot = {
    timestamp: new Date(timeOrigin).toISOString(), timeOrigin, userAgent: "SyntheticBrowser/1", userAgentData: null,
    language: "en-US", viewportCssPx: { width: 1300, height: 850 }, visualViewport: null, devicePixelRatio: 1,
    reducedMotion: false, forcedColors: false, visibility: "visible", focused: true,
    hardwareConcurrencyHint: null, deviceMemoryGiBHint: null,
  };
  return {
    recordVersion: 1, artifact: { baseline, tree, version, sha256: { ...sha256 } },
    parameters: {
      config: {
        version: 1, preset: "block", playback: { speed: 1, direction: "forward" },
        object: { rate: 1, durationMs: 1500, phase: 0, loop: "pingPong", easing: "easeInOutSine", halfEdge: 0.5, gap: 0.75 },
      },
      count: 1, slotSizeCssPx: 64, delayMs: 0, warmupMs: 10, durationMs: 100, submissionTimeoutMs: 10000,
    },
    environment: { start: structuredClone(snapshot), end: structuredClone(snapshot) },
    timing: { start: 10, allSubmitted: 36, measurementStart: 50, measurementEnd: 153, end: 154 },
    raw: {
      callbackTimestampsMs: [49, 66, 83, 100, 117, 134, 151], intervalsMs: Array(6).fill(17),
      instances: [{ index: 0, createCallMs: 1.5, showRequestedAt: 20, showCallMs: 0.5,
        observedSubmittedAt: 36, states: [{ ...submitted, observedAt: 36 }] }],
      events: [], longTasks: null,
      teardown: [{ before: submitted, destroyCallMs: 0.2, after: destroyed, slotEmptyAfterDestroy: true,
        diagnostics: { cleanup: [], droppedCleanupCount: 0 } }],
      packageResources: [{ name: "http://localhost/vendor/loadometry.js", entryType: "resource",
        startTime: 1, duration: 2, responseEnd: 3, transferSize: 0 }],
    },
    derived: { callbackIntervalsMs: stat(6, 17), observedSubmissionMs: stat(1, 16), longTaskCount: null,
      actualWarmupMs: 14, actualMeasurementMs: 103, destroyedCount: 1 },
    outcome: { status: "Complete", detail: "Synthetic fixture" },
    skipped: ["Long Tasks API unavailable."], limitations: ["Synthetic fixture, no device observations."],
  };
}

function checked(record) {
  const result = validateEvidence(record, normalizeConfig);
  assert.ok(result.valid, JSON.stringify(result));
  return result;
}

test("v1 published and historical Phase 5E records keep distinct attribution and the same read-only interpretation", () => {
  for (const [manifest, source] of [[published, "published v0.1.0"], [phase5e, "historical Phase 5E"]]) {
    const record = fixture(manifest);
    const original = JSON.stringify(record);
    const result = checked(record);
    assert.equal(result.artifactSource, source);
    assert.equal(result.completeness, "complete");
    assert.deepEqual(result.unavailable, ["callback window corroboration for legacy v1", "Long Tasks"]);
    assert.deepEqual(recomputeStatistics(record), record.derived);
    assert.equal(JSON.stringify(record), original);
  }
});

test("schema-valid Orbit cross-field violations fail qualified normalization for either attribution", () => {
  for (const manifest of [phase5e, published]) {
    const record = fixture(manifest);
    const orbit = normalizeConfig({ preset: "orbit" });
    record.parameters.config = orbit;
    checked(record);

    // The first case violates spacing and the second violates the relative size cap.
    for (const overrides of [{ count: 32 }, { count: 1, radius: 0.25, size: 0.5 }]) {
      record.parameters.config = { ...orbit, object: { ...orbit.object, ...overrides } };
      assert.equal(evidenceSchemaIssue(record), undefined);
      assert.throws(() => normalizeConfig(record.parameters.config), /relative size or separation/);
      const result = validateEvidence(record, normalizeConfig);
      assert.equal(result.valid, false);
      assert.match(result.errors.join(" "), /rejected by qualified normalizeConfig/);
    }
  }
});

test("callback windows use independent performance and document timeline boundaries", () => {
  const record = fixture();
  // A document timeline can lead performance.now(), as observed in Firefox.
  record.raw.callbackTimestampsMs = record.raw.callbackTimestampsMs.map((stamp) => stamp + 4);
  record.raw.callbackClock = { observedAtMs: [50, 67, 84, 101, 118, 135, 153], timelineEndMs: 155 };
  assert.deepEqual(checked(record).warnings, []);

  const malformed = [
    ["performance.now", (r) => { r.raw.callbackClock.observedAtMs.pop(); }],
    ["performance.now", (r) => { r.raw.callbackClock.observedAtMs[0] = 49; }],
    ["performance.now", (r) => { r.raw.callbackClock.observedAtMs[2] = 66; }],
    ["performance.now", (r) => { r.raw.callbackClock.observedAtMs[5] = 150; }],
    ["performance.now", (r) => { r.raw.callbackClock.observedAtMs[6] = 155; }],
    ["document timeline", (r) => { r.raw.callbackTimestampsMs = r.raw.callbackTimestampsMs.map((stamp) => stamp + 10000); }],
  ];
  for (const [message, modify] of malformed) {
    const invalid = structuredClone(record);
    modify(invalid);
    const result = validateEvidence(invalid, normalizeConfig);
    assert.equal(result.valid, false);
    assert.ok(result.errors.some((error) => error.includes(message)), result.errors.join(", "));
  }

  const stopped = structuredClone(record);
  stopped.outcome.status = "Stopped";
  stopped.timing = { ...stopped.timing, measurementEnd: null, end: 135 };
  stopped.raw.callbackTimestampsMs.pop();
  stopped.raw.intervalsMs.pop();
  stopped.raw.callbackClock.observedAtMs.pop();
  stopped.raw.callbackClock.timelineEndMs = null;
  stopped.derived = { ...stopped.derived, callbackIntervalsMs: stat(5, 17), actualMeasurementMs: 85 };
  const partial = checked(stopped);
  assert.equal(partial.completeness, "partial");
  assert.ok(partial.unavailable.includes("document timeline at observation end"));
  stopped.raw.callbackClock.observedAtMs[5] = 136;
  assert.equal(validateEvidence(stopped, normalizeConfig).valid, false);

  // Legacy v1 cannot prove a raw rAF timestamp crossed the same-clock boundary.
  delete record.raw.callbackClock;
  assert.match(checked(record).warnings.join(" "), /Legacy rAF timestamp exceeds timing.end/);
});

test("unavailable, interrupted, stopped, timed-out and failed observations retain their actual samples", () => {
  const interrupted = fixture();
  interrupted.outcome.status = "Interrupted";
  interrupted.timing.measurementEnd = null;
  interrupted.timing.end = 87;
  interrupted.raw.callbackTimestampsMs = [49, 66, 83];
  interrupted.raw.intervalsMs = [17, 17];
  interrupted.raw.longTasks = [{ entryType: "longtask", name: "self", startTime: 44, duration: 50 }];
  interrupted.derived = { ...interrupted.derived, callbackIntervalsMs: stat(2, 17),
    actualMeasurementMs: 37, longTaskCount: 1 };
  assert.equal(checked(interrupted).completeness, "partial");

  for (const status of ["Stopped", "Timed out", "Failed"]) {
    const record = fixture();
    record.outcome.status = status;
    record.timing = { start: 10, allSubmitted: null, measurementStart: null, measurementEnd: null, end: 10020 };
    Object.assign(record.raw, { callbackTimestampsMs: [], intervalsMs: [], longTasks: [], packageResources: [] });
    record.raw.instances[0].observedSubmittedAt = null;
    record.raw.instances[0].states = [];
    if (status === "Failed") delete record.raw.instances[0].showCallMs;
    record.derived = { callbackIntervalsMs: stat(0, null), observedSubmissionMs: stat(0, null), longTaskCount: 0,
      actualWarmupMs: null, actualMeasurementMs: null, destroyedCount: 1 };
    const valid = checked(record);
    assert.equal(valid.completeness, "partial");
    assert.deepEqual(valid.unavailable, ["callback intervals", "observed submission latency",
      "actual warm-up and measurement duration", "package Resource Timing"]);
  }

  const cleanup = fixture();
  cleanup.raw.teardown[0].diagnostics.droppedCleanupCount = 1;
  assert.equal(checked(cleanup).completeness, "partial");
});

test("malformed records fail schema or semantic validation", () => {
  const malformed = [
    ["recordVersion", (r) => { r.recordVersion = 2; }],
    ["artifact", (r) => { r.artifact.sha256.tarball = phase5e.sha256.tarball; }],
    ["normalizedConfig", (r) => { delete r.parameters.config.object.gap; }],
    ["numeric", (r) => { r.raw.instances[0].createCallMs = -1; }],
    ["instance", (r) => { r.raw.instances[0].index = 1; }],
    ["timing", (r) => { r.timing.measurementEnd = 70; }],
    ["timeOrigin", (r) => { r.environment.end.timeOrigin += 1; }],
    ["submission", (r) => { r.raw.instances[0].observedSubmittedAt = 18; }],
    ["intervals", (r) => { r.raw.intervalsMs.pop(); }],
    ["callback order", (r) => { r.raw.callbackTimestampsMs[1] = 48; }],
    ["derived", (r) => { r.derived.callbackIntervalsMs.sampleCount = 7; }],
    ["teardown count", (r) => { r.raw.teardown = []; }],
    ["completion", (r) => { r.raw.teardown[0].slotEmptyAfterDestroy = false; }],
    ["long task bounds", (r) => { r.raw.longTasks = [{ entryType: "longtask", name: "self", startTime: 0, duration: 49 }]; }],
    ["resource timing order", (r) => { r.raw.packageResources[0].responseEnd = 0.5; }],
    ["null versus zero", (r) => { r.derived.longTaskCount = 0; }],
  ];
  for (const [name, modify] of malformed) {
    const record = fixture();
    modify(record);
    const result = validateEvidence(record, normalizeConfig);
    assert.equal(result.valid, false, name);
    assert.ok(result.errors.length, name);
  }
});

function corroboratedFixture(timeOrigin) {
  const record = fixture(published, timeOrigin);
  record.raw.callbackClock = { observedAtMs: [50, 67, 84, 101, 118, 135, 153], timelineEndMs: 151 };
  return record;
}

test("comparison requires corroborated callback windows while legacy evidence remains readable", () => {
  const reference = checked(corroboratedFixture());
  const legacy = fixture(published, 1797000001000);
  const anomalous = fixture(published, 1797000002000);
  anomalous.raw.callbackTimestampsMs = anomalous.raw.callbackTimestampsMs.map((stamp) => stamp + 10000);
  const unavailable = corroboratedFixture(1797000003000);
  unavailable.raw.callbackClock.timelineEndMs = null;

  for (const [record, warningCount, reason] of [
    [legacy, 0, /Trial 2.*missing raw\.callbackClock/],
    [anomalous, 1, /Trial 2.*missing raw\.callbackClock/],
    [unavailable, 0, /Trial 2.*document timeline.*unavailable/],
  ]) {
    const original = JSON.stringify(record);
    const valid = checked(record);
    assert.equal(valid.completeness, "complete");
    assert.equal(valid.warnings.length, warningCount);
    assert.deepEqual(recomputeStatistics(record).callbackIntervalsMs, stat(6, 17));
    const comparison = compareTrials([reference, valid]);
    assert.equal(comparison.compatible, false);
    assert.match(comparison.issues.join(" "), reason);
    assert.equal(JSON.stringify(record), original);
  }
  assert.equal(compareTrials([reference, checked(corroboratedFixture(1797000004000))]).compatible, true);
});

test("comparison weights trials equally and rejects incompatible or duplicate observations", () => {
  const a = checked(corroboratedFixture());
  const b = corroboratedFixture(1797000001000);
  b.raw.callbackClock.observedAtMs = [50, 153];
  b.raw.callbackTimestampsMs = [49, 151];
  b.raw.intervalsMs = [102];
  b.derived.callbackIntervalsMs = stat(1, 102);
  const comparison = compareTrials([a, checked(b)]);
  assert.equal(comparison.compatible, true);
  assert.deepEqual(comparison.summary.callbackIntervalsMs, {
    trialsWithSamples: 2, medianOfTrialMedians: 59.5, medianOfTrialP95s: 59.5, medianOfTrialP99s: 59.5,
  });
  assert.equal(compareTrials([a, a]).compatible, false);
  const mismatches = [
    ["artifact", (r) => { r.artifact = fixture(phase5e).artifact; }],
    ["workload", (r) => { r.parameters.slotSizeCssPx = 128; }],
    ["workload", (r) => { r.parameters.config.playback.speed = 2; }],
    ["environment", (r) => { r.environment.end.reducedMotion = true; }],
    ["environment", (r) => { r.environment.start.userAgent = "SyntheticBrowser/2"; }],
    ["environment", (r) => { r.environment.end.viewportCssPx.width = 1024; }],
    ["environment", (r) => { r.raw.events.push({ at: 38, type: "blur", environment: { ...r.environment.start, focused: false } }); }],
    ["availability", (r) => { r.raw.longTasks = []; r.derived.longTaskCount = 0; }],
    ["partial", (r) => { r.outcome.status = "Interrupted"; }],
  ];
  for (const [reason, modify] of mismatches) {
    const record = structuredClone(b);
    modify(record);
    const rejected = compareTrials([a, checked(record)]);
    assert.equal(rejected.compatible, false);
    assert.match(rejected.issues.join(" "), new RegExp(reason));
  }
});

test("the local command validates and compares JSON files without writing to them", async () => {
  const directory = await mkdtemp(join(tmpdir(), "loadometry-measurement-"));
  try {
    const [first, second, legacy, malformed] = ["first.json", "second.json", "legacy.json", "malformed.json"].map((name) => join(directory, name));
    const input = JSON.stringify(fixture(published, 1797000002000));
    await writeFile(legacy, input);
    await writeFile(first, JSON.stringify(corroboratedFixture()));
    await writeFile(second, JSON.stringify(corroboratedFixture(1797000001000)));
    await writeFile(malformed, '{"recordVersion":2}');
    const script = fileURLToPath(new URL("./analyze.mjs", import.meta.url));
    const denyFetch = "--import=data:text/javascript,globalThis.fetch=()=>{throw Error('Unexpected network access')}";
    const run = (...args) => spawnSync(process.execPath, [denyFetch, script, ...args], { encoding: "utf8" });
    const valid = run("validate", legacy);
    assert.equal(valid.status, 0, valid.stderr);
    assert.equal(JSON.parse(valid.stdout).trials[0].statistics.callbackIntervalsMs.sampleCount, 6);
    const compare = run("compare", first, second);
    assert.equal(compare.status, 0, compare.stderr);
    assert.equal(JSON.parse(compare.stdout).comparison.trialCount, 2);
    const ineligible = run("compare", first, legacy);
    assert.equal(ineligible.status, 1, ineligible.stderr);
    const report = JSON.parse(ineligible.stdout);
    assert.equal(report.trials[1].valid, true);
    assert.equal(report.comparison.compatible, false);
    assert.match(report.comparison.issues.join(" "), /Trial 2.*missing raw\.callbackClock/);
    const invalid = run("compare", first, malformed);
    assert.equal(invalid.status, 1);
    assert.equal(JSON.parse(invalid.stdout).comparison.compatible, false);
    assert.equal(await readFile(legacy, "utf8"), input);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("the offline normalizer refuses missing or modified local ESM before import", async () => {
  const directory = await mkdtemp(join(tmpdir(), "loadometry-normalizer-"));
  try {
    const playground = join(directory, "examples/playground");
    const measurement = join(playground, "measurement");
    await mkdir(measurement, { recursive: true });
    const loader = join(measurement, "qualified-normalizer.mjs");
    await copyFile(new URL("./measurement/qualified-normalizer.mjs", import.meta.url), loader);
    await copyFile(new URL("./published-artifact.json", import.meta.url), join(playground, "published-artifact.json"));
    const { loadQualifiedNormalizer: load } = await import(pathToFileURL(loader));
    await assert.rejects(load(), /Verified Playground entry unavailable/);

    const vendor = join(directory, "target/playground/vendor");
    await mkdir(vendor, { recursive: true });
    await writeFile(join(vendor, "loadometry.js"), 'throw new Error("Modified ESM executed");');
    await assert.rejects(load(), /differs from the qualified ESM SHA-256/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
