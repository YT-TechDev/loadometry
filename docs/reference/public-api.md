# Public API reference

Reference for the public entry of the published `loadometry@0.1.0` package. The normative contract is the [public API specification](../specifications/public-api-5a.md) with [ADR-0008](../decisions/ADR-0008-public-api-integration-profile.md) and [ADR-0009](../decisions/ADR-0009-package-wasm-delivery.md). If this page and the specification differ, the specification governs. The API is provisional.

New to Loadometry? Start with the [README](../../README.md) quick start and the [preset guide](../guides/presets.md).

## Contents

- [Module](#module)
- [createLoader](#createloaderoptions)
- [Loader](#loader)
- [Configuration](#configuration)
- [normalizeConfig](#normalizeconfigconfig)
- [Errors](#errors)
- [Lifecycle ownership and cleanup](#lifecycle-ownership-and-cleanup)
- [Environment](#environment)
- [Camera commands (unreleased)](#camera-commands-unreleased)
- [Not in v0.1.0](#not-in-v010)

## Module

```ts
import { createLoader, normalizeConfig, LoaderError } from "loadometry";
```

| Export | Kind | Purpose |
| --- | --- | --- |
| `createLoader(options)` | function | Creates a hidden loader that owns one container |
| `normalizeConfig(config)` | function | Validates a configuration and returns its normalized form. Works without a document |
| `LoaderError` | class | Typed error for loader and configuration failures |

There is no default export. The package also exports TypeScript types (`MotionConfig`, `NormalizedMotionConfig`, `Loader`, `LoaderOptions`, `LoaderState`, `LoaderStatus`, `LoaderErrorCode`, `LoaderFailureCode`, `LoaderDiagnostics`, `CleanupDiagnostic` and the configuration building blocks listed in the [specification](../specifications/public-api-5a.md#declarations)).

- ESM only, one entry, no runtime dependencies. The WebAssembly module is embedded, so there is no asset to host and no loader option for one.
- Importing performs no DOM access, network request, timer, animation scheduling, Wasm compilation or global mutation. It is safe in Node.js and in server rendering.
- Use one copy of the package per page. Multiple copies are unsupported.

## createLoader(options)

```ts
function createLoader(options: LoaderOptions): Loader;

interface LoaderOptions {
  readonly container: HTMLElement;     // a connected element of the enrolled document
  readonly config: MotionConfig;       // see Configuration
  readonly delayMs?: number | undefined; // integer ms in [0, 60000]; default 0
}
```

`createLoader` returns a **frozen** handle in status `hidden`. It draws nothing, schedules nothing and compiles no Wasm until `show()`.

`delayMs` is the time between `show()` and the first moment the loader may appear. Use it to avoid a flash for fast operations. Time spent in the delay and in initialization does not advance the animation.

Options are validated as plain own data: an unknown option key or an accessor throws `invalid-config`, and so does a missing own `container` or `config`.

### Creation order and errors

Checks run in this order. The first failure throws a `LoaderError` synchronously, so an invalid configuration reports `invalid-config` or `unsupported-config` even on a server or with a bad container.

| Step | Check | Code on failure |
| --- | --- | --- |
| 1 | Options shape, configuration and `delayMs` | `invalid-config`, `unsupported-config` |
| 2 | A global browser `document` exists | `unsupported-environment` |
| 3 | First-use enrollment of the realm (first valid call only) | `unsupported-environment` (terminal) |
| 4 | Enrollment is still live | `unsupported-environment` (terminal) |
| 5 | `container` is a connected `HTMLElement` of the enrolled document | `invalid-container` |
| 6 | No live loader already owns `container` | `invalid-container` |
| 7 | Handle construction | `initialization` (unexpected internal failure) |

Only a call that passes steps 1 and 2 can enroll. After a failed enrollment (step 3) or revocation (step 4) every later `createLoader` call throws `unsupported-environment`; reloading the page is the recovery. A failed step 5 or 6 keeps the enrollment, so a later call with a valid container can succeed.

## Loader

All methods are synchronous. None returns a promise, accepts a callback or dispatches an event. Initialization continues asynchronously after `show()` and is observable through `getState()` and the container.

| Method | Behavior |
| --- | --- |
| `show()` | Requests visibility: optional delay, initialization, first presentation. Idempotent while wanted. After a failure, an explicit call retries |
| `hide()` | Withdraws the loader **synchronously**: owned visuals are detached before it returns and pending work cannot publish later. Clears an explicit pause and the timeline. A later `show()` starts from the configured initial phases. No-op when hidden |
| `pause()` / `resume()` | Freeze or resume object and camera motion without a jump. Idempotent. Before the first presentation only the pause flag changes |
| `reset()` | While shown, restores object and camera to their configured initial phases. No effect while hidden |
| `configure(config)` | Replaces the whole configuration (omitted fields return to defaults). Validates first: on failure it throws and keeps the previous configuration, state and visual. Works on hidden and shown loaders |
| `getConfig()` | Returns a detached `NormalizedMotionConfig` with explicit defaults. `JSON.stringify(loader.getConfig())` is an exportable configuration |
| `getState()` | Returns a detached `LoaderState` |
| `getDiagnostics()` | Returns a detached cleanup history; readable after `destroy()` |
| `destroy()` | Terminal and idempotent. Withdraws synchronously and releases the container, which another loader may own immediately |

`configure()` keeps the animation timeline for non-structural edits. A **structural** change (a different `preset`, or a different `count` for Orbit, Helix, Wave and Particle) withdraws the old visual synchronously and starts a new activation while the loader stays wanted: a shown loader presents the new configuration without another `show()`, after a fresh delay and initialization with no visual in between (status `suspended` or `pending`). Do not expect a continuous visual across a structural change.

After `destroy()`, or after the package revokes its enrollment, `getConfig`, `getState`, `getDiagnostics`, `hide` and `destroy` still work; `show`, `pause`, `resume`, `reset` and `configure` throw `destroyed`.

### State

```ts
interface LoaderState {
  readonly status: LoaderStatus;
  readonly paused: boolean;
  readonly error?: { readonly code: LoaderFailureCode; readonly message: string };
}
```

| `status` | Meaning |
| --- | --- |
| `hidden` | Not wanted. No visual and no scheduled work |
| `pending` | Wanted; waiting for the delay or initialization |
| `submitted` | The current presentation was committed. This is not a guarantee of physical visibility |
| `suspended` | Wanted but not drawable right now: a zero-size container, a hidden document, or the short initialization interval after a first `show()` or a structural `configure()`. Do not treat it as final; wait for `submitted` |
| `failed` | An activation failed. Visuals are withdrawn. `error` is set. `show()` retries |
| `destroyed` | Terminal |

`error.code` is one of `invalid-container`, `initialization`, `evaluation`, `presentation` or `clock`. Poll `getState()` if you want to react to a failed activation; there are no events. Messages are for humans and are not a compatibility contract.

### Diagnostics

`getDiagnostics()` returns `{ cleanup, droppedCleanupCount }`. Each `cleanup` entry records a failed cleanup step (`activationId`, `code: "cleanup"`, `stage`, `residualResourceStatus: "unknown"`). Cleanup failures never throw and never change `getState()`. The handle keeps the 32 most recent entries and counts the rest in `droppedCleanupCount`.

## Configuration

A configuration is versioned, JSON-compatible data. The simplest valid configuration is `{ preset: "orbit" }`.

```ts
// Simplified sketch; the exact declarations are in the specification.
type MotionConfig = {
  version?: 1;
  preset: "block" | "orbit" | "helix" | "crystal" | "wave" | "particle";
  playback?: { speed?: number; direction?: "forward" | "reverse" };
  object?: TrackSettings & /* the preset's geometry fields */;
  camera?: CameraSettings;   // not available for "block"
  // material: not supported in v0.1.0
};
```

(Every optional field also accepts an explicit `undefined`, which means "use the default".) Exact declarations: [specification](../specifications/public-api-5a.md#declarations). Preset-specific geometry and capabilities are in the [preset guide](../guides/presets.md).

### Units and ranges

All numbers are finite. Bounds are inclusive unless stated otherwise. Angles are in degrees; durations are in milliseconds of logical animation time.

| Field | Default | Domain |
| --- | --- | --- |
| `version` | `1` | `1` |
| `playback.speed` | `1` | 0.1 – 5 |
| `playback.direction` | `"forward"` | `"forward"`, `"reverse"` |
| `object.durationMs` | `1500` | integer, 1 – 4,294,967 (one traversal) |
| `object.rate` | `1` | 0.1 – 5 (local multiplier on `playback.speed`) |
| `object.phase` | `0` | 0 ≤ phase < 1 (initial cycle position) |
| `object.loop` | Block `"pingPong"`, others `"repeat"` | `"repeat"`, `"pingPong"` |
| `object.easing` | Block `"easeInOutSine"`, others `"linear"` | `"linear"`, `"easeInOutSine"`, `"easeInOutCubic"` |
| `camera.yawDeg`, `pitchDeg`, `rollDeg` | 20, 25, 0 | −360 – 360 each |
| `camera.zoom` | `1` | 0.25 – 1 |
| `camera.motion` | `{ type: "fixed" }` | see below |
| `delayMs` (option) | `0` | integer, 0 – 60000 |

The track fields (`durationMs`, `rate`, `phase`, `loop`, `easing`) apply to `object` and to every moving `camera.motion`. A camera track defaults to `durationMs: 5000`.

`camera.motion` is one of:

| `type` | Fields | Notes |
| --- | --- | --- |
| `"fixed"` | none | No other field is allowed |
| `"left"`, `"right"`, `"up"`, `"down"`, `"diagonalRight"`, `"diagonalLeft"` | track fields | Default `loop: "repeat"` |
| `"swing"` | track fields | Default `loop: "pingPong"`; `repeat` is `unsupported-config` |
| `"orbit"` | `axis` (required), `angleDeg`, track fields | `axis` is three numbers in [−1, 1], not all zero. `angleDeg` is 0 – 360, default 360. A partial angle (strictly between 0 and 360) defaults to `pingPong` and rejects `repeat` |

Camera paths that do not close on themselves reject `repeat` with `unsupported-config`. Block has no `camera` field.

### Admission

The validator accepts plain JSON-compatible own data. It rejects, with `invalid-config`: unknown keys, another preset's geometry fields, accessors, inherited settings, symbol keys, cycles and non-JSON values. A recognized optional property whose value is `undefined` is treated as omitted. `undefined` is still rejected where the field itself is not allowed (an unknown key, Block `camera`, `material`, a required field, a field that the chosen camera motion excludes). Proxy inputs are outside the security model.

TypeScript cannot express every runtime rule. Out-of-range numbers, Orbit disjointness, a zero axis and unknown keys on non-literal objects type-check and are rejected at runtime, so always handle `LoaderError`. See the [static and runtime differences](../specifications/public-api-5a.md#admission).

Orbit requires `size ≤ radius / 2` at every supported count. For `count ≥ 6`, it also requires `size < radius × lowerBound(sin(π / count))`. The cutoff uses a binary64 lower-bound table and rounds the product to nearest-even. Use `normalizeConfig` for the authoritative result near the boundary.

### Normalized configuration

`getConfig()` and `normalizeConfig()` return the same shape: `version: 1`, every applicable default made explicit, no `undefined` values, and no `camera` for Block. Passing a normalized snapshot back to `configure()` or `createLoader()` is valid.

## normalizeConfig(config)

```ts
function normalizeConfig(config: unknown): NormalizedMotionConfig;
```

Validates untrusted input (for example parsed JSON) and returns the normalized configuration. It needs no document and enrolls nothing, so it is safe on a server. It throws `LoaderError` with `invalid-config` or `unsupported-config`.

```ts
import { LoaderError, normalizeConfig } from "loadometry";

try {
  const config = normalizeConfig(JSON.parse(text));
  // config.preset, config.playback, config.object ...
} catch (error) {
  if (error instanceof LoaderError) console.warn(error.code);
  else throw error;
}
```

## Errors

`LoaderError` extends `Error`. Direct construction takes `new LoaderError(code, message)` with a listed `LoaderErrorCode` and a primitive string. It sets `name` to `"LoaderError"`, preserves the supplied `message` and exposes `code` as an enumerable, non-writable, non-configurable own property. A missing or invalid argument throws a native `TypeError` without coercion. The inherited Error-style constructor is no longer supported.

Library-generated messages may change.

| Code | Thrown by | Meaning |
| --- | --- | --- |
| `invalid-config` | `createLoader`, `configure`, `normalizeConfig` | Malformed value, unknown key, out-of-range number, Orbit separation violation |
| `unsupported-config` | `createLoader`, `configure`, `normalizeConfig` | Valid shape the package does not support: unknown preset, Block `camera`, any `material`, `repeat` on a non-closing path |
| `unsupported-environment` | `createLoader` | No browser document, failed or revoked enrollment, or a missing required capability |
| `invalid-container` | `createLoader`; `getState().error` | Container not connected, wrong document, already owned, or lost later |
| `initialization` | `createLoader`; `getState().error` | Unexpected internal failure |
| `evaluation`, `presentation`, `clock` | `getState().error` | A failed activation. Visuals are withdrawn; `show()` may retry |
| `destroyed` | mutating methods | Called after `destroy()` or revocation |

Detect errors with `error.name === "LoaderError"` and `error.code`. `instanceof LoaderError` fails across duplicate copies of the package.

## Lifecycle ownership and cleanup

- **One loader per container.** A container has at most one live loader of the package. A second `createLoader` on it throws `invalid-container` until the first is destroyed.
- **The loader renders only inside its container.** It adds a decorative, `aria-hidden`, inert, pointer-transparent mount inside a closed shadow root. Layout, focus, accessible status and `aria-busy` stay with the application. Do not rely on, style or query the container's internal markup.
- **You own teardown.** Call `destroy()` when the component or page goes away. It releases the container synchronously, so StrictMode-style setup, cleanup and setup on the same element works.
- **Hide before completion is free.** `hide()` and `destroy()` withdraw synchronously and the loader never delays your application. Do not wait for an animation to finish.
- **Removing the container** from the document retires that loader. Observed in headless Chromium: `getState()` then reports status `destroyed` with `error.code` `invalid-container`, and the handle cannot be reused. Create a new loader for a new container. Calling `destroy()` is still safe and idempotent.
- **Pagehide.** A page that is unloaded without entering the back/forward cache revokes the package instance and destroys every loader. Back/forward cache restoration and iframes are conditionally adopted and are covered in the [environment guide](../guides/environment.md).

## Environment

Summarized here; details and limits are in the [environment guide](../guides/environment.md).

- Server rendering: import and `normalizeConfig` work; `createLoader` throws `unsupported-environment` after validating the options.
- Browser support is capability-based. No browser version is claimed as supported before Phase 6.
- Content Security Policy: `'wasm-unsafe-eval'` in `script-src`. No `'unsafe-eval'`, inline script, `connect-src` or style exception is needed.
- Reduced motion is followed automatically with a static pose.
- The application realm and its scripts are trusted (Profile B).

## Camera commands (unreleased)

Not in a published release. [ADR-0011](../decisions/ADR-0011-v020-contract-architecture.md) adds an opt-in `createCameraLoader(options)` to the development entry; `createLoader` is unchanged. It returns a `CameraLoader` with `transitionCamera(command)`, `holdCamera()` and `getCameraPose()`. The surface, errors and the R1-01 representation boundary are in the [specification amendment](../specifications/public-api-5a.md#camera-commands-adr-0011); a minimal application-owned interaction is in [examples/camera-interaction](../../examples/camera-interaction/README.md).

## Not in v0.1.0

Material or color overrides, renderer or backend selection, custom geometry, preload, events, callbacks, progress values, global configuration, CommonJS, an external Wasm option, Wasm module sharing and an early-bootstrap entry. Loading progress is never modeled: the loader is a decorative visual, not a progress indicator.
