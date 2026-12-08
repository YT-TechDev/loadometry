const entry = document.querySelector("#entry");
const finish = document.querySelector("#finish");
const result = document.querySelector("#result");
const peers = document.querySelector("#peers");
const probe = globalThis.loadometryProbe;
const marker = "[data-loadometry-svg]";
const expectedHash =
  "867f4ada6d0375e39273066a11ab5595401684fd61043ecda621fdc8bf535683";

for (let index = 0; index < 32; index++) {
  const slot = document.createElement("span");
  slot.className = "slot";
  peers.append(slot);
}
const slots = [...peers.children];
const inputs = [];
const dispatches = new WeakMap();
let completed = 0;
function recordInput(kind, event, value) {
  const handler = performance.now();
  result.textContent = value();
  const commit = performance.now();
  inputs.push({
    kind,
    trusted: event.isTrusted,
    eventTimestamp: event.timeStamp,
    dispatch: dispatches.get(event),
    handler,
    commit,
    value: result.textContent,
  });
}
function observeInput(type, target, callback) {
  window.addEventListener(
    type,
    (event) => {
      if (event.target === target) dispatches.set(event, performance.now());
    },
    { capture: true },
  );
  target.addEventListener(type, callback);
}
observeInput("input", entry, (event) =>
  recordInput("typing", event, () => `Typed: ${entry.value}`),
);
observeInput("click", finish, (event) =>
  recordInput(
    "button",
    event,
    () => `Completed ${++completed}: ${entry.value}`,
  ),
);

let backend;
let artifact;
let active = [];
let lastStart;
let latest = "initial";
let windowStart = 0;
let frames = [];
let frameId = 0;
let longTasks = [];
let observer;
const supported = PerformanceObserver.supportedEntryTypes ?? [];

async function evaluator() {
  const resource =
    probe.mode === "cost"
      ? "/performance-wasm.js"
      : "/dist/experiments/wasm.js";
  probe.mark("evaluatorJsStart");
  const { compile, bind } = await import(resource);
  probe.mark("evaluatorJsEnd");
  probe.mark("wasmWorkStart");
  const { module, sha256, bytes, fetchMs, digestMs, compileMs } = await compile(
    "/wasm/ordinary.wasm",
  );
  probe.mark("wasmWorkEnd");
  if (sha256 !== expectedHash || bytes !== 11803)
    throw new Error("Wrong compilation bytes");
  probe.mark("instantiateStart");
  const instance = await WebAssembly.instantiate(module);
  probe.mark("instantiateEnd");
  const bound = bind(instance);
  probe.mark("bindEnd");
  artifact = {
    sha256,
    bytes,
    fetchMs,
    digestMs,
    compileMs,
    memoryBytes: bound.wasm.memory.buffer.byteLength,
  };
  return bound.evaluate;
}

function mounts() {
  return peers.querySelectorAll(marker).length;
}

function destroy() {
  for (const { host } of active) host.destroy();
  active = [];
}

function counters() {
  return {
    at: performance.now(),
    mountedShells: mounts(),
    closedShells: [...peers.querySelectorAll(marker)].filter(
      (node) => node.shadowRoot === null,
    ).length,
    reqs: active.filter(({ request }) => request).length,
    documentVisibility: document.visibilityState,
    reducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches,
    sharedWasmMemoryBytes: artifact?.memoryBytes ?? 0,
    ...probe.ledger(),
  };
}

function resources() {
  return performance.getEntriesByType("resource").map((resource) => ({
    path: new URL(resource.name).pathname,
    initiator: resource.initiatorType,
    start: resource.startTime,
    end: resource.responseEnd,
    encoded: resource.encodedBodySize,
    decoded: resource.decodedBodySize,
    transfer: resource.transferSize,
    protocol: resource.nextHopProtocol,
  }));
}

function startFrame() {
  frameId = requestAnimationFrame((timestamp) => {
    frames.push([timestamp, performance.now()]);
    startFrame();
  });
}

function beginWindow() {
  inputs.length = 0;
  frames = [];
  longTasks = [];
  windowStart = performance.now();
  if (supported.includes("longtask")) {
    observer = new PerformanceObserver((list) => {
      for (const item of list.getEntries()) {
        longTasks.push([item.startTime, item.duration]);
      }
    });
    observer.observe({ type: "longtask" });
  }
  probe.begin();
  startFrame();
  return windowStart;
}

function endWindow() {
  const end = performance.now();
  cancelAnimationFrame(frameId);
  if (observer) {
    for (const item of observer.takeRecords())
      longTasks.push([item.startTime, item.duration]);
    observer.disconnect();
    observer = undefined;
  }
  return {
    start: windowStart,
    end,
    frames,
    inputs: inputs.slice(),
    longTasks: supported.includes("longtask") ? longTasks : null,
    ...probe.end(),
  };
}

