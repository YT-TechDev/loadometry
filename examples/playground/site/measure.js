import { createLoader, normalizeConfig } from "loadometry";
import artifact from "../artifact.json";
import { $, addOptions, download, errorText, motionPreference, presets } from "./shared.js";

const entryUrl = new URL("/vendor/loadometry.js", location.href).href;
const number = (id) => Number($(id).value);
let active;
let latest;

function environment() {
  return {
    timestamp: new Date().toISOString(),
    timeOrigin: performance.timeOrigin,
    userAgent: navigator.userAgent,
    userAgentData: navigator.userAgentData?.toJSON?.() ?? null,
    language: navigator.language,
    viewportCssPx: { width: innerWidth, height: innerHeight },
    visualViewport: window.visualViewport ? {
      width: visualViewport.width, height: visualViewport.height, scale: visualViewport.scale,
    } : null,
    devicePixelRatio,
    reducedMotion: motionPreference.matches,
    forcedColors: matchMedia("(forced-colors: active)").matches,
    visibility: document.visibilityState,
    focused: document.hasFocus(),
    hardwareConcurrencyHint: navigator.hardwareConcurrency ?? null,
    deviceMemoryGiBHint: navigator.deviceMemory ?? null,
  };
}

function stats(samples) {
  if (!samples.length) return { sampleCount: 0, median: null, p95: null, p99: null };
  const sorted = [...samples].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const nearestRank = (p) => sorted[Math.ceil(p * sorted.length) - 1];
  return {
    sampleCount: sorted.length,
    median: sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2,
    p95: nearestRank(0.95),
    p99: nearestRank(0.99),
  };
}

function stage(label) { $("run-status").textContent = label; }

function stop(outcome, detail) {
  const run = active;
  if (!run) return;
  active = undefined;
  const endedAt = performance.now();
  cancelAnimationFrame(run.frame);
  clearTimeout(run.deadline);
  if (run.observer) {
    run.consumeTasks(run.observer.takeRecords());
    run.observer.disconnect();
  }
  const beforeTeardown = environment();
  const teardown = run.handles.map(({ loader, slot }) => {
    const before = loader.getState();
    const startedAt = performance.now();
    loader.destroy();
    const destroyCallMs = performance.now() - startedAt;
    return { before, destroyCallMs, after: loader.getState(),
      slotEmptyAfterDestroy: slot.childElementCount === 0, diagnostics: loader.getDiagnostics() };
  });
  $("work-slots").replaceChildren();

  const { raw, parameters, skipped } = run;
  raw.longTasks = raw.longTasks?.filter(({ startTime, duration }) =>
    run.measureStart !== undefined && startTime < endedAt && startTime + duration > run.measureStart) ?? null;
  raw.teardown = teardown;
  raw.packageResources = performance.getEntriesByName(entryUrl, "resource").map((entry) => entry.toJSON());
  if (!raw.packageResources.length) skipped.push("Resource Timing entry unavailable for the package module.");
  if (!raw.intervalsMs.length) skipped.push("No measurement-window callback intervals collected.");
  if (raw.instances.some((instance) => instance.observedSubmittedAt === null) ||
      raw.instances.length !== parameters.count) skipped.push("Submission was not observed for every requested instance.");

  const callbackIntervalsMs = stats(raw.intervalsMs);
  const observedSubmissionMs = stats(raw.instances.flatMap((item) =>
    item.observedSubmittedAt === null ? [] : [item.observedSubmittedAt - item.showRequestedAt]));
  latest = {
    recordVersion: 1, artifact, parameters, environment: { start: run.environment, end: beforeTeardown },
    timing: { start: run.startedAt, allSubmitted: run.allSubmitted ?? null,
      measurementStart: run.measureStart ?? null, measurementEnd: run.measureEnd ?? null, end: endedAt },
    raw, derived: {
      callbackIntervalsMs, observedSubmissionMs, longTaskCount: raw.longTasks?.length ?? null,
      actualWarmupMs: run.measureStart === undefined ? null : run.measureStart - run.allSubmitted,
      actualMeasurementMs: run.measureStart === undefined ? null : (run.measureEnd ?? endedAt) - run.measureStart,
      destroyedCount: teardown.filter((row) => row.after.status === "destroyed" && row.slotEmptyAfterDestroy).length,
    },
    outcome: { status: outcome, detail }, skipped,
    limitations: [
      "rAF timestamps describe browser callback scheduling. No rendered or displayed frame measurement.",
      "Submission latency is sampled by rAF and includes observation delay, configured delay and initialization. Create and destroy times are synchronous call durations.",
      "Long Tasks cover the page and may overlap measurement boundaries. Resource Timing fields may be restricted or zero; zero transfer size alone does not establish a cold or warm run.",
      "Polls, the observer and the page add overhead. Off-screen slots may be treated differently by the browser.",
      "CPU, GPU, memory usage, physical hardware and screen refresh are unmeasured. Hardware values are browser hints.",
      "These observations do not qualify production, release or a supported instance count.",
    ],
  };
  stage(outcome);
  $("summary").textContent = detail;
  const metrics = $("metrics");
  metrics.replaceChildren();
  metrics.hidden = false;
  const ms = (value) => value === null ? "Unavailable" : `${value.toFixed(2)} ms`;
  for (const [label, value] of [
    ["Callback samples", callbackIntervalsMs.sampleCount],
    ["Median interval", ms(callbackIntervalsMs.median)],
    ["p95 interval", ms(callbackIntervalsMs.p95)],
    ["p99 interval", ms(callbackIntervalsMs.p99)],
    ["Median observed submission", ms(observedSubmissionMs.median)],
    ["Long tasks", raw.longTasks?.length ?? "Unavailable"],
  ]) {
    const term = document.createElement("dt");
    const definition = document.createElement("dd");
    term.textContent = label;
    definition.textContent = value;
    metrics.append(term, definition);
  }
  $("parameters").disabled = false;
  $("start").disabled = false;
  $("stop").disabled = true;
  $("save").disabled = false;
}

