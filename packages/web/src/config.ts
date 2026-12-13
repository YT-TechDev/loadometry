import { admitQuaternion, type Quaternion } from "./camera-pose.js";
import { descriptor, freeze, uncurry } from "./intrinsics.js";
import { orbitDisjoint } from "./orbit-domain.js";

export type Direction = "forward" | "reverse";
export type Loop = "repeat" | "pingPong";
export type Easing = "linear" | "easeInOutSine" | "easeInOutCubic";
export type Playback = Readonly<{ speed?: number; direction?: Direction }>;
export type NormalizedPlayback = Required<Playback>;
export type Track = Readonly<{
  durationMs?: number;
  rate?: number;
  phase?: number;
  loop?: Loop;
  easing?: Easing;
}>;
export type NormalizedTrack = Required<Track>;

export const presets = freeze([
  "block",
  "orbit",
  "helix",
  "crystal",
  "wave",
  "particle",
] as const);
export type Preset = (typeof presets)[number];
type SpatialPreset = Exclude<Preset, "block">;
type Geometry = {
  block: { halfEdge?: number; gap?: number };
  orbit: { count?: number; radius?: number; size?: number };
  helix: { count?: number; turns?: number; radius?: number; height?: number };
  crystal: { size?: number; pulse?: number };
  wave: { count?: number; amplitude?: number; wavelength?: number };
  particle: { count?: number; radius?: number; seed?: number };
};
type GeometryKey = { [P in Preset]: keyof Geometry[P] }[Preset];
type ObjectInput<P extends Preset> = Track &
  Readonly<
    Geometry[P] &
      Partial<Record<Exclude<GeometryKey, keyof Geometry[P]>, never>>
  >;
type NormalizedObject<P extends Preset> = NormalizedTrack &
  Readonly<Required<Geometry[P]>>;

const orbitDirections = [
  "left",
  "right",
  "up",
  "down",
  "diagonalRight",
  "diagonalLeft",
  "swing",
] as const;

type NamedCameraPath = (typeof orbitDirections)[number];
export type CameraPath = "fixed" | NamedCameraPath | "orbit";
type Axis = readonly [number, number, number];
type FixedCameraMotion = Readonly<{ type: "fixed" }>;
type NamedCameraMotion = Readonly<{ type: NamedCameraPath }>;
type CustomCameraMotion = Readonly<{ type: "orbit"; axis: Axis }>;
type CameraMotion =
  | (FixedCameraMotion &
      Readonly<Partial<Record<keyof Track | "axis" | "angleDeg", never>>>)
  | (NamedCameraMotion & Track & Readonly<{ axis?: never; angleDeg?: never }>)
  | (CustomCameraMotion & Track & Readonly<{ angleDeg?: number }>);
export type NormalizedCameraMotion =
  | FixedCameraMotion
  | (NamedCameraMotion & NormalizedTrack)
  | (CustomCameraMotion & NormalizedTrack & Readonly<{ angleDeg: number }>);

type CameraSettings = Readonly<{
  yawDeg?: number;
  pitchDeg?: number;
  rollDeg?: number;
  zoom?: number;
}>;
type Camera = CameraSettings & Readonly<{ motion?: CameraMotion }>;
export type NormalizedCamera = Required<CameraSettings> &
  Readonly<{ motion: NormalizedCameraMotion }>;
/** ADR-0011: one optional opaque base color, strict ASCII `#RRGGBB`. */
export type AppearanceSettings = Readonly<{ baseColor?: string | undefined }>;
export type NormalizedAppearance = Readonly<{ baseColor: string }>;
type CommonConfig = Readonly<{
  version?: 1;
  playback?: Playback;
  appearance?: AppearanceSettings | undefined;
  material?: never;
}>;

export type MotionConfig = CommonConfig &
  {
    [P in Preset]: Readonly<{
      preset: P;
      object?: ObjectInput<P>;
      camera?: P extends "block" ? never : Camera;
    }>;
  }[Preset];

