import { createLoader, normalizeConfig, type Loader, type LoaderState,
  type LoaderDiagnostics, type NormalizedMotionConfig } from "loadometry";
import { $, addOptions, artifact, download, errorText, motionPreference, presets } from "./shared.js";

const entryUrl = new URL("/vendor/loadometry.js", location.href).href;
const number = (id: string, type: typeof HTMLInputElement | typeof HTMLSelectElement) =>
  Number($<HTMLInputElement | HTMLSelectElement>(id, type).value);

interface Parameters {
  config: NormalizedMotionConfig;
  count: number;
  slotSizeCssPx: number;
  delayMs: number;
  warmupMs: number;
  durationMs: number;
  submissionTimeoutMs: number;
}

interface Instance {
  index: number;
  createCallMs: number;
  showRequestedAt: number;
  showCallMs?: number;
  observedSubmittedAt: number | null;
  states: (LoaderState & { observedAt: number })[];
}

interface Teardown {
  before: LoaderState;
  destroyCallMs: number;
  after: LoaderState;
  slotEmptyAfterDestroy: boolean;
  diagnostics: LoaderDiagnostics;
}

type Environment = ReturnType<typeof environment>;
type Outcome = "Complete" | "Interrupted" | "Stopped" | "Failed" | "Timed out";

interface Run {
  parameters: Parameters;
  raw: {
    callbackTimestampsMs: number[];
    intervalsMs: number[];
    instances: Instance[];
    events: { type: string; at: number; environment: Environment }[];
    longTasks: PerformanceEntry[] | null;
  };
  skipped: string[];
  environment: Environment;
  startedAt: number;
  handles: { loader: Loader; slot: HTMLDivElement; instance: Instance }[];
  allSubmitted?: number;
  measureStart?: number;
  measureEnd?: number;
  deadline?: number;
  frame?: number;
  observer?: PerformanceObserver;
}

interface MeasurementRecord {
  recordVersion: 1;
  artifact: typeof artifact;
  parameters: Parameters;
  environment: { start: Environment; end: Environment };
  timing: Record<"start" | "allSubmitted" | "measurementStart" | "measurementEnd" | "end", number | null>;
  raw: Omit<Run["raw"], "longTasks"> & { longTasks: unknown[] | null; teardown: Teardown[]; packageResources: unknown[] };
  derived: {
    callbackIntervalsMs: ReturnType<typeof stats>;
    observedSubmissionMs: ReturnType<typeof stats>;
    longTaskCount: number | null;
    actualWarmupMs: number | null;
    actualMeasurementMs: number | null;
    destroyedCount: number;
  };
  outcome: { status: Outcome; detail: string };
  skipped: string[];
  limitations: string[];
}

let active: Run | undefined;
let latest: MeasurementRecord | undefined;

function environment() {
  const agentData = "userAgentData" in navigator ? navigator.userAgentData : undefined;
  const userAgentData: unknown = agentData && typeof agentData === "object" &&
    "toJSON" in agentData && typeof agentData.toJSON === "function" ? agentData.toJSON() : null;
  const deviceMemory = "deviceMemory" in navigator ? navigator.deviceMemory : undefined;
  const viewport = window.visualViewport;
  return {
    timestamp: new Date().toISOString(),
    timeOrigin: performance.timeOrigin,
    userAgent: navigator.userAgent,
    userAgentData: userAgentData ?? null,
    language: navigator.language,
    viewportCssPx: { width: innerWidth, height: innerHeight },
    visualViewport: viewport ? {
      width: viewport.width, height: viewport.height, scale: viewport.scale,
    } : null,
    devicePixelRatio,
    reducedMotion: motionPreference.matches,
    forcedColors: matchMedia("(forced-colors: active)").matches,
    visibility: document.visibilityState,
    focused: document.hasFocus(),
    hardwareConcurrencyHint: navigator.hardwareConcurrency ?? null,
    deviceMemoryGiBHint: typeof deviceMemory === "number" ? deviceMemory : null,
  };
}

function stats(samples: readonly number[]) {
  if (!samples.length) return { sampleCount: 0, median: null, p95: null, p99: null };
  const sorted = [...samples].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const nearestRank = (p: number) => sorted[Math.ceil(p * sorted.length) - 1];
  return {
    sampleCount: sorted.length,
    median: sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2,
    p95: nearestRank(0.95),
    p99: nearestRank(0.99),
  };
}

function stage(label: string) { $("run-status").textContent = label; }

