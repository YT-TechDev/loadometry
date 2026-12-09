# Public API specification (Phase 5A)

Status: **Proposed**, implementation-ready subject to Owner decisions in [ADR-0008](../decisions/ADR-0008-public-api-integration-profile.md) and [ADR-0009](../decisions/ADR-0009-package-wasm-delivery.md). Not frozen and not published. Where an Owner decision is open, this document states the recommended behavior and marks it **[decision]**. The private runtime behavior is governed by the [D1](orbit-d1.md), [D2](motion-d2.md) and [D3](preset-catalog-d3.md) contracts and the [API foundation](../api.md); this specification defines only the public entry around them.

## Module

- Package `loadometry` (working name), ESM only, one entry: `import { createLoader, LoaderError, normalizeConfig } from "loadometry"`.
- Importing has no side effects: no DOM access, fetch, timer, Wasm compilation or global mutation. It is safe in Node and server rendering.
- The Wasm module is embedded in the entry. No asset URL or loader option exists.

## Declarations

This is the normative public declaration. The Phase 5A prototype checks that it is mutually assignable with the private configuration types ([type conformance](../../research/experiments/delivery-5a/type-conformance.ts)).

```ts
export type Preset = "block" | "orbit" | "helix" | "crystal" | "wave" | "particle";
export type Direction = "forward" | "reverse";
export type Loop = "repeat" | "pingPong";
export type Easing = "linear" | "easeInOutSine" | "easeInOutCubic";
export type CameraPath =
  | "fixed" | "left" | "right" | "up" | "down"
  | "diagonalRight" | "diagonalLeft" | "swing" | "orbit";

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
  orbit: { readonly count?: number; readonly radius?: number; readonly size?: number };
  helix: {
    readonly count?: number; readonly turns?: number;
    readonly radius?: number; readonly height?: number;
  };
  crystal: { readonly size?: number; readonly pulse?: number };
  wave: { readonly count?: number; readonly amplitude?: number; readonly wavelength?: number };
  particle: { readonly count?: number; readonly radius?: number; readonly seed?: number };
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
  | (TrackSettings & { readonly type: "orbit"; readonly axis: Axis; readonly angleDeg?: number });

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
  | (NormalizedTrack & { readonly type: "orbit"; readonly axis: Axis; readonly angleDeg: number });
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
    readonly object: NormalizedTrack & { readonly [K in keyof GeometryByPreset[P]]-?: number };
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
  /** A connected HTML element of the document in which the package is enrolled. */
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
```