type NormalizedPreset<P extends Preset> = {
  [K in P]: Readonly<{ preset: K; object: NormalizedObject<K> }>;
}[P];

export type NormalizedConfig = Readonly<{
  version: 1;
  playback: NormalizedPlayback;
  /** Present only when an explicit base color is in effect. */
  appearance?: NormalizedAppearance;
}> &
  (
    | NormalizedPreset<"block">
    | (NormalizedPreset<SpatialPreset> & Readonly<{ camera: NormalizedCamera }>)
  );

export class LoaderConfigError extends Error {
  readonly name = "LoaderConfigError";

  constructor(
    readonly code: "invalid-config" | "unsupported-config",
    message: string,
  ) {
    super(message);
  }
}

const create = Object.create;
const descriptors = Object.getOwnPropertyDescriptors;
const getPrototypeOf = Object.getPrototypeOf;
const objectPrototype = Object.prototype;
const arrayPrototype = Array.prototype;
const owns = Object.hasOwn;
const ownKeys = Reflect.ownKeys;
const isArray = Array.isArray;
const isFiniteNumber = Number.isFinite;
const isInteger = Number.isInteger;
const includes = uncurry(Array.prototype.includes);
const functionSource = uncurry(Function.prototype.toString);
const objectSource = functionSource(Object);
const arraySource = functionSource(Array);

type Data = Record<string, unknown>;

function invalid(message: string): never {
  throw new LoaderConfigError("invalid-config", message);
}

function unsupported(message: string): never {
  throw new LoaderConfigError("unsupported-config", message);
}

function nativePrototype(prototype: object, source: string): boolean {
  // JSON data can originate in another realm with different prototypes.
  const field = descriptor(prototype, "constructor");
  const candidate = field && owns(field, "value") ? field.value : undefined;
  return (
    typeof candidate === "function" &&
    functionSource(candidate) === source &&
    descriptor(candidate, "prototype")?.value === prototype
  );
}

function plainPrototype(prototype: object | null): boolean {
  return (
    prototype === null ||
    prototype === objectPrototype ||
    (getPrototypeOf(prototype) === null &&
      nativePrototype(prototype, objectSource))
  );
}

function readRecord(
  value: unknown,
  path: string,
  keys: readonly string[],
): Data {
  if (typeof value !== "object" || value === null) {
    invalid(`${path} must be a plain record`);
  }
  let properties: PropertyDescriptorMap | undefined;
  try {
    const prototype = getPrototypeOf(value);
    if (!isArray(value) && plainPrototype(prototype)) {
      properties = descriptors(value);
    }
  } catch {
    invalid(`${path} could not be inspected as a plain record`);
  }
  if (!properties) invalid(`${path} must be a plain record`);

  const data = create(null) as Data;
  const fields = ownKeys(properties);
  for (let index = 0; index < fields.length; index++) {
    const key = fields[index];
    if (typeof key !== "string" || !includes(keys, key)) {
      invalid(`${path} contains an unknown field`);
    }
    const property = properties[key];
    if (!property.enumerable || !owns(property, "value")) {
      invalid(`${path}.${key} must be an enumerable own data property`);
    }
    data[key] = property.value;
  }
  return data;
}

/**
 * P-8: an own data property that holds `undefined` counts as omitted. Callers
 * use this only for keys that `readRecord` has already admitted for the
 * selected variant and that the variant makes optional. Excluded or required
 * keys keep their `owns` checks, so `undefined` cannot bypass them.
 */
function present(data: Data, key: string): boolean {
  return owns(data, key) && data[key] !== undefined;
}

function member(data: Data, key: string, keys: readonly string[]): Data {
  return present(data, key) ? readRecord(data[key], key, keys) : create(null);
}

