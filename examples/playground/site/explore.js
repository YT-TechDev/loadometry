import { createLoader, normalizeConfig } from "loadometry";
import { $, addOptions, download, errorText, observeMotion, presets, schema, title } from "./shared.js";

const slot = $("main-slot");
const feedback = $("feedback");
let applied = normalizeConfig({ preset: "block" });
let loader;
let delayMs = 0;

function paintState() {
  const state = loader?.getState();
  $("state").textContent = state ? `${state.status}${state.paused ? " · paused" : ""}` : "Unavailable";
  $("state").dataset.state = state?.status ?? "failed";
  const diagnostics = loader?.getDiagnostics() ?? null;
  const display = JSON.stringify({ state: state ?? null, diagnostics }, null, 2);
  if ($("diagnostics").textContent !== display) $("diagnostics").textContent = display;
  const terminal = !state || state.status === "destroyed";
  for (const button of document.querySelectorAll("#lifecycle button")) {
    button.disabled = terminal && button.dataset.action !== "recreate";
  }
  for (const id of ["configure", "import", "defaults"]) $(id).disabled = terminal;
}

function report(message, error = false, output = feedback) {
  output.textContent = message;
  output.dataset.error = String(error);
}

function recreate() {
  const delay = $("delay");
  if (delay.value === "" || !delay.validity.valid) {
    throw new Error("Enter a whole delay from 0 to 60000 ms.");
  }
  loader?.destroy();
  loader = createLoader({ container: slot, config: applied, delayMs: delay.valueAsNumber });
  delayMs = delay.valueAsNumber;
  $("active-delay").textContent = `Current handle: ${delayMs} ms. Recreate & show applies a new delay.`;
  loader.show();
}

function apply(config) {
  const normalized = normalizeConfig(config);
  loader.configure(normalized);
  applied = loader.getConfig();
  buildFields();
  paintState();
}

function updatePreset(preset) {
  if (loader && loader.getState().status !== "destroyed") {
    apply({ preset });
    return;
  }
  applied = normalizeConfig({ preset });
  buildFields();
}

function resolve(rule) {
  return rule.$ref ? { ...schema.$defs[rule.$ref.split("/").at(-1)], ...rule } : rule;
}

function field(name, rule, value, update) {
  const label = document.createElement("label");
  label.textContent = name.startsWith("Axis ") ? name : title(name);
  let input;
  if (rule.enum || "const" in rule) {
    input = document.createElement("select");
    addOptions(input, rule.enum ?? [rule.const]);
  } else {
    input = document.createElement("input");
    input.type = "number";
    input.step = rule.type === "integer" ? "1" : "any";
    if (rule.minimum !== undefined) input.min = rule.minimum;
    if (rule.maximum !== undefined) input.max = rule.maximum;
    input.required = true;
    if (rule.exclusiveMaximum !== undefined) input.title = `Less than ${rule.exclusiveMaximum}`;
  }
  input.name = name;
  input.value = value;
  input.addEventListener("input", () => update(input.type === "number" ? input.valueAsNumber : input.value));
  label.append(input);
  return label;
}

function section(name, properties, values, extras = []) {
  const fieldset = document.createElement("fieldset");
  const legend = document.createElement("legend");
  legend.textContent = name;
  const grid = document.createElement("div");
  grid.className = "field-grid";
  for (const [key, spec] of Object.entries(properties)) {
    if (key === "motion" || key === "type") continue;
    const rule = resolve(spec);
    if (key === "axis") {
      for (const [index, axis] of ["X", "Y", "Z"].entries()) {
        grid.append(field(`Axis ${axis}`, rule.items, values.axis[index], (value) => { values.axis[index] = value; }));
      }
    } else {
      grid.append(field(key, rule, values[key], (value) => { values[key] = value; }));
    }
  }
  fieldset.append(legend, ...extras, grid);
  return fieldset;
}

function cameraTrack(draft) {
  const variants = schema.$defs.camera.properties.motion.oneOf;
  const choices = variants.flatMap(({ properties }) => properties.type.enum ?? [properties.type.const]);
  const select = document.createElement("select");
  addOptions(select, choices);
  select.id = "camera-path";
  select.value = draft.camera.motion.type;
  const label = document.createElement("label");
  label.append("Camera path", select);
  const controls = document.createElement("div");
  const draw = () => {
    const variant = variants.find(({ properties: { type } }) =>
      type.const === select.value || type.enum?.includes(select.value));
    controls.replaceChildren(section("Camera path", variant.properties, draft.camera.motion, [label]));
  };
  select.addEventListener("change", () => {
    const motion = { type: select.value };
    if (motion.type === "orbit") motion.axis = [0, 1, 0];
    draft.camera.motion = normalizeConfig({ preset: draft.preset, camera: { motion } }).camera.motion;
    draw();
    select.focus();
  });
  draw();
  return controls;
}

