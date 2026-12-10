import { createLoader } from "loadometry";
import artifact from "../artifact.json";
import { $, addOptions, download, errorText, motionPreference, presets, title } from "./shared.js";

const fixture = document.body.dataset.fixture;
const log = [];
const loadId = `${performance.timeOrigin}-${Math.random().toString(36).slice(2)}`;
const stage = $("fixture-stage");
let handles = [];
let lastStates;
let wide = false;
let zero = false;
let frame;
let timer;

function states() {
  return handles.map(({ loader, preset }) => ({ preset, ...loader.getState() }));
}

function record(event, details = {}) {
  log.push({
    event, at: performance.now(), timestamp: new Date().toISOString(), loadId,
    reducedMotion: motionPreference.matches, visibility: document.visibilityState,
    focused: document.hasFocus(), devicePixelRatio, states: states(), ...details,
  });
  if (log.length > 300) log.shift();
  if ($("fixture-log")) $("fixture-log").textContent = JSON.stringify(log, null, 2);
}

function paint() {
  const current = states();
  const serialized = JSON.stringify(current);
  if (serialized === lastStates) return;
  lastStates = serialized;
  $("fixture-state").textContent = current.length ? current.map(({ status }) => status).join(" / ") : "Idle";
  record("state");
  if (fixture === "frame" && parent !== window) {
    parent.postMessage({ fixture: "loadometry-frame", state: current }, location.origin);
  }
}

function syncTimer() {
  clearInterval(timer);
  if (!document.hidden) {
    paint();
    timer = setInterval(paint, 100);
  }
}

function destroyAll() {
  for (const { loader, slot } of handles) {
    loader.destroy();
    record("destroy", { emptied: slot.childElementCount === 0, diagnostics: loader.getDiagnostics() });
  }
  stage.replaceChildren();
  handles = [];
}

function start(preset, delayMs = 0) {
  const slot = document.createElement("div");
  slot.className = "slot fixture-slot";
  if (fixture === "csp") {
    const cell = document.createElement("div");
    cell.className = "csp-cell";
    cell.append(slot, title(preset));
    stage.append(cell);
  } else {
    stage.append(slot);
  }
  const loader = createLoader({ container: slot, config: { preset }, delayMs });
  handles.push({ slot, loader, preset });
  loader.show();
  return { slot, loader };
}

function run(action) {
  try {
    action();
    paint();
  } catch (error) {
    destroyAll();
    paint();
    $("fixture-state").textContent = errorText(error);
    record("error", { message: errorText(error) });
  }
}

function resize() {
  const slot = handles.at(-1)?.slot;
  if (!slot?.isConnected) return;
  slot.style.width = zero ? "0px" : wide ? "240px" : "128px";
  slot.style.height = zero ? "0px" : wide ? "80px" : "128px";
  record("resize", { width: slot.clientWidth, height: slot.clientHeight });
}

function chosenDelay() {
  const delay = $("fixture-delay");
  if (!delay.value || !delay.validity.valid) throw new Error("Enter a whole delay from 0 to 60000 ms.");
  return delay.valueAsNumber;
}

if (fixture === "lifecycle") {
  const picker = $("fixture-preset");
  addOptions(picker, presets);
  $("start-fixture").onclick = () => run(() => {
    const delayMs = chosenDelay();
    destroyAll();
    start(picker.value, delayMs);
    resize();
    record("show", { delayMs });
  });
  $("resize-fixture").onclick = () => { wide = !wide; resize(); };
  $("zero-fixture").onclick = () => { zero = !zero; resize(); };
  $("remove-fixture").onclick = () => {
    handles.at(-1)?.slot.remove();
    record("remove-container");
  };
  $("repeat-fixture").onclick = () => run(() => {
    destroyAll();
    // Reuse one connected slot to exercise synchronous release every time.
    const slot = document.createElement("div");
    slot.className = "slot fixture-slot";
    stage.append(slot);
    for (let index = 0; index < 10; index++) {
      const loader = createLoader({ container: slot, config: { preset: picker.value } });
      handles = [{ loader, preset: picker.value, slot }];
      loader.show();
      loader.destroy();
      record("repeat-destroy", { index, emptied: slot.childElementCount === 0, diagnostics: loader.getDiagnostics() });
    }
  });
  $("mount-frame").onclick = () => run(() => {
    frame?.remove();
    frame = document.createElement("iframe");
    frame.title = "Loadometry iframe fixture";
    frame.src = `/fixtures/frame?delay=${chosenDelay()}`;
    $("frame-slot").append(frame);
    record("iframe-mounted", { url: frame.getAttribute("src") });
  });
  $("remove-frame").onclick = () => {
    frame?.remove();
    frame = undefined;
    record("iframe-removed");
  };
  addEventListener("message", (event) => {
    if (event.origin === location.origin && event.source === frame?.contentWindow &&
        event.data?.fixture === "loadometry-frame") record("iframe-state", { child: event.data.state });
  });
} else if (fixture === "csp") {
  $("start-fixture").onclick = () => run(() => {
    destroyAll();
    for (const preset of presets) start(preset);
  });
} else {
  run(() => start("orbit", Number(new URLSearchParams(location.search).get("delay") ?? 0)));
}

if ($("destroy-fixture")) $("destroy-fixture").onclick = () => run(destroyAll);
if ($("save-fixture")) $("save-fixture").onclick = () => download("loadometry-fixture.json", {
  recordVersion: 1, artifact, fixture, userAgent: navigator.userAgent,
  outcome: "observations-only", events: log,
  limitations: ["pageshow.persisted identifies a cache restoration. Public state and media preference alone do not establish the restored visual pose."],
});

addEventListener("pageshow", ({ persisted }) => {
  record("pageshow", { persisted, navigationType: performance.getEntriesByType("navigation")[0]?.type ?? null });
  syncTimer();
});
addEventListener("pagehide", ({ persisted }) => {
  clearInterval(timer);
  record("pagehide", { persisted });
  if (!persisted) destroyAll();
});
document.addEventListener("visibilitychange", () => {
  record("visibilitychange");
  syncTimer();
});
motionPreference.addEventListener("change", () => record("reduced-motion-change"));
document.addEventListener("securitypolicyviolation", (event) =>
  record("csp-violation", { directive: event.effectiveDirective, blocked: event.blockedURI }));