function numberField(
  data: Data,
  key: string,
  fallback: number,
  min: number,
  max: number,
  integer = false,
): number {
  if (!present(data, key)) return fallback;
  const value = data[key];
  if (
    typeof value !== "number" ||
    !isFiniteNumber(value) ||
    value < min ||
    value > max ||
    (integer && !isInteger(value))
  ) {
    invalid(`${key} is outside its numeric domain`);
  }
  return value === 0 ? 0 : value;
}

function choice<T extends string>(
  data: Data,
  key: string,
  fallback: T,
  choices: readonly T[],
): T {
  if (!present(data, key)) return fallback;
  const value = data[key];
  if (typeof value !== "string" || !includes(choices, value)) {
    invalid(`${key} is not a recognized value`);
  }
  return value as T;
}

function normalizePlayback(data: Data): NormalizedPlayback {
  const playback = member(data, "playback", ["speed", "direction"]);
  return freeze({
    speed: numberField(playback, "speed", 1, 0.1, 5),
    direction: choice(playback, "direction", "forward", ["forward", "reverse"]),
  });
}

const trackKeys = ["durationMs", "rate", "phase", "loop", "easing"] as const;
const blockKeys = [...trackKeys, "halfEdge", "gap"] as const;
const orbitKeys = [...trackKeys, "count", "radius", "size"] as const;
const helixKeys = [...trackKeys, "count", "turns", "radius", "height"] as const;
const crystalKeys = [...trackKeys, "size", "pulse"] as const;
const waveKeys = [...trackKeys, "count", "amplitude", "wavelength"] as const;
const particleKeys = [...trackKeys, "count", "radius", "seed"] as const;

function normalizeTrack(
  data: Data,
  defaults: Readonly<{ durationMs: number; loop: Loop; easing: Easing }>,
): NormalizedTrack {
  const phase = numberField(data, "phase", 0, 0, 1);
  if (phase === 1) invalid("phase must be less than 1");
  return {
    durationMs: numberField(
      data,
      "durationMs",
      defaults.durationMs,
      1,
      4_294_967,
      true,
    ),
    rate: numberField(data, "rate", 1, 0.1, 5),
    phase,
    loop: choice(data, "loop", defaults.loop, loopChoices),
    easing: choice(data, "easing", defaults.easing, easingChoices),
  };
}

const loopChoices = ["repeat", "pingPong"] as const;
const easingChoices = ["linear", "easeInOutSine", "easeInOutCubic"] as const;
const spatialTrackDefaults = freeze({
  durationMs: 1500,
  loop: "repeat",
  easing: "linear",
} as const);

function normalizeBlock(data: Data): NormalizedObject<"block"> {
  const object = member(data, "object", blockKeys);
  const track = normalizeTrack(object, {
    durationMs: 1500,
    loop: "pingPong",
    easing: "easeInOutSine",
  });
  const gap = numberField(object, "gap", 0.75, 0, 4);
  if (track.loop === "repeat" && gap !== 0)
    unsupported("Block repeat requires gap 0");
  return freeze({
    ...track,
    halfEdge: numberField(object, "halfEdge", 0.5, 1 / 1024, 1),
    gap,
  });
}

function normalizeOrbit(data: Data): NormalizedObject<"orbit"> {
  const object = member(data, "object", orbitKeys);
  const count = numberField(object, "count", 8, 1, 32, true);
  const radius = numberField(object, "radius", 1.5, 0.25, 3);
  const size = numberField(object, "size", 0.25, 0.05, 0.5);
  if (!orbitDisjoint(count, radius, size)) {
    invalid(
      "Orbit sphere size exceeds the admitted relative size or separation",
    );
  }
  return freeze({
    ...normalizeTrack(object, spatialTrackDefaults),
    count,
    radius,
    size,
  });
}