function buildFields() {
  const draft = structuredClone(applied);
  const { properties: { object } } = schema.allOf.find(({ if: condition }) =>
    condition.properties.preset.const === draft.preset).then;
  const fields = $("fields");
  const { properties } = resolve(object);
  const track = schema.$defs.blockObject.properties;
  const geometry = Object.fromEntries(Object.entries(properties).filter(([key]) =>
    !["durationMs", "rate", "phase", "loop", "easing"].includes(key)));
  fields.replaceChildren(
    section("Geometry", geometry, draft.object),
    section("Object motion", Object.fromEntries(
      ["durationMs", "rate", "phase", "loop", "easing"].map((key) => [key, properties[key] ?? track[key]])),
    draft.object),
    section("Playback", schema.$defs.playback.properties, draft.playback),
  );
  if (draft.camera) {
    fields.append(section("Camera", schema.$defs.camera.properties, draft.camera), cameraTrack(draft));
  }
  $("editor").onsubmit = (event) => {
    event.preventDefault();
    run(() => apply(draft), "Configuration applied.");
  };
  $("preview-heading").textContent = title(applied.preset);
  for (const button of $("presets").children) {
    button.setAttribute("aria-pressed", String(button.value === applied.preset));
  }
}

function run(action, success, output = feedback) {
  try {
    action();
    report(success, false, output);
  } catch (error) {
    report(errorText(error), true, output);
  }
  paintState();
}

const cards = new Map();
const visible = new Set();
const observer = new IntersectionObserver((entries) => {
  for (const entry of entries) {
    if (entry.intersectionRatio >= 0.25) visible.add(entry.target);
    else visible.delete(entry.target);
  }
  syncGallery();
}, { threshold: 0.25 });

function syncGallery() {
  for (const [button, card] of cards) {
    const active = $("gallery").open && !document.hidden && visible.has(button);
    if (!active) {
      card.loader?.destroy();
      card.loader = undefined;
    } else if (!card.loader && !card.failed) {
      try {
        card.loader = createLoader({ container: card.slot, config: { preset: button.value } });
        card.loader.show();
      } catch (error) {
        card.failed = true;
        $("gallery-error").textContent = errorText(error);
      }
    }
  }
}

for (const preset of presets) {
  const button = document.createElement("button");
  button.className = "preset";
  button.value = preset;
  const thumbnail = document.createElement("span");
  thumbnail.className = "thumbnail";
  thumbnail.setAttribute("aria-hidden", "true");
  button.append(thumbnail, title(preset));
  button.addEventListener("click", () => run(() => updatePreset(preset), `${title(preset)} defaults selected.`));
  $("presets").append(button);
  cards.set(button, { slot: thumbnail });
  observer.observe(button);
}

function resize() {
  const custom = $("size").value === "Custom";
  $("custom-size").hidden = !custom;
  const width = $("width");
  const height = $("height");
  if (custom && (!width.value || !height.value || !width.validity.valid || !height.validity.valid)) {
    $("dimensions").textContent = "Enter dimensions from 1 to 2048 CSS px.";
    return;
  }
  const [w, h] = custom ? [width.valueAsNumber, height.valueAsNumber] : $("size").value.split(" × ").map(Number);
  slot.style.width = `${w}px`;
  slot.style.height = `${h}px`;
  $("dimensions").textContent = `${w} × ${h} CSS px`;
}

for (const id of ["size", "width", "height"]) $(id).addEventListener("input", resize);
$("background").onchange = () => { $("canvas").dataset.background = $("background").value; };
$("theme").onchange = () => { document.documentElement.dataset.theme = $("theme").value; };
$("defaults").onclick = () => run(() => apply({ preset: applied.preset }), "Preset defaults applied.");
$("lifecycle").onclick = (event) => {
  const action = event.target.closest("button")?.dataset.action;
  if (!action) return;
  run(() => action === "recreate" ? recreate() : loader[action](), "");
};
$("import").onclick = () => run(() => apply(JSON.parse($("json").value)), "Imported and applied.", $("json-feedback"));
$("export").onclick = () => {
  $("json").value = JSON.stringify(applied, null, 2);
  report("Applied configuration copied to the editor.", false, $("json-feedback"));
};
$("download").onclick = () => download(`loadometry-${applied.preset}.json`, applied);

let statusTimer;
function syncVisibility() {
  clearInterval(statusTimer);
  if (!document.hidden) {
    paintState();
    statusTimer = setInterval(paintState, 160);
  }
  syncGallery();
}
$("gallery").addEventListener("toggle", syncGallery);
document.addEventListener("visibilitychange", syncVisibility);
addEventListener("pagehide", ({ persisted }) => {
  clearInterval(statusTimer);
  for (const card of cards.values()) {
    card.loader?.destroy();
    card.loader = undefined;
  }
  if (!persisted) loader?.destroy();
});
addEventListener("pageshow", syncVisibility);

observeMotion($("motion"));
buildFields();
resize();
run(recreate, "");
