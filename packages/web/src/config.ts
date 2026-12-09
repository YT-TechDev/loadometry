import { descriptor, freeze, uncurry } from "./intrinsics.js";
import { orbitDisjoint } from "./orbit-domain.js";

type FixedPlayback = Readonly<{ speed?: 1; direction?: "forward" }>;
type Track<Loop, Easing> = Readonly<{
  durationMs?: number;
  rate?: 1;
  phase?: 0;
  loop?: Loop;
  easing?: Easing;
}>;
type BlockObject = Track<"pingPong", "linear" | "easeInOutSine"> &
  Readonly<{ halfEdge?: number; gap?: number }>;
type OrbitObject = Track<"repeat", "linear"> &
  Readonly<{ count?: number; radius?: number; size?: number }>;
type BlockInput = BlockObject &
  Readonly<{ count?: never; radius?: never; size?: never }>;
type OrbitInput = OrbitObject & Readonly<{ halfEdge?: never; gap?: never }>;

type CommonConfig = Readonly<{ version?: 1; playback?: FixedPlayback }>;

export type MotionConfig = CommonConfig &
  (
    | Readonly<{ preset: "block"; object?: BlockInput }>
    | Readonly<{ preset: "orbit"; object?: OrbitInput }>
  );

export type NormalizedConfig = Readonly<{
  version: 1;
  playback: Required<FixedPlayback>;
}> &
  (
    | Readonly<{ preset: "block"; object: Required<BlockObject> }>
    | Readonly<{ preset: "orbit"; object: Required<OrbitObject> }>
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
const owns = Object.hasOwn;
const ownKeys = Reflect.ownKeys;
const isArray = Array.isArray;
const isFiniteNumber = Number.isFinite;
const isInteger = Number.isInteger;
const includes = uncurry(Array.prototype.includes);
const functionSource = uncurry(Function.prototype.toString);
const objectSource = functionSource(Object);

type Data = Record<string, unknown>;

function invalid(message: string): never {
  throw new LoaderConfigError("invalid-config", message);
}

function unsupported(message: string): never {
  throw new LoaderConfigError("unsupported-config", message);
}

function plainPrototype(prototype: object | null): boolean {
  if (prototype === null || prototype === objectPrototype) return true;
  if (getPrototypeOf(prototype) !== null) return false;
  // JSON data can originate in another realm with a different Object.prototype.
  const field = descriptor(prototype, "constructor");
  const candidate = field && owns(field, "value") ? field.value : undefined;
  return (
    typeof candidate === "function" &&
    functionSource(candidate) === objectSource &&
    descriptor(candidate, "prototype")?.value === prototype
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

function fixedChoice<T extends string>(
  data: Data,
  key: string,
  supported: T,
  choices: readonly string[],
): T {
  if (choice(data, key, supported, choices) !== supported) {
    unsupported(`${key} must be ${supported} in this preset`);
  }
  return supported;
}

function normalizePlayback(data: Data): Required<FixedPlayback> {
  const playback = member(data, "playback", ["speed", "direction"]);
  if (numberField(playback, "speed", 1, 0.1, 5) !== 1) {
    unsupported("playback.speed must be 1 in D1");
  }
  return freeze({
    speed: 1,
    direction: fixedChoice(playback, "direction", "forward", [
      "forward",
      "reverse",
    ]),
  });
}

const trackKeys = ["durationMs", "rate", "phase", "loop", "easing"] as const;
const blockKeys = [...trackKeys, "halfEdge", "gap"] as const;
const orbitKeys = [...trackKeys, "count", "radius", "size"] as const;

function normalizeTrack(
  data: Data,
): Readonly<{ durationMs: number; rate: 1; phase: 0 }> {
  const durationMs = numberField(data, "durationMs", 1500, 1, 4_294_967, true);
  const rate = numberField(data, "rate", 1, 0.1, 5);
  const phase = numberField(data, "phase", 0, 0, 1);
  if (phase === 1) invalid("phase must be less than 1");
  if (rate !== 1 || phase !== 0) {
    unsupported("D1 requires object.rate 1 and object.phase 0");
  }
  return { durationMs, rate: 1, phase: 0 };
}

const loopChoices = ["repeat", "pingPong"] as const;
const easingChoices = ["linear", "easeInOutSine", "easeInOutCubic"] as const;

function normalizeBlock(data: Data): Required<BlockObject> {
  const object = member(data, "object", blockKeys);
  const easing = choice(object, "easing", "easeInOutSine", easingChoices);
  if (easing === "easeInOutCubic")
    unsupported("Block does not support cubic easing");
  return freeze({
    ...normalizeTrack(object),
    loop: fixedChoice(object, "loop", "pingPong", loopChoices),
    easing,
    halfEdge: numberField(object, "halfEdge", 0.5, 1 / 1024, 1),
    gap: numberField(object, "gap", 0.75, 0, 4),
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
    ...normalizeTrack(object),
    loop: fixedChoice(object, "loop", "repeat", loopChoices),
    easing: fixedChoice(object, "easing", "linear", easingChoices),
    count,
    radius,
    size,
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
  if (owns(data, "camera") || owns(data, "material")) {
    unsupported("D1 uses a fixed preset view and material");
  }
  const playback = normalizePlayback(data);
  return preset === "block"
    ? freeze({ version: 1, preset, playback, object: normalizeBlock(data) })
    : freeze({ version: 1, preset, playback, object: normalizeOrbit(data) });
}

export function snapshotConfig(config: NormalizedConfig): NormalizedConfig {
  const playback = { ...config.playback };
  return config.preset === "block"
    ? { ...config, playback, object: { ...config.object } }
    : { ...config, playback, object: { ...config.object } };
}