`getDiagnostics` and `normalizeConfig` are recommended exports **[decision]**. Defaults, ranges and motion semantics are those of the [API foundation](../api.md#json-format) and the D2/D3 contracts. The declaration file is generated from the public entry and must contain no private type.

## `createLoader(options)`

Checks run in this order; the first failure throws synchronously and leaves no state behind:

1. `options.config` is validated and snapshotted (`invalid-config` or `unsupported-config`).
2. `delayMs` is an integer in [0, 60000] or absent (`invalid-config`).
3. The realm is enrolled on the first call that reaches this step (`unsupported-environment` if there is no browser document, a required capability is missing, legacy mutation events exist or, unless iframes are adopted, the window is not top-level **[decision]**). The first attempt's result is final for the package instance.
4. `container` is a connected `HTMLElement` of the enrolled document (`invalid-container`).
5. No live loader of this package instance owns `container` (`invalid-container`).

On success it returns a frozen handle in status `hidden`, with no surface, wake-up or Wasm work. Explicit `undefined` for an optional property is treated as omitted **[decision]**; the current validator rejects it with `invalid-config`.

## Handle operations

All methods are synchronous and return `undefined` except the getters. No method returns a promise, accepts a callback or dispatches an event. Initialization continues asynchronously after `show()` and is observable only through `getState()` and the container.

| Method | Behavior |
| --- | --- |
| `show()` | Requests visibility. Starts a new generation, the optional delay, initialization and the first eligible commit. Idempotent while wanted. After a failure, an explicit call retries with a fresh generation |
| `hide()` | Withdraws synchronously: owned visuals are detached before it returns, pending work cannot publish, explicit pause and timeline are cleared. No-op when hidden |
| `pause()`, `resume()` | Freeze or resume both tracks without a discontinuity. Idempotent |
| `reset()` | While wanted, restores both tracks to the configured initial phases; hidden reset has no effect |
| `configure(config)` | Validates first; on failure throws and keeps the previous configuration and visual. Structural changes (preset, or count for variable-count presets) replace the surface |
| `getConfig()` | Detached `NormalizedMotionConfig`; `JSON.stringify` gives an exportable configuration |
| `getState()` | Detached `LoaderState`. `submitted` means a successful current commit, not physical visibility |
| `getDiagnostics()` | Detached cleanup history (up to 32 entries); readable after `destroy()` |
| `destroy()` | Terminal and idempotent. Withdraws synchronously and releases the container, which another loader may own immediately |

After `destroy()`, `getConfig`, `getState`, `getDiagnostics`, `hide` and `destroy` remain usable; `show`, `pause`, `resume`, `reset` and `configure` throw `destroyed`. The detailed transitions, delay and reduced-motion rules are the [lifecycle table](../api.md#lifecycle-and-updates) and the D2 contract.

## Errors

| Code | Thrown synchronously by | Reported by `getState().error` |
| --- | --- | --- |
| `invalid-config` | `createLoader`, `configure`, `normalizeConfig` | — |
| `unsupported-config` | `createLoader`, `configure`, `normalizeConfig` | — |
| `unsupported-environment` | `createLoader` | — |
| `invalid-container` | `createLoader` | When the container or surface is lost |
| `destroyed` | Mutating methods after `destroy()` | — |
| `initialization`, `evaluation`, `presentation`, `clock` | — | Failed activation; visuals withdrawn; `show()` may retry |

Messages are human-readable and not part of the compatibility contract. Detect errors with `error.name === "LoaderError"` and `error.code`; `instanceof` fails across duplicate package copies. Cleanup failures never throw and never change state; they appear in `getDiagnostics()`.

## Environment

- **Server rendering.** Import and `normalizeConfig` work. `createLoader` throws `unsupported-environment` after validating the configuration, so invalid configurations report the same code on the server and in the browser.
- **Browser floor.** Capability-based; see [ADR-0009](../decisions/ADR-0009-package-wasm-delivery.md#browser-floor).
- **Trust.** The application realm is trusted (Profile B). The package does not defend against scripts that replace browser built-ins before the first `createLoader()` call.
- **Documents.** Containers must belong to the enrolled document. Iframes **[decision]**. Back/forward cache: loaders survive a persisted `pagehide` **[decision]**; otherwise they are destroyed and the page must reload.
- **One package copy.** Multiple copies in one page are unsupported.

## CSP

Required: `script-src` with `'wasm-unsafe-eval'` (or `'unsafe-eval'`). Not required: `connect-src`, inline scripts or Trusted Types policies. Styles: if the surface amendment S-1 is adopted, no style exception is needed; otherwise `style-src-attr 'unsafe-inline'` is required, and without it Orbit draws nothing while reporting `submitted` **[decision]**.

## Accessibility

The loader is decorative: its mount is `aria-hidden`, `inert`, unfocusable and pointer-transparent, inside a closed shadow root. It never announces anything. The application owns the accessible status, `aria-busy`, focus and completion messages. Reduced motion is followed automatically with a static pose and no recurring work.

## Examples

### Vanilla TypeScript

```ts
import { createLoader } from "loadometry";

const status = document.querySelector<HTMLElement>("#status")!;
const loader = createLoader({
  container: document.querySelector<HTMLElement>("#spinner")!, // e.g. 48 × 48 px
  config: { preset: "orbit", object: { count: 6 } },
});

async function save(data: FormData) {
  status.textContent = "Saving…"; // the application owns the message
  loader.show();
  try {
    await fetch("/api/save", { method: "POST", body: data });
    status.textContent = "Saved";
  } finally {
    loader.hide(); // synchronous; never waits for the animation
  }
}
// On teardown: loader.destroy();
```

### Configuration from the playground

```ts
import { createLoader, normalizeConfig } from "loadometry";

const config = normalizeConfig(JSON.parse(text)); // throws LoaderError on bad input
const loader = createLoader({ container, config });
const exported = JSON.stringify(loader.getConfig());
```

### React

Create the loader in an effect and destroy it in the cleanup. StrictMode's setup, cleanup and setup on the same container works because `destroy()` releases the container synchronously (verified with React 19.3.1 in Chromium).

```tsx
import { createLoader, type Loader, type MotionConfig } from "loadometry";
import { useEffect, useRef } from "react";

export function Spinner({ busy, config }: { busy: boolean; config: MotionConfig }) {
  const container = useRef<HTMLDivElement>(null);
  const loader = useRef<Loader | null>(null);
  useEffect(() => {
    const handle = createLoader({ container: container.current!, config });
    loader.current = handle;
    return () => {
      handle.destroy();
      loader.current = null;
    };
  }, [config.preset]); // structural changes: recreate or call configure()
  useEffect(() => {
    if (busy) loader.current?.show();
    else loader.current?.hide();
  }, [busy]);
  return <div ref={container} style={{ width: 48, height: 48 }} />;
}
```

### Next.js (App Router)

NOT VERIFIED in Phase 5A. Use a client component; the package import is safe during server rendering, and the loader is created only in the effect.

```tsx
"use client";
export { Spinner } from "./spinner"; // the React component above
```

## Compatibility

- The configuration format is version 1. A later incompatible format uses a new version number.
- The package stays `0.x` and unpublished until a release decision. The API is not frozen by this document.
- Not part of v0.1.0: material, renderer or backend selection, custom geometry, preload, events, callbacks, progress values, a global configuration, CommonJS, an external Wasm option, module sharing and an early-bootstrap entry.

## Differences from the API foundation

The [API foundation](../api.md) sketch differs from this specification as follows; ADR-0008 proposes the amendments.

| Foundation sketch | This specification |
| --- | --- |
| `Material` in `Common` | `material?: never` (P-7) |
| `ErrorCode` includes `cleanup` | Cleanup is diagnostics only; adds `unsupported-environment` (P-6) |
| `getConfig(): MotionConfig` | `getConfig(): NormalizedMotionConfig` |
| `getState().error.code: ErrorCode` | `LoaderFailureCode` |
| No `getDiagnostics` | Public read-only diagnostics **[decision]** |
| `camera` allowed for every preset | Block has no camera (as the runtime already enforces) |