function normalizeHelix(data: Data): NormalizedObject<"helix"> {
  const object = member(data, "object", helixKeys);
  return freeze({
    ...normalizeTrack(object, spatialTrackDefaults),
    count: numberField(object, "count", 12, 2, 32, true),
    turns: numberField(object, "turns", 2, 1, 4),
    radius: numberField(object, "radius", 1, 0.25, 3),
    height: numberField(object, "height", 2, 0.25, 4),
  });
}

function normalizeCrystal(data: Data): NormalizedObject<"crystal"> {
  const object = member(data, "object", crystalKeys);
  return freeze({
    ...normalizeTrack(object, spatialTrackDefaults),
    size: numberField(object, "size", 1, 0.25, 2),
    pulse: numberField(object, "pulse", 0.15, 0, 0.5),
  });
}

function normalizeWave(data: Data): NormalizedObject<"wave"> {
  const object = member(data, "object", waveKeys);
  return freeze({
    ...normalizeTrack(object, spatialTrackDefaults),
    count: numberField(object, "count", 9, 2, 32, true),
    amplitude: numberField(object, "amplitude", 0.5, 0, 2),
    wavelength: numberField(object, "wavelength", 4, 2, 16),
  });
}

function normalizeParticle(data: Data): NormalizedObject<"particle"> {
  const object = member(data, "object", particleKeys);
  return freeze({
    ...normalizeTrack(object, spatialTrackDefaults),
    count: numberField(object, "count", 32, 1, 64, true),
    radius: numberField(object, "radius", 1.5, 0.25, 3),
    seed: numberField(object, "seed", 0, 0, 4_294_967_295, true),
  });
}

function normalizeSpatialPreset(
  preset: SpatialPreset,
  data: Data,
): NormalizedPreset<SpatialPreset> {
  switch (preset) {
    case "orbit":
      return { preset, object: normalizeOrbit(data) };
    case "helix":
      return { preset, object: normalizeHelix(data) };
    case "crystal":
      return { preset, object: normalizeCrystal(data) };
    case "wave":
      return { preset, object: normalizeWave(data) };
    case "particle":
      return { preset, object: normalizeParticle(data) };
  }
}

/**
 * The defined values of a dense plain array of exactly `length` own
 * enumerable data components: no holes, accessors or extra keys.
 */
function readComponents(value: unknown, path: string, length: number): Data {
  let properties: PropertyDescriptorMap | undefined;
  try {
    if (isArray(value)) {
      const prototype = getPrototypeOf(value);
      if (
        prototype === arrayPrototype ||
        (prototype && nativePrototype(prototype, arraySource))
      ) {
        properties = descriptors(value as object);
      }
    }
  } catch {
    invalid(`${path} could not be inspected as a plain array`);
  }
  if (!properties) invalid(`${path} must be a plain array`);
  if (
    ownKeys(properties).length !== length + 1 ||
    properties.length?.value !== length
  )
    invalid(`${path} has the wrong number of components`);
  const fields = create(null) as Data;
  for (let index = 0; index < length; index++) {
    const key = `${index}`;
    const property = owns(properties, key) ? properties[key] : undefined;
    if (!property?.enumerable || !owns(property, "value"))
      invalid(`${path} components must be enumerable own data properties`);
    // Components are required; P-8 omission does not apply to them.
    if (property.value === undefined)
      invalid(`${path} components are required`);
    fields[key] = property.value;
  }
  return fields;
}

function readAxis(value: unknown): Axis {
  const fields = readComponents(value, "axis", 3);
  const x = numberField(fields, "0", 0, -1, 1);
  const y = numberField(fields, "1", 0, -1, 1);
  const z = numberField(fields, "2", 0, -1, 1);
  if (x === 0 && y === 0 && z === 0) invalid("axis must be nonzero");
  return freeze([x, y, z] as const);
}

const cameraPaths = ["fixed", "orbit", ...orbitDirections] as const;
const cameraMotionKeys = ["type", "axis", "angleDeg", ...trackKeys] as const;

