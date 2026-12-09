// Application side of the D4 measurement page. It receives only createLoader
// from the trusted bootstrap and owns its own layout, interaction and timing.
const presets = ["block", "orbit", "helix", "crystal", "wave", "particle"];
const grid = document.getElementById("grid");
const items = document.getElementById("items");
const output = document.getElementById("count");
for (let i = 0; i < 200; i++) {
  const item = document.createElement("li");
  item.textContent = `Application row ${i}`;
  items.append(item);
}

let createLoader;
let mounted = [];
let interactions = [];
let clicks = 0;
document.getElementById("action").addEventListener("click", (event) => {
  const start = performance.now();
  clicks++;
  output.textContent = `${clicks}`;
  items.children[clicks % 200].classList.toggle("on");
  const record = { delay: start - event.timeStamp, handler: 0, next: 0 };
  record.handler = performance.now() - start;
  requestAnimationFrame(() => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => {
      record.next = performance.now() - event.timeStamp;
    };
    channel.port2.postMessage(0);
  });
  interactions.push(record);
});

function config(preset, options, index) {
  if (options.configs) return options.configs[index];
  if (preset === "wave" && options.still)
    return { preset, object: { amplitude: 0 } };
  if (preset === "particle" && options.particleCount)
    return { preset, object: { count: options.particleCount } };
  if (preset !== "block" && options.camera)
    return { preset, camera: { motion: { type: options.camera } } };
  return { preset };
}

function mount(options) {
  const { count, size = [48, 48], only, delayMs = 0 } = options;
  const list = [];
  if (options.lineBreak && grid.childElementCount) {
    const separator = document.createElement("div");
    separator.style.flexBasis = "100%";
    grid.append(separator);
  }
  for (let i = 0; i < count; i++) {
    const cycle = options.catalog ? presets.slice(2) : presets;
    const preset = options.configs?.[i].preset ?? only ?? cycle[i % cycle.length];
    const slot = document.createElement("div");
    slot.className = "slot";
    slot.style.width = `${size[0]}px`;
    slot.style.height = `${size[1]}px`;
    grid.append(slot);
    const entry = { preset, slot, requested: 0, submitted: 0, loader: null };
    const observer = new MutationObserver(() => {
      if (slot.firstChild && !entry.submitted) {
        entry.submitted = performance.now();
        observer.disconnect();
      }
    });
    observer.observe(slot, { childList: true });
    entry.observer = observer;
    list.push({ entry, preset, index: i });
  }
  for (const { entry, preset, index } of list) {
    entry.requested = performance.now();
    entry.loader = createLoader({
      container: entry.slot,
      config: config(preset, options, index),
      delayMs,
    });
    entry.loader.show();
    // pause() applies to the current request, so it follows show().
    if (options.paused) entry.loader.pause();
    mounted.push(entry);
  }
  return list.length;
}

async function ready(timeout = 10_000) {
  const start = performance.now();
  while (mounted.some((entry) => !entry.submitted)) {
    if (performance.now() - start > timeout) throw new Error("Not submitted");
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  return mounted.map((entry) => ({
    preset: entry.preset,
    firstSubmission: entry.submitted - entry.requested,
  }));
}

function destroyAll() {
  for (const entry of mounted) {
    entry.observer.disconnect();
    entry.loader.destroy();
    entry.slot.remove();
  }
  for (const node of [...grid.children]) node.remove();
  const states = mounted.map((entry) => ({
    state: entry.loader.getState().status,
    diagnostics: entry.loader.getDiagnostics(),
  }));
  mounted = [];
  return states;
}

async function measure(durationMs) {
  const intervals = [];
  const longTasks = [];
  const eventTimings = [];
  interactions = [];
  let observer;
  let events;
  try {
    observer = new PerformanceObserver((list) => {
      for (const entry of list.getEntries())
        longTasks.push([entry.startTime, entry.duration]);
    });
    observer.observe({ type: "longtask" });
  } catch {
    observer = undefined;
  }
  try {
    events = new PerformanceObserver((list) => {
      for (const entry of list.getEntries())
        if (entry.name === "click" || entry.name === "pointerdown")
          eventTimings.push([entry.name, entry.duration, entry.processingStart - entry.startTime]);
    });
    events.observe({ type: "event", durationThreshold: 16 });
  } catch {
    events = undefined;
  }
  const start = performance.now();
  await new Promise((resolve) => {
    let last;
    const tick = (time) => {
      if (last !== undefined) intervals.push(time - last);
      last = time;
      if (performance.now() - start < durationMs) requestAnimationFrame(tick);
      else resolve();
    };
    requestAnimationFrame(tick);
  });
  await new Promise((resolve) => setTimeout(resolve, 50));
  observer?.disconnect();
  events?.disconnect();
  return {
    elapsed: performance.now() - start,
    intervals,
    longTasks: observer ? longTasks : null,
    eventTimings: events ? eventTimings : null,
    interactions,
  };
}

function control(action, value) {
  for (const entry of mounted) {
    if (action === "pause") entry.loader.pause();
    else if (action === "resume") entry.loader.resume();
    else if (action === "hide") entry.loader.hide();
    else if (action === "show") entry.loader.show();
    else if (action === "size") {
      entry.slot.style.width = `${value[0]}px`;
      entry.slot.style.height = `${value[1]}px`;
    }
  }
  return mounted.map((entry) => entry.loader.getState());
}

function environment() {
  let adapter = null;
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    const info = gl?.getExtension("WEBGL_debug_renderer_info");
    adapter = info
      ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL)
      : gl?.getParameter(gl.RENDERER) ?? null;
  } catch {
    adapter = null;
  }
  return {
    userAgent: navigator.userAgent,
    hardwareConcurrency: navigator.hardwareConcurrency,
    devicePixelRatio,
    viewport: [innerWidth, innerHeight],
    crossOriginIsolated,
    adapter,
    timerProbe: (() => {
      const values = new Set();
      for (let i = 0; i < 2000; i++) values.add(performance.now() % 1);
      return values.size;
    })(),
  };
}

export function run(factory) {
  createLoader = factory;
  Object.defineProperty(globalThis, "d4", {
    value: Object.freeze({ mount, ready, destroyAll, measure, control, environment }),
  });
  document.documentElement.dataset.ready = "true";
}
