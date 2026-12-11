import { createLoader, normalizeConfig, type Loader, type Preset, type TrackSettings } from "loadometry";
import { $, addOptions, download, errorText, observeMotion, presets, schema, title } from "./shared.js";

const slot = $("main-slot");
const feedback = $("feedback");
let applied = normalizeConfig({ preset: "block" });
let loader: Loader | undefined;
let delayMs = 0;

function paintState() {
  const state = loader?.getState();
  $("state").textContent = state ? `${state.status}${state.paused ? " · paused" : ""}` : "Unavailable";
  $("state").dataset.state = state?.status ?? "failed";
  const diagnostics = loader?.getDiagnostics() ?? null;
  const display = JSON.stringify({ state: state ?? null, diagnostics }, null, 2);
  if ($("diagnostics").textContent !== display) $("diagnostics").textContent = display;
  const terminal = !state || state.status === "destroyed";
  for (const button of $("lifecycle").querySelectorAll("button")) {
    button.disabled = terminal && button.dataset.action !== "recreate";
  }
  for (const id of ["configure", "import", "defaults"]) $(id, HTMLButtonElement).disabled = terminal;
}

function report(message: string, error = false, output = feedback) {
  output.textContent = message;
  output.dataset.error = String(error);
}

function recreate() {
  const delay = $("delay", HTMLInputElement);
  if (delay.value === "" || !delay.validity.valid) {
    throw new Error("Enter a whole delay from 0 to 60000 ms.");
  }
  loader?.destroy();
  loader = createLoader({ container: slot, config: applied, delayMs: delay.valueAsNumber });
  delayMs = delay.valueAsNumber;
  $("active-delay").textContent = `Current handle: ${delayMs} ms. Recreate & show applies a new delay.`;
  loader.show();
}

function apply(config: unknown) {
  const normalized = normalizeConfig(config);
  if (!loader) throw new Error("Recreate the loader to apply a configuration.");
  loader.configure(normalized);
  applied = loader.getConfig();
  buildFields();
  paintState();
}

function updatePreset(preset: Preset) {
  if (loader && loader.getState().status !== "destroyed") {
    apply({ preset });
    return;
  }
  applied = normalizeConfig({ preset });
  buildFields();
}

interface FieldRule {
  $ref?: string;
  type?: string;
  enum?: string[];
  const?: string;
  minimum?: number;
  maximum?: number;
  exclusiveMaximum?: number;
  items?: FieldRule;
  properties?: Properties;
  oneOf?: { properties: Properties }[];
}

type Properties = Record<string, FieldRule | undefined>;
type DraftFields = Record<string, unknown>;

const definitions: Record<string, FieldRule | undefined> = schema.$defs;

function resolve(rule: FieldRule): FieldRule {
  if (!rule.$ref) return rule;
  const definition = definitions[rule.$ref.slice("#/$defs/".length)];
  if (!definition) throw new Error(`Missing schema definition: ${rule.$ref}`);
  return { ...definition, ...rule };
}

function field(name: string, rule: FieldRule, value: number | string, update: (value: number | string) => void) {
  const label = document.createElement("label");
  label.textContent = name.startsWith("Axis ") ? name : title(name);
  const choices = rule.enum ?? (rule.const === undefined ? undefined : [rule.const]);
  let input: HTMLSelectElement | HTMLInputElement;
  if (choices) {
    input = document.createElement("select");
    addOptions(input, choices);
  } else {
    input = document.createElement("input");
    input.type = "number";
    input.step = rule.type === "integer" ? "1" : "any";
    if (rule.minimum !== undefined) input.min = String(rule.minimum);
    if (rule.maximum !== undefined) input.max = String(rule.maximum);
    input.required = true;
    if (rule.exclusiveMaximum !== undefined) input.title = `Less than ${rule.exclusiveMaximum}`;
  }
  input.name = name;
  input.value = String(value);
  input.addEventListener("input", () => update(input instanceof HTMLInputElement ? input.valueAsNumber : input.value));
  label.append(input);
  return label;
}

function section(name: string, properties: Properties, values: DraftFields, extras: HTMLElement[] = []) {
  const fieldset = document.createElement("fieldset");
  const legend = document.createElement("legend");
  legend.textContent = name;
  const grid = document.createElement("div");
  grid.className = "field-grid";
  for (const [key, spec] of Object.entries(properties)) {
    if (!spec || key === "motion" || key === "type") continue;
    const rule = resolve(spec);
    const value = values[key];
    if (key === "axis" && Array.isArray(value) && rule.items) {
      const components: unknown[] = value;
      for (const [index, axis] of ["X", "Y", "Z"].entries()) {
        const component = components[index];
        if (typeof component !== "number") throw new Error(`Missing axis component: ${axis}`);
        grid.append(field(`Axis ${axis}`, rule.items, component, (next) => { components[index] = next; }));
      }
    } else if (typeof value === "number" || typeof value === "string") {
      grid.append(field(key, rule, value, (next) => { values[key] = next; }));
    } else {
      throw new Error(`Missing value for ${key}`);
    }
  }
  fieldset.append(legend, ...extras, grid);
  return fieldset;
}

