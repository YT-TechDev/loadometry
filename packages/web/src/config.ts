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
type BlockObject = Track & Readonly<{ halfEdge?: number; gap?: number }>;
type OrbitObject = Track &
  Readonly<{ count?: number; radius?: number; size?: number }>;
type BlockInput = BlockObject &
  Readonly<{ count?: never; radius?: never; size?: never }>;
type OrbitInput = OrbitObject & Readonly<{ halfEdge?: never; gap?: never }>;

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
type CommonConfig = Readonly<{
  version?: 1;
  playback?: Playback;
  material?: never;
}>;

export type MotionConfig = CommonConfig &
  (
    | Readonly<{ preset: "block"; object?: BlockInput; camera?: never }>
    | Readonly<{ preset: "orbit"; object?: OrbitInput; camera?: Camera }>
  );

export type NormalizedConfig = Readonly<{
  version: 1;
  playback: NormalizedPlayback;
}> &
  (
    | Readonly<{ preset: "block"; object: Required<BlockObject> }>
    | Readonly<{
        preset: "orbit";
        object: Required<OrbitObject>;
        camera: NormalizedCamera;
      }>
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

function member(data: Data, key: string, keys: readonly string[]): Data {
  return owns(data, key) ? readRecord(data[key], key, keys) : create(null);
}

function numberField(
  data: Data,
  key: string,
  fallback: number,
  min: number,
  max: number,
  integer = false,
): number {
  if (!owns(data, key)) return fallback;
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
  if (!owns(data, key)) return fallback;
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

function normalizeBlock(data: Data): Required<BlockObject> {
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

function normalizeOrbit(data: Data): Required<OrbitObject> {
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
    ...normalizeTrack(object, {
      durationMs: 1500,
      loop: "repeat",
      easing: "linear",
    }),
    count,
    radius,
    size,
  });
}

function readAxis(value: unknown): Axis {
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
    invalid("axis could not be inspected as a plain array");
  }
  if (!properties) invalid("axis must be a plain array");
  if (ownKeys(properties).length !== 4 || properties.length?.value !== 3)
    invalid("axis must contain exactly three components");
  const fields = create(null) as Data;
  for (let index = 0; index < 3; index++) {
    const key = `${index}`;
    const property = owns(properties, key) ? properties[key] : undefined;
    if (!property?.enumerable || !owns(property, "value"))
      invalid("axis components must be enumerable own data properties");
    fields[key] = property.value;
  }
  const x = numberField(fields, "0", 0, -1, 1);
  const y = numberField(fields, "1", 0, -1, 1);
  const z = numberField(fields, "2", 0, -1, 1);
  if (x === 0 && y === 0 && z === 0) invalid("axis must be nonzero");
  return freeze([x, y, z] as const);
}

const cameraPaths = ["fixed", "orbit", ...orbitDirections] as const;
const cameraMotionKeys = ["type", "axis", "angleDeg", ...trackKeys] as const;

function normalizeCameraMotion(camera: Data): NormalizedCameraMotion {
  if (!owns(camera, "motion")) return freeze({ type: "fixed" });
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

export function normalizeConfig(input: unknown): NormalizedConfig {
  const data = readRecord(input, "config", [
    "version",
    "preset",
    "playback",
    "object",
    "camera",
    "material",
  ]);
  if (owns(data, "version")) {
    if (!isInteger(data.version)) invalid("version must be an integer");
    if (data.version !== 1)
      unsupported("Only configuration version 1 is supported");
  }
  const preset = data.preset;
  if (typeof preset !== "string") invalid("A preset name is required");
  if (preset !== "block" && preset !== "orbit")
    unsupported("Unsupported preset");
  if (owns(data, "material")) unsupported("Material overrides are unsupported");
  if (preset === "block" && owns(data, "camera"))
    unsupported("Block uses the fixed analytic view");
  const playback = normalizePlayback(data);
  return preset === "block"
    ? freeze({ version: 1, preset, playback, object: normalizeBlock(data) })
    : freeze({
        version: 1,
        preset,
        playback,
        object: normalizeOrbit(data),
        camera: normalizeCamera(data),
      });
}

export function snapshotConfig(config: NormalizedConfig): NormalizedConfig {
  const playback = { ...config.playback };
  if (config.preset === "block")
    return { ...config, playback, object: { ...config.object } };
  const { motion } = config.camera;
  return {
    ...config,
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