function normalizeCameraMotion(camera: Data): NormalizedCameraMotion {
  if (!present(camera, "motion")) return freeze({ type: "fixed" });
  const data = readRecord(camera.motion, "motion", cameraMotionKeys);
  if (typeof data.type !== "string")
    invalid("A camera motion type is required");
  if (!includes(cameraPaths, data.type)) unsupported("Unsupported camera path");
  const type = data.type as CameraPath;
  if (type === "fixed") {
    if (ownKeys(data).length !== 1)
      invalid("fixed camera motion has no track settings");
    return freeze({ type });
  }

  if (type === "orbit") {
    const axis = readAxis(data.axis);
    const angleDeg = numberField(data, "angleDeg", 360, 0, 360);
    const closes = angleDeg === 0 || angleDeg === 360;
    const track = normalizeTrack(data, {
      durationMs: 5000,
      loop: closes ? "repeat" : "pingPong",
      easing: "linear",
    });
    if (!closes && track.loop === "repeat")
      unsupported("A partial camera orbit requires pingPong");
    return freeze({ type, axis, angleDeg, ...track });
  }
  if (owns(data, "axis") || owns(data, "angleDeg"))
    invalid("axis and angleDeg require custom orbit camera motion");
  const track = normalizeTrack(data, {
    durationMs: 5000,
    loop: type === "swing" ? "pingPong" : "repeat",
    easing: "linear",
  });
  if (type === "swing" && track.loop === "repeat")
    unsupported("Swing requires pingPong");
  return freeze({ type, ...track });
}

function normalizeCamera(data: Data): NormalizedCamera {
  const camera = member(data, "camera", [
    "yawDeg",
    "pitchDeg",
    "rollDeg",
    "zoom",
    "motion",
  ]);
  return freeze({
    yawDeg: numberField(camera, "yawDeg", 20, -360, 360),
    pitchDeg: numberField(camera, "pitchDeg", 25, -360, 360),
    rollDeg: numberField(camera, "rollDeg", 0, -360, 360),
    zoom: numberField(camera, "zoom", 1, 0.25, 1),
    motion: normalizeCameraMotion(camera),
  });
}

const hexDigits = "0123456789abcdefABCDEF";
const upperDigits = "0123456789ABCDEFABCDEF";

/**
 * ADR-0011: a missing, own-undefined or empty appearance (including an
 * undefined base color) selects the default and is omitted. Otherwise the
 * base color is strict ASCII `#RRGGBB`, normalized to uppercase.
 */
function normalizeAppearance(data: Data): NormalizedAppearance | undefined {
  const appearance = member(data, "appearance", ["baseColor"]);
  if (!present(appearance, "baseColor")) return undefined;
  const value = appearance.baseColor;
  if (typeof value !== "string" || value.length !== 7 || value[0] !== "#")
    invalid("baseColor must be a #RRGGBB color");
  let baseColor = "#";
  for (let index = 1; index < 7; index++) {
    const c = value[index];
    let digit = 0;
    while (digit < 22 && hexDigits[digit] !== c) digit++;
    if (digit === 22) invalid("baseColor must be a #RRGGBB color");
    baseColor += upperDigits[digit];
  }
  return freeze({ baseColor });
}

function isPreset(value: string): value is Preset {
  return includes(presets, value);
}

