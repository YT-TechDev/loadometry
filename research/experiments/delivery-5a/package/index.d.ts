// Phase 5A disposable prototype of the proposed public declaration.
// It is research evidence for docs/specifications/public-api-5a.md, not a
// frozen or published API. It must stay structurally equivalent to the
// private configuration types (see type-conformance.ts).

export type Preset =
  | "block"
  | "orbit"
  | "helix"
  | "crystal"
  | "wave"
  | "particle";
export type Direction = "forward" | "reverse";
export type Loop = "repeat" | "pingPong";
export type Easing = "linear" | "easeInOutSine" | "easeInOutCubic";
export type CameraPath =
  | "fixed"
  | "left"
  | "right"
  | "up"
  | "down"
  | "diagonalRight"
  | "diagonalLeft"
  | "swing"
  | "orbit";

export interface PlaybackSettings {
  readonly speed?: number;
  readonly direction?: Direction;
}

export interface TrackSettings {
  readonly durationMs?: number;
  readonly rate?: number;
  readonly phase?: number;
  readonly loop?: Loop;
  readonly easing?: Easing;
}

interface GeometryByPreset {
  block: { readonly halfEdge?: number; readonly gap?: number };
  orbit: {
    readonly count?: number;
    readonly radius?: number;
    readonly size?: number;
  };
  helix: {
    readonly count?: number;
    readonly turns?: number;
    readonly radius?: number;
    readonly height?: number;
  };
  crystal: { readonly size?: number; readonly pulse?: number };
  wave: {
    readonly count?: number;
    readonly amplitude?: number;
    readonly wavelength?: number;
  };
  particle: {
    readonly count?: number;
    readonly radius?: number;
    readonly seed?: number;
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
  | (TrackSettings & {
      readonly type: MovingCameraPath;
      readonly axis?: never;
      readonly angleDeg?: never;
    })
  | (TrackSettings & {
      readonly type: "orbit";
      readonly axis: Axis;
      readonly angleDeg?: number;
    });

export interface CameraSettings {
  readonly yawDeg?: number;
  readonly pitchDeg?: number;
  readonly rollDeg?: number;
  readonly zoom?: number;
  readonly motion?: CameraMotion;
}

/** Versioned, JSON-compatible input. Omit a property to use its default. */
export type MotionConfig = {
  [P in Preset]: {
    readonly version?: 1;
    readonly preset: P;
    readonly playback?: PlaybackSettings;
    readonly object?: ObjectSettings<P>;
    readonly camera?: P extends "block" ? never : CameraSettings;
    /** Material overrides are not supported in v0.1.0. */
    readonly material?: never;
  };
}[Preset];

export type NormalizedTrack = { readonly [K in keyof TrackSettings]-?: NonNullable<TrackSettings[K]> };
export type NormalizedCameraMotion =
  | { readonly type: "fixed" }
  | (NormalizedTrack & { readonly type: MovingCameraPath })
  | (NormalizedTrack & {
      readonly type: "orbit";
      readonly axis: Axis;
      readonly angleDeg: number;
    });
export interface NormalizedCamera {
  readonly yawDeg: number;
  readonly pitchDeg: number;
  readonly rollDeg: number;
  readonly zoom: number;
  readonly motion: NormalizedCameraMotion;
}

/** Detached snapshot with an explicit version and every applicable default. */
export type NormalizedMotionConfig = {
  [P in Preset]: {
    readonly version: 1;
    readonly preset: P;
    readonly playback: { readonly speed: number; readonly direction: Direction };
    readonly object: NormalizedTrack & {
      readonly [K in keyof GeometryByPreset[P]]-?: number;
    };
  } & (P extends "block" ? unknown : { readonly camera: NormalizedCamera });
}[Preset];

export type LoaderStatus =
  | "hidden"
  | "pending"
  | "submitted"
  | "suspended"
  | "failed"
  | "destroyed";

export type LoaderErrorCode =
  | "invalid-config"
  | "unsupported-config"
  | "invalid-container"
  | "unsupported-environment"
  | "initialization"
  | "evaluation"
  | "presentation"
  | "clock"
  | "destroyed";

/** Codes that a failed activation can report through getState(). */
export type LoaderFailureCode =
  | "invalid-container"
  | "initialization"
  | "evaluation"
  | "presentation"
  | "clock";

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
  /** A connected HTML element of the document in which the package was loaded. */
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

export declare class LoaderError extends Error {
  readonly name: "LoaderError";
  readonly code: LoaderErrorCode;
}

export declare function createLoader(options: LoaderOptions): Loader;

/** Validates and normalizes without a document. Throws LoaderError. */
export declare function normalizeConfig(config: unknown): NormalizedMotionConfig;
