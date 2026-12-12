import { cameraMotionDefaults, cameraPresets, normalized } from "./camera.mjs";
import { defaultsFor, presets } from "./geometry.mjs";

export const BUILD = "8b-3-camera-retargeting-01";
export const FORMAT = "loadometry.creative-lab.motion.v2";
export const EASINGS = [["linear", "Linear"], ["sine", "EaseInOutSine"], ["cubic", "EaseInOutCubic"]];
export const LOOPS = [["repeat", "Repeat"], ["ping-pong", "Ping-pong"]];
export const DIRECTIONS = [["forward", "Forward"], ["reverse", "Reverse"]];
export const AXES = [["x", "X · horizontal"], ["y", "Y · vertical"], ["z", "Z · depth"]];
export const VARIANTS = {
  block: [["assembly", "Assembly"], ["rotate", "Assembly + spin"]],
  helix: [["double", "Double helix"], ["single", "Single helix"]],
  crystal: [["opaque", "Opaque"], ["glass", "Translucent"], ["fragments", "Fragments"]],
  wave: [["grid", "Grid"], ["ribbon", "Ribbon"]],
  particle: [["sphere", "Sphere"], ["vortex", "Vortex"]],
};
export const COUNTS = {
  orbit: [3,12,"Orbiting spheres"],
  helix: [5,13,"Beads per strand"],
  crystal: [4,9,"Facets per ring"],
  wave: [3,8,"Cells per row"],
  particle: [24,102,"Particles"],
};

export function configurationFor(preset) {
  const core = defaultsFor(preset);
  const object = {
    enabled: true, amplitude: core.amplitude, duration: presets[preset].period,
    rate: 1, phase: 0, easing: core.easing, loop: "repeat", direction: "forward",
  };
  if (preset !== "wave") object.axis = core.axis;
  if (VARIANTS[preset]) object.variant = preset === "block" ? "assembly" : core.variant;
  if (COUNTS[preset]) object.count = core.count;
  if (preset === "orbit") object.guides = true;
  if (preset === "wave") object.wavelength = core.wavelength;
  return {
    format: FORMAT, preset,
    playback: { speed: 1, direction: "forward", initial: 0, span: 12 },
    camera: { yaw: 0, pitch: 0, roll: 0, zoom: 1, fit: "auto", target: [0, 0, 0] },
    cameraMotion: cameraMotionDefaults(),
    object,
    material: { primary: core.primary, secondary: core.secondary, opacity: 1, shading: true },
    lighting: { ambient: 0.49, directional: 0.82, azimuth: -36, elevation: 43, space: "world" },
    preview: { width: 365, shape: "square", background: "dark" },
  };
}

const number = (min, max, integer = false) => value =>
  typeof value === "number" && Number.isFinite(value) && value >= min && value <= max
  && (!integer || Number.isInteger(value));
const oneOf = options => value => options.includes(value);
const toggle = value => typeof value === "boolean";
const color = value => typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);
const vector = check => value => Array.isArray(value) && value.length === 3 && value.every(check);
const easing = oneOf(EASINGS.map(([id]) => id));
const direction = oneOf(DIRECTIONS.map(([id]) => id));
const loop = oneOf(LOOPS.map(([id]) => id));
const rate = number(0.1, 5);
const phase = number(0, 1);
const duration = number(0.25, 60);
const axis = oneOf(AXES.map(([id]) => id));

function group(defaults, input, rules, path) {
  if (input === undefined) return defaults;
  if (input === null || typeof input !== "object" || Array.isArray(input)) throw new Error(path + " must be an object.");
  for (const [name, value] of Object.entries(input)) {
    if (!Object.hasOwn(rules, name) || !rules[name](value))
      throw new Error("Invalid or unsupported value for " + path + "." + name + ".");
    defaults[name] = value;
  }
  return defaults;
}

export function importConfiguration(text) {
  if (text.length > 32_768) throw new Error("Choose a configuration smaller than 32 KB.");
  const source = JSON.parse(text);
  if (!source || typeof source !== "object" || Array.isArray(source) ||
      source.format !== FORMAT || !Object.hasOwn(presets, source.preset))
    throw new Error("Choose a Creative Lab motion v2 configuration with a known preset.");
  const config = configurationFor(source.preset);
  for (const key of Object.keys(source)) if (!Object.hasOwn(config, key))
    throw new Error("Unsupported configuration field " + key + ".");
  const object = { enabled: toggle, amplitude: number(0, 1.55), duration, rate, phase, easing, loop, direction };
  if (Object.hasOwn(config.object, "axis")) object.axis = axis;
  if (VARIANTS[source.preset]) object.variant = oneOf(VARIANTS[source.preset].map(([id]) => id));
  if (COUNTS[source.preset]) object.count = number(...COUNTS[source.preset].slice(0, 2), true);
  if (source.preset === "orbit") object.guides = toggle;
  if (source.preset === "wave") object.wavelength = number(0.65, 2.4);
  const rules = {
    playback: { speed: rate, direction, initial: phase, span: number(2, 60) },
    camera: { yaw: number(-180,180), pitch: number(-89,89), roll: number(-180,180),
      zoom: number(0.5,2), fit: oneOf(["auto","manual"]), target: vector(number(-0.75,0.75)) },
    cameraMotion: { preset: oneOf(Object.keys(cameraPresets)), axis: vector(number(-1,1)), direction,
      range: number(0,360), duration, rate, phase, easing, loop },
    object,
    material: { primary: color, secondary: color, opacity: number(0.15,1), shading: toggle },
    lighting: { ambient: number(0,1.2), directional: number(0,1.5), azimuth: number(-180,180),
      elevation: number(-89,89), space: oneOf(["world","camera"]) },
    preview: { width: number(144,480), shape: oneOf(["square","wide","tall"]), background: oneOf(["dark","light"]) },
  };
  const chosen = source.cameraMotion?.preset;
  if (chosen !== undefined && Object.hasOwn(cameraPresets, chosen)) config.cameraMotion = cameraMotionDefaults(chosen);
  for (const [key, values] of Object.entries(rules)) group(config[key], source[key], values, key);
  config.cameraMotion.axis = normalized(config.cameraMotion.axis);
  if (config.cameraMotion.preset !== "custom") {
    const presetAxis = normalized(cameraPresets[config.cameraMotion.preset].axis);
    if (config.cameraMotion.axis.some((value,index)=>Math.abs(value-presetAxis[index])>1e-5))
      throw new Error("Use Custom Axis to change the axis of a named camera path.");
    config.cameraMotion.axis = presetAxis;
  }
  return config;
}

export const compositions = {
  block: { camera: "orbit-left", duration: 11, label: "Assembly · slow horizontal orbit", variant: "assembly" },
  orbit: { camera: "swing", duration: 3.7, label: "Inclined particles · gentle camera swing" },
  helix: { camera: "orbit-up", duration: 9.3, label: "Helix · vertical camera orbit" },
  crystal: { camera: "diagonal-right", duration: 8.3, label: "Crystal · diagonal camera orbit" },
  wave: { camera: "fixed", duration: 8, label: "Wave propagation · fixed camera" },
  particle: { camera: "orbit-right", duration: 10.6, label: "Convergence · independent camera orbit" },
};