export function normalizeConfig(input: unknown): NormalizedConfig {
  const data = readRecord(input, "config", [
    "version",
    "preset",
    "playback",
    "object",
    "camera",
    "appearance",
    "material",
  ]);
  if (present(data, "version")) {
    if (!isInteger(data.version)) invalid("version must be an integer");
    if (data.version !== 1)
      unsupported("Only configuration version 1 is supported");
  }
  const preset = data.preset;
  if (typeof preset !== "string") invalid("A preset name is required");
  if (!isPreset(preset)) unsupported("Unsupported preset");
  if (owns(data, "material")) unsupported("Material overrides are unsupported");
  if (preset === "block" && owns(data, "camera"))
    unsupported("Block uses the fixed analytic view");
  const common = {
    version: 1 as const,
    preset,
    playback: normalizePlayback(data),
  };
  if (preset === "block") {
    const object = normalizeBlock(data);
    const appearance = normalizeAppearance(data);
    return freeze(
      appearance
        ? { ...common, preset, object, appearance }
        : { ...common, preset, object },
    );
  }
  const spatial = normalizeSpatialPreset(preset, data);
  const camera = normalizeCamera(data);
  // The appearance record is inspected after every legacy field.
  const appearance = normalizeAppearance(data);
  return freeze(
    appearance
      ? { ...common, ...spatial, camera, appearance }
      : { ...common, ...spatial, camera },
  );
}

export interface AdmittedOptions {
  /** Validated later, against the enrolled document. */
  readonly container: unknown;
  readonly config: NormalizedConfig;
  readonly delayMs: number;
}

/**
 * Admits loader options with the configuration rules: a plain record of own
 * data properties `container` (required, checked later as a container),
 * `config` (required) and `delayMs` (optional, P-8 omission). Unknown keys and
 * accessors are rejected before any property value is used. A missing own
 * `container` is an options-shape failure; a present one, even `undefined`, is
 * judged later as a container (environment first, then the container).
 */
export function admitOptions(input: unknown): AdmittedOptions {
  const data = readRecord(input, "options", ["container", "config", "delayMs"]);
  if (!owns(data, "container")) invalid("options.container is required");
  const config = normalizeConfig(data.config);
  return freeze({
    container: data.container,
    config,
    delayMs: numberField(data, "delayMs", 0, 0, 60_000, true),
  });
}

/** An admitted camera command (ADR-0011) with its exact stored target. */
export type CameraCommand = Readonly<{
  target: Readonly<{ orientation: Quaternion; zoom: number }>;
  durationUs: number;
  easing: Easing;
}>;

/**
 * Admits `{target: {orientation, zoom}, durationMs, easing?}` as plain own
 * data with the configuration rules (P-8 applies only to `easing`). The
 * orientation is admitted once with C(N) and never read again.
 */
export function admitCommand(input: unknown): CameraCommand {
  const data = readRecord(input, "command", ["target", "durationMs", "easing"]);
  const target = readRecord(data.target, "target", ["orientation", "zoom"]);
  const q = readComponents(target.orientation, "orientation", 4);
  const orientation = admitQuaternion([
    numberField(q, "0", 0, -1, 1),
    numberField(q, "1", 0, -1, 1),
    numberField(q, "2", 0, -1, 1),
    numberField(q, "3", 0, -1, 1),
  ]);
  if (!orientation) invalid("orientation must be nonzero");
  if (!present(target, "zoom") || !present(data, "durationMs"))
    invalid("A camera command requires zoom and durationMs");
  return freeze({
    target: freeze({
      orientation,
      zoom: numberField(target, "zoom", 1, 0.25, 1),
    }),
    durationUs: numberField(data, "durationMs", 0, 0, 60_000, true) * 1_000,
    easing: choice(data, "easing", "linear", easingChoices),
  });
}

export function snapshotConfig<C extends NormalizedConfig>(config: C): C {
  const playback = { ...config.playback };
  const { appearance } = config;
  const paint = appearance ? { appearance: { ...appearance } } : {};
  if (config.preset === "block")
    return { ...config, playback, object: { ...config.object }, ...paint };
  const { motion } = config.camera;
  return {
    ...config,
    ...paint,
    playback,
    object: { ...config.object },
    camera: {
      ...config.camera,
      motion:
        motion.type === "orbit"
          ? {
              ...motion,
              axis: [motion.axis[0], motion.axis[1], motion.axis[2]],
            }
          : { ...motion },
    },
  };
}