export async function run(integration) {
  async function start(kind, count, delay, preserveBoot = false) {
    destroy();
    peers.style.display = "";
    entry.value = "";
    result.textContent = "";
    completed = 0;
    if (!preserveBoot) probe.resetMarks();
    const reuse = Boolean(backend);
    probe.mark("requestAccepted");
    latest = "starting";
    if (count) {
      backend ??= evaluator();
      const evaluate = await backend;
      probe.mark("hostRequestsStart");
      for (let index = 0; index < count; index++) {
        const motion = {
          h: 0.5,
          g: kind === "static" ? 0 : 0.75,
          duration: 1_500_000,
          curve: index % 2 === 0 ? "Linear" : "EaseInOutSine",
        };
        const host = integration.mount(slots[index], motion, evaluate, delay);
        const request = kind === "inactive" ? undefined : host.show();
        if (kind !== "inactive" && !request)
          throw new Error("Host refused request");
        active.push({ host, request });
      }
      probe.mark("hostRequestsEnd");
    }
    lastStart = {
      kind,
      count,
      delay,
      reuse,
      compilation: count && !reuse ? artifact : null,
    };
    latest = "ready";
  }
  const startup = () => ({
    ...lastStart,
    marks: probe.marks(),
    artifact: artifact && { bytes: artifact.bytes, sha256: artifact.sha256 },
    mounts: mounts(),
    faults: active.flatMap(({ request }) =>
      (request?.diagnostics() ?? []).map(({ category, stage }) => ({
        category,
        stage,
      })),
    ),
    resources: resources(),
  });
  const environment = () => {
    let previous = performance.now();
    const increments = [];
    for (let i = 0; i < 30_000 && increments.length < 32; i++) {
      const next = performance.now();
      if (next > previous) increments.push(next - previous);
      previous = next;
    }
    const rect = slots[0].getBoundingClientRect();
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl");
    const debug = gl?.getExtension("WEBGL_debug_renderer_info");
    const gpu = gl && {
      vendor: gl.getParameter(debug ? debug.UNMASKED_VENDOR_WEBGL : gl.VENDOR),
      renderer: gl.getParameter(
        debug ? debug.UNMASKED_RENDERER_WEBGL : gl.RENDERER,
      ),
    };
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return {
      userAgent: navigator.userAgent,
      timeOrigin: performance.timeOrigin,
      timerIncrements: increments,
      sizes: [rect.width, rect.height],
      viewport: [innerWidth, innerHeight],
      dpr: devicePixelRatio,
      visible: document.visibilityState,
      supported,
      gpu,
      hardwareConcurrency: navigator.hardwareConcurrency,
      secureContext: isSecureContext,
      forcedColors: matchMedia("(forced-colors: active)").matches,
    };
  };
  const pause = (paused) => {
    for (const { request } of active) request?.pause(paused);
  };
  const hide = (hidden) => {
    peers.style.display = hidden ? "none" : "";
  };
  globalThis.loadometryPerformance = {
    start,
    startup,
    beginWindow,
    endWindow,
    destroy,
    pause,
    hide,
    counters,
    environment,
    status: () => latest,
    clearResult: () => {
      result.textContent = "";
    },
    inputLog: () => inputs.slice(),
  };
  const query = new URLSearchParams(location.search);
  if (query.has("auto")) {
    await start(
      query.get("auto"),
      Number(query.get("n")),
      Number(query.get("delay")),
      true,
    );
  }
  if (!query.has("manual")) return;
  document.querySelector("#manual").hidden = false;
  const state = document.querySelector("#state");
  let paused = false;
  let hidden = false;
  if (query.has("auto")) beginWindow();
  document.querySelector("#start").addEventListener("click", async () => {
    const [kind, count] = document.querySelector("#workload").value.split(":");
    state.textContent = "Starting";
    endWindow();
    paused = hidden = false;
    try {
      await start(kind, Number(count), 80);
      beginWindow();
      state.textContent = `${kind}, ${count} slots`;
    } catch (error) {
      state.textContent = String(error);
    }
  });
  document.querySelector("#pause").onclick = () => {
    paused = !paused;
    pause(paused);
  };
  document.querySelector("#conceal").onclick = () => {
    hidden = !hidden;
    hide(hidden);
  };
  document.querySelector("#destroy").onclick = destroy;
  document.querySelector("#export").onclick = () => {
    const blob = new Blob(
      [
        JSON.stringify(
          {
            startup: startup(),
            window: endWindow(),
            environment: environment(),
            ownership: counters(),
          },
          null,
          2,
        ),
      ],
      { type: "application/json" },
    );
    const url = URL.createObjectURL(blob);
    const link = Object.assign(document.createElement("a"), {
      href: url,
      download: "loadometry-q22-device.json",
    });
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
}
