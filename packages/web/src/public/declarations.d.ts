export type Preset = "block" | "orbit" | "helix" | "crystal" | "wave" | "particle";
export type Direction = "forward" | "reverse";
export type Loop = "repeat" | "pingPong";
export type Easing = "linear" | "easeInOutSine" | "easeInOutCubic";
export type CameraPath =
  | "fixed" | "left" | "right" | "up" | "down"
  | "diagonalRight" | "diagonalLeft" | "swing" | "orbit";

export interface PlaybackSettings {
  readonly speed?: number | undefined;
  readonly direction?: Direction | undefined;
}
export interface TrackSettings {
  readonly durationMs?: number | undefined;
  readonly rate?: number | undefined;
  readonly phase?: number | undefined;
  readonly loop?: Loop | undefined;
  readonly easing?: Easing | undefined;
}

interface GeometryByPreset {
  block: { readonly halfEdge?: number | undefined; readonly gap?: number | undefined };
  orbit: {
    readonly count?: number | undefined;
    readonly radius?: number | undefined;
    readonly size?: number | undefined;
  };
  helix: {
    readonly count?: number | undefined;
    readonly turns?: number | undefined;
    readonly radius?: number | undefined;
    readonly height?: number | undefined;
  };
  crystal: { readonly size?: number | undefined; readonly pulse?: number | undefined };
  wave: {
    readonly count?: number | undefined;
    readonly amplitude?: number | undefined;
    readonly wavelength?: number | undefined;
  };
  particle: {
    readonly count?: number | undefined;
    readonly radius?: number | undefined;
    readonly seed?: number | undefined;
  };
}
type GeometryKey = { [P in Preset]: keyof GeometryByPreset[P] }[Preset];

/** Track and geometry settings of one preset. Other presets' fields are rejected. */
export type ObjectSettings<P extends Preset> = TrackSettings &
  GeometryByPreset[P] & {
    readonly [K in Exclude<GeometryKey, keyof GeometryByPreset[P]>]?: never;
  };

type MovingCameraPath = Exclude<CameraPath, "fixed" | "orbit">;
export type Axis = readonly [number, number, number];
export type CameraMotion =
  | ({ readonly type: "fixed" } & {
      readonly [K in keyof TrackSettings | "axis" | "angleDeg"]?: never;
    })
  | (TrackSettings & { readonly type: MovingCameraPath; readonly axis?: never; readonly angleDeg?: never })
  | (TrackSettings & {
      readonly type: "orbit";
      readonly axis: Axis;
      readonly angleDeg?: number | undefined;
    });

export interface CameraSettings {
  readonly yawDeg?: number | undefined;
  readonly pitchDeg?: number | undefined;
  readonly rollDeg?: number | undefined;
  readonly zoom?: number | undefined;
  readonly motion?: CameraMotion | undefined;
}

/** One optional opaque base color for all presets (ADR-0011). */
export interface AppearanceSettings {
  /** ASCII `#RRGGBB` (either case), uppercase after normalization. Omit for the default palette. */
  readonly baseColor?: string | undefined;
}

/** Versioned, JSON-compatible input. Omit a property (or pass undefined) to use its default. */
export type MotionConfig = {
  [P in Preset]: {
    readonly version?: 1 | undefined;
    readonly preset: P;
    readonly playback?: PlaybackSettings | undefined;
    readonly object?: ObjectSettings<P> | undefined;
    readonly camera?: P extends "block" ? never : CameraSettings | undefined;
    readonly appearance?: AppearanceSettings | undefined;
    /** Material overrides are not supported in v0.1.0. */
    readonly material?: never;
  };
}[Preset];

type Defined<T> = Exclude<T, undefined>;
export type NormalizedTrack = { readonly [K in keyof TrackSettings]-?: Defined<TrackSettings[K]> };
export type NormalizedCameraMotion =
  | { readonly type: "fixed" }
  | (NormalizedTrack & { readonly type: MovingCameraPath })
  | (NormalizedTrack & { readonly type: "orbit"; readonly axis: Axis; readonly angleDeg: number });