function cameraTrack(preset: Exclude<Preset, "block">, camera: DraftFields & { motion: DraftFields }, initialPath: string) {
  const variants: { properties: Properties & { type: FieldRule } }[] =
    schema.$defs.camera.properties.motion.oneOf;
  const choices = variants.flatMap(({ properties: { type } }) => type.enum ?? (type.const === undefined ? [] : [type.const]));
  const select = document.createElement("select");
  addOptions(select, choices);
  select.id = "camera-path";
  select.value = initialPath;
  const label = document.createElement("label");
  label.append("Camera path", select);
  const controls = document.createElement("div");
  const draw = () => {
    const variant = variants.find(({ properties: { type } }) =>
      type.const === select.value || type.enum?.includes(select.value));
    if (!variant) throw new Error("Missing camera path fields.");
    controls.replaceChildren(section("Camera path", variant.properties, camera.motion, [label]));
  };
  select.addEventListener("change", () => {
    const motion = select.value === "orbit" ? { type: select.value, axis: [0, 1, 0] } : { type: select.value };
    const normalized = normalizeConfig({ preset, camera: { motion } });
    if (normalized.preset === "block") throw new Error("Block has no camera controls.");
    camera.motion = structuredClone({ ...normalized.camera.motion });
    draw();
    select.focus();
  });
  draw();
  return controls;
}

function buildFields() {
  const draft = { ...applied, object: { ...applied.object }, playback: { ...applied.playback } };
  const variant = schema.allOf.find(({ if: condition }) => condition.properties.preset.const === draft.preset);
  if (!variant) throw new Error(`Missing schema rule for ${draft.preset}`);
  const fields = $("fields");
  const { properties } = resolve(variant.then.properties.object);
  if (!properties) throw new Error(`Missing object fields for ${draft.preset}`);
  const track = schema.$defs.blockObject.properties;
  const trackKeys: readonly (keyof TrackSettings)[] = ["durationMs", "rate", "phase", "loop", "easing"];
  const geometry = Object.fromEntries(Object.entries(properties).filter(([key]) =>
    !trackKeys.some((trackKey) => trackKey === key)));
  fields.replaceChildren(
    section("Geometry", geometry, draft.object),
    section("Object motion", Object.fromEntries(trackKeys.map((key) => [key, properties[key] ?? track[key]])), draft.object),
    section("Playback", schema.$defs.playback.properties, draft.playback),
  );
  let config: unknown = draft;
  if (applied.preset !== "block") {
    const camera = structuredClone({ ...applied.camera, motion: { ...applied.camera.motion } });
    fields.append(section("Camera", schema.$defs.camera.properties, camera),
      cameraTrack(applied.preset, camera, applied.camera.motion.type));
    config = { ...draft, camera };
  }
  $("editor", HTMLFormElement).onsubmit = (event) => {
    event.preventDefault();
    run(() => apply(config), "Configuration applied.");
  };
  $("preview-heading").textContent = title(applied.preset);
  for (const button of $("presets").querySelectorAll("button")) {
    button.setAttribute("aria-pressed", String(button.value === applied.preset));
  }
}

function run(action: () => void, success: string, output = feedback) {
  try {
    action();
    report(success, false, output);
  } catch (error) {
    report(errorText(error), true, output);
  }
  paintState();
}

const cards = new Map<HTMLButtonElement, { slot: HTMLElement; preset: Preset; loader?: Loader; failed?: boolean }>();
const visible = new Set<Element>();
const observer = new IntersectionObserver((entries) => {
  for (const entry of entries) {
    if (entry.intersectionRatio >= 0.25) visible.add(entry.target);
    else visible.delete(entry.target);
  }
  syncGallery();
}, { threshold: 0.25 });

function syncGallery() {
  for (const [button, card] of cards) {
    const active = $("gallery", HTMLDetailsElement).open && !document.hidden && visible.has(button);
    if (!active) {
      card.loader?.destroy();
      card.loader = undefined;
    } else if (!card.loader && !card.failed) {
      try {
        card.loader = createLoader({ container: card.slot, config: { preset: card.preset } });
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
  cards.set(button, { slot: thumbnail, preset });
  observer.observe(button);
}

function resize() {
  const custom = $("size", HTMLSelectElement).value === "Custom";
  $("custom-size").hidden = !custom;
  const width = $("width", HTMLInputElement);
  const height = $("height", HTMLInputElement);
  if (custom && (!width.value || !height.value || !width.validity.valid || !height.validity.valid)) {
    $("dimensions").textContent = "Enter dimensions from 1 to 2048 CSS px.";
    return;
  }
  const [w, h] = custom ? [width.valueAsNumber, height.valueAsNumber] : $("size", HTMLSelectElement).value.split(" × ").map(Number);
  slot.style.width = `${w}px`;
  slot.style.height = `${h}px`;
  $("dimensions").textContent = `${w} × ${h} CSS px`;
}

for (const id of ["size", "width", "height"]) $(id).addEventListener("input", resize);
$("background").onchange = () => { $("canvas").dataset.background = $("background", HTMLSelectElement).value; };
$("theme").onchange = () => { document.documentElement.dataset.theme = $("theme", HTMLSelectElement).value; };
$("defaults").onclick = () => run(() => apply({ preset: applied.preset }), "Preset defaults applied.");
$("lifecycle").onclick = (event) => {
  if (!(event.target instanceof Element)) return;
  const action = event.target.closest("button")?.dataset.action;
  switch (action) {
    case "recreate":
      run(recreate, "");
      break;
    case "show": case "hide": case "pause": case "resume": case "reset": case "destroy":
      run(() => loader?.[action](), "");
      break;
  }
};
$("import").onclick = () => run(() => {
  const config: unknown = JSON.parse($("json", HTMLTextAreaElement).value);
  apply(config);
}, "Imported and applied.", $("json-feedback"));
$("export").onclick = () => {
  $("json", HTMLTextAreaElement).value = JSON.stringify(applied, null, 2);
  report("Applied configuration copied to the editor.", false, $("json-feedback"));
};
$("download").onclick = () => download(`loadometry-${applied.preset}.json`, applied);

let statusTimer: number | undefined;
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
