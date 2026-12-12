import { ease } from "./camera.mjs";
import { FORMAT, displayAngles, transitionSampler } from "./camera-transition.mjs";
import { configurationFor, EASINGS } from "./config.mjs";

const defaults = {
  start: { orientation: { yaw: 20, pitch: 25, roll: 0 }, zoom: 0.72 },
  target: { orientation: { yaw: 140, pitch: 44, roll: 24 }, zoom: 1 },
};
const axes = [["yaw", "Yaw (°)"], ["pitch", "Pitch (°)"], ["roll", "Roll (°)"]];
const point = (progress, u) => [8 + progress * 104, 56 - u * 48];

export function mountCameraTransition(section, studio) {
  const details = section.querySelector("details");
  const form = section.querySelector("form");
  const field = name => form.elements.namedItem(name);
  const views = [...section.querySelectorAll(".transition-stage .motion-box")];
  const curve = section.querySelector(".transition-curve-line");
  const marker = section.querySelector(".transition-curve circle");
  const preference = matchMedia("(prefers-reduced-motion: reduce)");
  const status = section.querySelector(".transition-status");
  const progress = section.querySelector(".transition-progress");
  const camera = section.querySelector(".transition-camera");
  const scrollSize = field("size");
  const scrub = field("scrub");
  const orientationInputs = [];
  let group;
  let settings;
  let sample;
  let targetSample;
  let current;
  let immediate;
  let startedAt;

  for (const [id, title] of [["start", "Initial camera"], ["target", "Target camera"]]) {
    const box = document.createElement("fieldset");
    const legend = document.createElement("legend");
    legend.textContent = title;
    box.append(legend);
    for (const [key, label, min, max, step, value] of [
      ...axes.map(([key, label]) => [key, label, -360, 360, 1, defaults[id].orientation[key]]),
      ["zoom", "Zoom", 0.25, 1, 0.01, defaults[id].zoom],
    ]) {
      const wrapper = document.createElement("label");
      wrapper.textContent = label;
      const input = document.createElement("input");
      Object.assign(input, { type: "number", name: id + "-" + key, min, max, step, required: true });
      input.defaultValue = value;
      wrapper.append(input);
      box.append(wrapper);
      orientationInputs.push(input);
    }
    section.querySelector(".transition-states").append(box);
  }
  const easing = field("easing");
  for (const [id, name] of EASINGS) {
    const option = new Option(name, id, id === "sine");
    easing.add(option);
  }
  easing.value = "sine";
  const active = () => startedAt !== undefined;

  function readSettings() {
    const read = id => ({
      orientation: Object.fromEntries(axes.map(([key]) => [key, field(id + "-" + key).valueAsNumber])),
      zoom: field(id + "-zoom").valueAsNumber,
    });
    return { start: read("start"), target: read("target"), durationMs: field("duration").valueAsNumber, easing: easing.value };
  }

  function updateControls(message) {
    const valid = [...orientationInputs, field("duration")].every(input => input.validity.valid);
    for (const input of [...orientationInputs, field("duration"), easing]) input.disabled = active();
    for (const name of ["start", "replay", "scrub", "exportExperiment"]) field(name).disabled = active() || !valid;
    if (message !== undefined) status.textContent = message;
    return valid;
  }

  function showSample(elapsed, cut) {
    current = sample(elapsed);
    immediate = cut ? targetSample : current;
    scrub.value = Math.round(current.progress * 1000);
    progress.value = Math.round(current.progress * 100) + "% · " +
      Math.round(current.progress * settings.durationMs) + " / " + settings.durationMs + " ms";
    const angles = displayAngles(current.quaternion);
    camera.value = axes.map(([key]) => key[0].toUpperCase() + key.slice(1) + " " + angles[key].toFixed(1) + "°")
      .join(" · ") + " · Zoom " + current.zoom.toFixed(3);
    const [x, y] = point(current.progress, current.u);
    marker.setAttribute("cx", x);
    marker.setAttribute("cy", y);
  }

  function configure() {
    if (!updateControls()) {
      status.textContent = "Enter angles from −360° to 360°, zoom from 0.25 to 1.00, and a duration from 100 to 5000 ms.";
      return;
    }
    settings = readSettings();
    sample = transitionSampler(settings);
    targetSample = sample(settings.durationMs);
    curve.setAttribute("d", Array.from({ length: 33 }, (_, index) => {
      const p = index / 32;
      return (index === 0 ? "M" : "L") + point(p, ease(p, settings.easing)).join(" ");
    }).join(" "));
    showSample(0, false);
    group?.refresh();
    status.textContent = preference.matches ? "Reduce Motion is on. Playback applies the target immediately." : "";
  }

  function advance(now) {
    if (!active()) return;
    showSample(now - startedAt, true);
    if (current.progress === 1) {
      startedAt = undefined;
      updateControls("Transition complete.");
    }
  }

  function start() {
    if (!group || active() || !updateControls()) return;
    if (preference.matches) {
      showSample(settings.durationMs, true);
      updateControls("Reduce Motion is on. Target applied immediately.");
    } else {
      startedAt = performance.now();
      showSample(0, true);
      updateControls("Transition running.");
    }
    group.refresh();
  }

  function reduce() {
    if (!group) return;
    if (preference.matches && active()) {
      startedAt = undefined;
      showSample(settings.durationMs, true);
      updateControls("Reduce Motion is on. Target applied immediately.");
      group.refresh();
    } else {
      status.textContent = preference.matches ? "Reduce Motion is on. Playback applies the target immediately." : "";
    }
  }

  function close() {
    startedAt = undefined;
    group?.destroy();
    group = undefined;
    updateControls();
  }

  function sizeViews() {
    details.dataset.previewSize = scrollSize.value;
  }

  details.addEventListener("toggle", () => {
    if (!details.open) { close(); return; }
    if (group) return;
    group = studio.make(configurationFor("orbit"), { active, advance });
    group.attach(views[0], () => immediate);
    group.attach(views[1], () => current);
    if (form.checkValidity()) configure();
    else group.refresh();
  });
  section.querySelector(".transition-close").addEventListener("click", () => {
    details.open = false;
    close();
    details.querySelector("summary").focus();
  });
  form.addEventListener("submit", event => { event.preventDefault(); start(); });
  field("replay").addEventListener("click", start);
  form.addEventListener("input", event => {
    if (event.target === scrub && !active()) {
      const fraction = scrub.valueAsNumber / 1000;
      showSample(fraction * settings.durationMs, fraction > 0);
      updateControls("Manual timeline.");
      group?.refresh();
    } else if (event.target === scrollSize) {
      sizeViews();
    } else if (!active()) {
      configure();
    }
  });
  field("resetAll").addEventListener("click", () => {
    startedAt = undefined;
    updateControls();
    form.reset();
    sizeViews();
    configure();
  });
  field("exportExperiment").addEventListener("click", () => {
    const json = JSON.stringify({
      format: FORMAT, preset: "orbit", start: settings.start, target: settings.target,
      durationMs: settings.durationMs, easing: easing.selectedOptions[0].textContent,
      interpolation: { orientation: "Shortest-path SLERP", zoom: "Linear over eased progress" },
    }, null, 2);
    const url = URL.createObjectURL(new Blob([json + "\n"], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "loadometry-camera-transition.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    updateControls("Experiment JSON exported.");
  });

  configure();
  preference.addEventListener("change", reduce);
  return () => {
    preference.removeEventListener("change", reduce);
    close();
  };
}
