import { cameraMotionDefaults, cameraPresets, normalized } from "./camera.mjs";
import { FORMAT, CompositionClock, compositionSampler } from "./camera-composition.mjs";
import { configurationFor, EASINGS } from "./config.mjs";

const defaultPath = "orbit-right";
const startCamera = { yaw: 20, pitch: 25, roll: 0, zoom: 0.72 };
const targetCamera = { yaw: 140, pitch: 44, roll: 24, zoom: 1 };
const angles = ["yaw", "pitch", "roll"];

function numberField(parent, name, label, min, max, step, value) {
  const wrapper = document.createElement("label");
  wrapper.textContent = label;
  const input = document.createElement("input");
  Object.assign(input, { type: "number", name, min, max, step, defaultValue: value, required: true });
  wrapper.append(input);
  parent.append(wrapper);
}

export function mountCameraComposition(section, studio) {
  const details = section.querySelector("details");
  const form = section.querySelector("form");
  const field = name => form.elements.namedItem(name);
  const previewNodes = [...section.querySelectorAll(".transition-stage .motion-box")];
  const axes = section.querySelector(".composition-axis");
  const status = section.querySelector(".transition-status");
  const output = Object.fromEntries([...section.querySelectorAll("[data-reading]")].map(node => [node.dataset.reading, node]));
  const media = matchMedia("(prefers-reduced-motion: reduce)");
  const clock = new CompositionClock();
  const scene = configurationFor("orbit");
  // The existing Studio paints both views with one object pose and skips its own track tick here.
  const renderConfig = { ...scene, object: { ...scene.object, enabled: false } };
  let group;
  let sample;
  let settings;
  let current;
  let transitionStart;
  let wantsPlay = true;
  let valid = true;
  let lastReadout = -Infinity;
  let lastLocked;

  for (const [side, title, defaults] of [["start", "Initial camera", startCamera], ["target", "Target camera", targetCamera]]) {
    const box = document.createElement("fieldset");
    const legend = document.createElement("legend");
    legend.textContent = title;
    box.append(legend);
    for (const key of angles) numberField(box, side + "-" + key, key[0].toUpperCase() + key.slice(1) + " (°)", -360, 360, 1, defaults[key]);
    numberField(box, side + "-zoom", "Zoom", 0.25, 1, 0.01, defaults.zoom);
    section.querySelector(".transition-states").append(box);
  }
  for (const axis of ["X", "Y", "Z"]) numberField(axes, "axis" + axis, "Axis " + axis, -1, 1, "any", 0);
  for (const [name, preset] of Object.entries(cameraPresets))
    field("path").add(new Option(name === "custom" ? "Custom Orbit Axis" : preset.label, name, name === defaultPath));
  for (const [value, label] of EASINGS) {
    field("easing").add(new Option(label, value, value === "sine"));
    field("motionEasing").add(new Option(label, value));
  }

  field("path").value = defaultPath;
  field("easing").value = "sine";

  const settingNames = ["path", "period", "rate", "phase", "motionEasing", "loop", "axisX", "axisY", "axisZ",
    "duration", "easing", ...["start", "target"].flatMap(side => [...angles, "zoom"].map(key => side + "-" + key))];
  const readNumber = name => field(name).valueAsNumber;
  const locked = time => !media.matches && transitionStart !== undefined && time >= transitionStart &&
    time < transitionStart + settings.transition.durationMs;

  function controls(time) {
    const lock = locked(time);
    const path = field("path").value;
    lastLocked = lock;
    for (const name of settingNames)
      field(name).disabled = lock || (name.startsWith("axis") && path !== "custom") || (name === "loop" && path === "swing");
    field("start").disabled = !valid || transitionStart !== undefined;
    field("replay").disabled = !valid || lock || transitionStart === undefined;
    field("pause").disabled = media.matches;
    field("pause").textContent = wantsPlay ? "Pause" : "Resume";
    field("scrub").disabled = media.matches;
    field("exportExperiment").disabled = !valid;
  }

  function statusText() {
    if (!valid) return "Enter values within the shown ranges and a nonzero custom axis.";
    if (media.matches) return "Reduce Motion is on. Showing the target camera at the configured initial periodic phase and object time zero.";
    return "Scrubbing pauses all tracks. Replay restarts the base transition while object and periodic phases stay on the shared timeline.";
  }

  function loadPath() {
    const path = field("path").value;
    const motion = cameraMotionDefaults(path);
    field("period").value = motion.duration;
    field("rate").value = motion.rate;
    field("phase").value = motion.phase;
    field("motionEasing").value = motion.easing;
    field("loop").value = motion.loop;
    ["X", "Y", "Z"].forEach((axis, index) => { field("axis" + axis).value = motion.axis[index]; });
    axes.hidden = path !== "custom";
  }

  function configure() {
    const preset = field("path").value;
    const relevant = settingNames.filter(name => !name.startsWith("axis") || preset === "custom");
    const axis = ["X", "Y", "Z"].map(name => readNumber("axis" + name));
    valid = relevant.every(name => field(name).validity.valid) && (preset !== "custom" || Math.hypot(...axis) >= 1e-8);
    if (!valid) {
      controls(clock.read(performance.now()));
      status.textContent = statusText();
      return;
    }
    const camera = side => ({
      orientation: Object.fromEntries(angles.map(key => [key, readNumber(side + "-" + key)])),
      zoom: readNumber(side + "-zoom"),
    });
    transitionStart = undefined;
    const periodic = cameraMotionDefaults(preset);
    Object.assign(periodic, {
      duration: readNumber("period"), rate: readNumber("rate"), phase: readNumber("phase"),
      easing: field("motionEasing").value, loop: preset === "swing" ? "ping-pong" : field("loop").value,
    });
    if (preset === "custom") periodic.axis = normalized(axis);
    settings = { object: scene.object, periodic, transition: {
      start: camera("start"), target: camera("target"), durationMs: readNumber("duration"), easing: field("easing").value,
    }};
    sample = compositionSampler(settings);
    redraw();
  }

  function readout(time) {
    const scrub = field("scrub");
    scrub.max = Math.max(Number(scrub.max), Math.ceil((time + 1000) / 8000) * 8000);
    scrub.value = Math.round(time);
    output.time.value = (time / 1000).toFixed(2) + " s";
    output.difference.value = current.difference.toFixed(2) + "°";
    output.progress.value = Math.round(current.progress * 100) + "%";
    output.phase.value = current.periodicPhase.toFixed(4);
    output.zoom.value = current.zoom.toFixed(3);
    for (const key of ["base", "world", "local"]) {
      const quaternion = current[key];
      output[key].value = "[" + quaternion.map(value => value.toFixed(3)).join(", ") + "] · " + Math.hypot(...quaternion).toFixed(6);
    }
  }

  function evaluate(now, force = false) {
    const time = clock.read(now);
    current = sample(time, transitionStart, media.matches);
    if (group) group.timeline.object = current.objectPhase;
    if (force || lastLocked !== locked(time) || now - lastReadout >= 100) {
      readout(time);
      lastReadout = now;
    }
    if (force || lastLocked !== locked(time)) controls(time);
  }

  function redraw() {
    evaluate(performance.now(), true);
    status.textContent = statusText();
    group?.refresh();
  }

  function updateClock(now) {
    if (group && wantsPlay && !media.matches && !document.hidden) clock.play(now);
    else clock.pause(now);
  }

  function start(replay) {
    const now = performance.now();
    const time = clock.read(now);
    if (!group || !valid || locked(time) || replay !== (transitionStart !== undefined)) return;
    transitionStart = time;
    wantsPlay = true;
    updateClock(now);
    redraw();
  }

  function close() {
    group?.destroy();
    group = undefined;
    clock.seek(0);
    field("scrub").max = 16000;
    transitionStart = undefined;
    wantsPlay = true;
  }

  function syncPanel() {
    if (!details.open) { close(); return; }
    if (group) return;
    group = studio.make(renderConfig, { active: () => clock.anchor !== undefined, advance: evaluate });
    previewNodes.forEach((node, index) => group.attach(node, () => ({ view: current.views[index], zoom: current.zoom })));
    updateClock(performance.now());
    redraw();
  }
  details.addEventListener("toggle", syncPanel);
  section.querySelector(".composition-close").addEventListener("click", () => {
    details.open = false;
    close();
    details.querySelector("summary").focus();
  });
  form.addEventListener("submit", event => { event.preventDefault(); start(false); });
  field("replay").addEventListener("click", () => start(true));
  field("pause").addEventListener("click", () => {
    wantsPlay = !wantsPlay;
    updateClock(performance.now());
    redraw();
  });
  field("resetExperiment").addEventListener("click", () => {
    transitionStart = undefined;
    clock.seek(0);
    field("scrub").max = 16000;
    wantsPlay = false;
    form.reset();
    field("path").value = defaultPath;
    field("easing").value = "sine";
    loadPath();
    details.dataset.previewSize = field("size").value;
    configure();
  });
  form.addEventListener("input", event => {
    const name = event.target.name;
    if (name === "scrub") {
      wantsPlay = false;
      clock.seek(readNumber("scrub"));
      redraw();
    } else if (name === "size") {
      details.dataset.previewSize = field("size").value;
    } else if (!locked(clock.read(performance.now()))) {
      if (name === "path") loadPath();
      configure();
    }
  });
  field("exportExperiment").addEventListener("click", () => {
    const json = JSON.stringify({
      format: FORMAT, preset: scene.preset,
      geometry: { count: scene.object.count, guides: scene.object.guides, amplitude: scene.object.amplitude },
      appearance: { material: scene.material, lighting: scene.lighting },
      objectMotion: settings.object, periodicCamera: settings.periodic, transition: settings.transition,
      composition: { world: "qMotion * qBase", local: "qBase * qMotion", view: "inverse of composed orientation" },
      conventions: {
        quaternionOrder: "x,y,z,w", baseRotation: "Rz(roll) Rx(pitch) Ry(yaw)",
        interpolation: "Shortest-path SLERP with near-identical NLERP; zoom lerp over eased progress",
        timeUnit: "ms", sampleTimeMs: media.matches ? 0 : clock.read(performance.now()),
        transitionStartMs: transitionStart ?? null, reducedMotion: media.matches,
        periodicPhase: "wrap(initialPhase + direction * timeSeconds * rate / cycleSeconds)",
        cycleSeconds: "duration for repeat; twice duration for ping-pong",
        reducedPose: "target base, initial periodic phase, initial object phase",
      },
    }, null, 2);
    const url = URL.createObjectURL(new Blob([json + "\n"], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "loadometry-camera-composition.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  function syncClock() {
    updateClock(performance.now());
    if (group) redraw();
  }
  media.addEventListener("change", syncClock);
  document.addEventListener("visibilitychange", syncClock);
  loadPath();
  configure();
  if (details.open) syncPanel();
  return () => {
    details.removeEventListener("toggle", syncPanel);
    media.removeEventListener("change", syncClock);
    document.removeEventListener("visibilitychange", syncClock);
    close();
  };
}