function sample(run, stamp) {
  // Use one clock for window boundaries and the rAF timestamp only for cadence.
  const observedAt = performance.now();
  if (run.allSubmitted === undefined) {
    for (const [index, { loader }] of run.handles.entries()) {
      const instance = run.raw.instances[index];
      if (instance.observedSubmittedAt !== null) continue;
      const state = loader.getState();
      if (instance.states.at(-1)?.status !== state.status) instance.states.push({ ...state, observedAt });
      if (state.status === "submitted") instance.observedSubmittedAt = observedAt;
      if (state.status === "failed" || state.status === "destroyed") {
        stop("Failed", state.error ? `${state.error.code} · ${state.error.message}` : state.status);
        return;
      }
    }
    if (run.raw.instances.every((item) => item.observedSubmittedAt !== null)) {
      clearTimeout(run.deadline);
      run.allSubmitted = observedAt;
      stage("Warming up");
      $("summary").textContent = `All ${run.parameters.count} loaders submitted. Warming up for ${run.parameters.warmupMs} ms.`;
    }
  }
  if (run.measureStart === undefined && run.allSubmitted !== undefined &&
      observedAt - run.allSubmitted >= run.parameters.warmupMs) {
    run.measureStart = observedAt;
    stage("Measuring");
    $("summary").textContent = `Collecting browser callback samples for ${run.parameters.durationMs} ms.`;
  }
  if (run.measureStart !== undefined) {
    const stamps = run.raw.callbackTimestampsMs;
    if (stamps.length) run.raw.intervalsMs.push(stamp - stamps.at(-1));
    stamps.push(stamp);
    if (observedAt - run.measureStart >= run.parameters.durationMs) {
      run.measureEnd = observedAt;
      const valid = run.handles.every(({ loader }) => loader.getState().status === "submitted");
      stop(valid ? "Complete" : "Interrupted",
        valid ? "Measurement finished and the workload was destroyed." : "A loader left submitted state before the run ended.");
      return;
    }
  }
  run.frame = requestAnimationFrame((next) => sample(run, next));
}