export interface NormalizedCamera {
  readonly yawDeg: number;
  readonly pitchDeg: number;
  readonly rollDeg: number;
  readonly zoom: number;
  readonly motion: NormalizedCameraMotion;
}
/** Detached snapshot with an explicit version and every applicable default. Never contains undefined. */
export type NormalizedMotionConfig = {
  [P in Preset]: {
    readonly version: 1;
    readonly preset: P;
    readonly playback: { readonly speed: number; readonly direction: Direction };
    readonly object: NormalizedTrack & { readonly [K in keyof GeometryByPreset[P]]-?: number };
    /** Present only with an explicit base color; omitted for the default palette. */
    readonly appearance?: { readonly baseColor: string };
  } & (P extends "block" ? unknown : { readonly camera: NormalizedCamera });
}[Preset];

export type LoaderStatus = "hidden" | "pending" | "submitted" | "suspended" | "failed" | "destroyed";
export type LoaderErrorCode =
  | "invalid-config" | "unsupported-config" | "invalid-container"
  | "unsupported-environment" | "initialization" | "evaluation"
  | "presentation" | "clock" | "destroyed";
/** Codes that a failed activation can report through getState(). */
export type LoaderFailureCode = "invalid-container" | "initialization" | "evaluation" | "presentation" | "clock";

export interface LoaderState {
  readonly status: LoaderStatus;
  readonly paused: boolean;
  readonly error?: { readonly code: LoaderFailureCode; readonly message: string };
}
export interface CleanupDiagnostic {
  readonly activationId: string;
  readonly code: "cleanup";
  readonly stage: string | null;
  readonly residualResourceStatus: "unknown";
}
export interface LoaderDiagnostics {
  readonly cleanup: readonly CleanupDiagnostic[];
  readonly droppedCleanupCount: number;
}

export interface LoaderOptions {
  /** A connected HTML element of the enrolled document. */
  readonly container: HTMLElement;
  readonly config: MotionConfig;
  /** Integer milliseconds in [0, 60000] before an activation may appear. Default 0. */
  readonly delayMs?: number | undefined;
}

export interface Loader {
  show(): void;
  hide(): void;
  pause(): void;
  resume(): void;
  reset(): void;
  configure(config: MotionConfig): void;
  getConfig(): NormalizedMotionConfig;
  getState(): LoaderState;
  getDiagnostics(): LoaderDiagnostics;
  destroy(): void;
}

/** Unit quaternion of a right-handed active rotation, scalar last. */
export type Orientation = readonly [x: number, y: number, z: number, w: number];
/** A camera base pose. Returned poses are detached copies. */
export interface CameraPose {
  readonly orientation: Orientation;
  /** In [0.25, 1]. */
  readonly zoom: number;
}
export interface CameraTransition {
  readonly target: CameraPose;
  /** Integer milliseconds in [0, 60000]; 0 applies the target immediately. */
  readonly durationMs: number;
  /** Default linear. */
  readonly easing?: Easing | undefined;
}
/** A Loader that also accepts explicit camera commands on spatial presets. */
export interface CameraLoader extends Loader {
  transitionCamera(command: CameraTransition): boolean;
  holdCamera(): CameraPose | null;
  getCameraPose(): CameraPose;
}

export declare class LoaderError extends Error {
  constructor(code: LoaderErrorCode, message: string);
  readonly name: "LoaderError";
  readonly code: LoaderErrorCode;
}
export declare function createLoader(options: LoaderOptions): Loader;
/** Opt-in camera commands (ADR-0011); createLoader is unchanged. */
export declare function createCameraLoader(options: LoaderOptions): CameraLoader;
/** Validates and normalizes without a document. Throws LoaderError. */
export declare function normalizeConfig(config: unknown): NormalizedMotionConfig;