function stop(outcome: Outcome, detail: string) {
  const run = active;
  if (!run) return;
  active = undefined;
  const endedAt = performance.now();
  if (run.frame !== undefined) cancelAnimationFrame(run.frame);
  clearTimeout(run.deadline);
  if (run.observer) {
    run.raw.longTasks?.push(...run.observer.takeRecords());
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

  const { raw, parameters, skipped, allSubmitted, measureStart } = run;
  const longTasks: unknown[] | null = raw.longTasks?.filter(({ startTime, duration }) =>
    measureStart !== undefined && startTime < endedAt && startTime + duration > measureStart)
    .map((entry) => entry.toJSON()) ?? null;
  const packageResources: unknown[] = performance.getEntriesByName(entryUrl, "resource").map((entry) => entry.toJSON());
  if (!packageResources.length) skipped.push("Resource Timing entry unavailable for the package module.");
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
    raw: { ...raw, longTasks, teardown, packageResources }, derived: {
      callbackIntervalsMs, observedSubmissionMs, longTaskCount: longTasks?.length ?? null,
      actualWarmupMs: measureStart === undefined || allSubmitted === undefined ? null : measureStart - allSubmitted,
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
  const ms = (value: number | null) => value === null ? "Unavailable" : `${value.toFixed(2)} ms`;
  const rows: [string, number | string][] = [
    ["Callback samples", callbackIntervalsMs.sampleCount],
    ["Median interval", ms(callbackIntervalsMs.median)],
    ["p95 interval", ms(callbackIntervalsMs.p95)],
    ["p99 interval", ms(callbackIntervalsMs.p99)],
    ["Median observed submission", ms(observedSubmissionMs.median)],
    ["Long tasks", longTasks?.length ?? "Unavailable"],
  ];
  for (const [label, value] of rows) {
    const term = document.createElement("dt");
    const definition = document.createElement("dd");
    term.textContent = label;
    definition.textContent = String(value);
    metrics.append(term, definition);
  }
  $("parameters", HTMLFieldSetElement).disabled = false;
  $("start", HTMLButtonElement).disabled = false;
  $("stop", HTMLButtonElement).disabled = true;
  $("save", HTMLButtonElement).disabled = false;
}

function sample(run: Run, stamp: number) {
  // Use one clock for window boundaries and the rAF timestamp only for cadence.
  const observedAt = performance.now();
  if (run.allSubmitted === undefined) {
    for (const { loader, instance } of run.handles) {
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
    const previous = stamps.at(-1);
    if (previous !== undefined) run.raw.intervalsMs.push(stamp - previous);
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

$("workload", HTMLFormElement).onsubmit = (event) => {
  event.preventDefault();
  if (active || document.hidden) return;
  let config: NormalizedMotionConfig;
  try {
    const text = $("work-config", HTMLTextAreaElement).value.trim();
    const input: unknown = text ? JSON.parse(text) : { preset: $("measure-preset", HTMLSelectElement).value };
    config = normalizeConfig(input);
  } catch (error) {
    stage("Invalid configuration");
    $("summary").textContent = errorText(error);
    return;
  }

  const delayMs = number("measure-delay", HTMLInputElement);
  const parameters: Parameters = {
    config, count: number("count", HTMLSelectElement), slotSizeCssPx: number("work-size", HTMLSelectElement),
    delayMs, warmupMs: number("warmup", HTMLInputElement), durationMs: number("duration", HTMLInputElement),
    submissionTimeoutMs: delayMs + 10000,
  };
  const raw: Run["raw"] = { callbackTimestampsMs: [], intervalsMs: [], instances: [], events: [], longTasks: null };
  const run: Run = { parameters, raw, skipped: [], environment: environment(), startedAt: performance.now(), handles: [] };
  latest = undefined;
  active = run;
  $("parameters", HTMLFieldSetElement).disabled = true;
  $("start", HTMLButtonElement).disabled = true;
  $("save", HTMLButtonElement).disabled = true;
  $("stop", HTMLButtonElement).disabled = false;
  $("metrics").hidden = true;
  stage("Initializing");
  $("summary").textContent = `Waiting for ${parameters.count} loader(s) to submit.`;

  if (globalThis.PerformanceObserver?.supportedEntryTypes?.includes("longtask")) {
    try {
      run.observer = new PerformanceObserver((list) => raw.longTasks?.push(...list.getEntries()));
      run.observer.observe({ type: "longtask" });
      raw.longTasks = [];
    } catch (error) {
      run.observer?.disconnect();
      run.observer = undefined;
      run.skipped.push(`Long Tasks observer unavailable: ${errorText(error)}`);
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
      const showRequestedAt = performance.now();
      const instance: Instance = { index, createCallMs, showRequestedAt, observedSubmittedAt: null, states: [] };
      run.handles.push({ loader, slot, instance });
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

function environmentChanged(event: { type: string }) {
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
addOptions($("measure-preset", HTMLSelectElement), presets);
environmentChanged({ type: "load" });