$("workload").onsubmit = (event) => {
  event.preventDefault();
  if (active || document.hidden) return;
  let config;
  try {
    const text = $("work-config").value.trim();
    config = normalizeConfig(text ? JSON.parse(text) : { preset: $("measure-preset").value });
  } catch (error) {
    stage("Invalid configuration");
    $("summary").textContent = errorText(error);
    return;
  }

  const parameters = { config, count: number("count"), slotSizeCssPx: number("work-size"),
    delayMs: number("measure-delay"), warmupMs: number("warmup"), durationMs: number("duration"),
    submissionTimeoutMs: number("measure-delay") + 10000 };
  const raw = { callbackTimestampsMs: [], intervalsMs: [], instances: [], events: [], longTasks: null };
  const run = { parameters, raw, skipped: [], environment: environment(), startedAt: performance.now(), handles: [] };
  latest = undefined;
  active = run;
  $("parameters").disabled = true;
  $("start").disabled = true;
  $("save").disabled = true;
  $("stop").disabled = false;
  $("metrics").hidden = true;
  stage("Initializing");
  $("summary").textContent = `Waiting for ${parameters.count} loader(s) to submit.`;

  if (globalThis.PerformanceObserver?.supportedEntryTypes?.includes("longtask")) {
    try {
      run.consumeTasks = (entries) => {
        for (const entry of entries) raw.longTasks.push(entry.toJSON());
      };
      run.observer = new PerformanceObserver((list) => run.consumeTasks(list.getEntries()));
      run.observer.observe({ type: "longtask" });
      raw.longTasks = [];
    } catch (error) {
      run.observer?.disconnect();
      run.observer = undefined;
      run.skipped.push(`Long Tasks observer unavailable: ${error.message}`);
    }
  } else {
    run.skipped.push("Long Tasks API unavailable.");
  }

  try {
    for (let index = 0; index < parameters.count; index++) {
      const slot = document.createElement("div");
      slot.className = "slot work-slot";
      slot.style.width = `${parameters.slotSizeCssPx}px`;
      slot.style.height = slot.style.width;
      $("work-slots").append(slot);
      const start = performance.now();
      const loader = createLoader({ container: slot, config, delayMs: parameters.delayMs });
      const createCallMs = performance.now() - start;
      run.handles.push({ loader, slot });
      const showRequestedAt = performance.now();
      const instance = { index, createCallMs, showRequestedAt, observedSubmittedAt: null, states: [] };
      raw.instances.push(instance);
      loader.show();
      instance.showCallMs = performance.now() - showRequestedAt;
    }
    run.deadline = setTimeout(() => stop("Timed out", "Submission was not observed before the timeout."), parameters.submissionTimeoutMs);
    run.frame = requestAnimationFrame((stamp) => sample(run, stamp));
  } catch (error) {
    stop("Failed", errorText(error));
  }
};

function environmentChanged(event) {
  const current = environment();
  $("environment").textContent = JSON.stringify({ artifact, ...current }, null, 2);
  active?.raw.events.push({ type: event.type, at: performance.now(), environment: current });
  if (document.hidden || event.type === "pagehide") stop("Interrupted", "Page hidden or left. The workload was destroyed.");
}

for (const event of ["pageshow", "pagehide", "focus", "blur", "resize"]) addEventListener(event, environmentChanged);
document.addEventListener("visibilitychange", environmentChanged);
motionPreference.addEventListener("change", environmentChanged);
$("stop").onclick = () => stop("Stopped", "Stopped manually. The workload was destroyed.");
$("save").onclick = () => { if (latest) download("loadometry-measurement.json", latest); };
addOptions($("measure-preset"), presets);
environmentChanged({ type: "load" });
