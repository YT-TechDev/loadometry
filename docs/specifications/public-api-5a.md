# Public API specification (Phase 5A-R2)

Status: **Adopted** for Phase 5B implementation with the Accepted [ADR-0008](../decisions/ADR-0008-public-api-integration-profile.md) and [ADR-0009](../decisions/ADR-0009-package-wasm-delivery.md) ([PR #17](https://github.com/YT-TechDev/loadometry/pull/17), merge commit `c68301b5ef429c5b4f397cefb3283bf62af9bae6`). Not frozen and not published. Former Owner-decision markers now read **(adopted)**, or **(adopted conditionally)** for iframes and the back/forward cache, which become supported behavior only if their Phase 5B acceptance passes. Private runtime behavior is governed by the [D1](orbit-d1.md), [D2](motion-d2.md) and [D3](preset-catalog-d3.md) contracts and the [API foundation](../api.md); this specification defines the public entry around them. Phase 5A-R1 corrected the React example, admission of explicit `undefined`, creation and enrollment states, the trust boundary and the CSP statement ([correction summary](../../research/evidence/phase-5a-r1/README.md)). Phase 5A-R2 replaced the serialized change key in the React example with reference-based change detection ([correction summary](../../research/evidence/phase-5a-r2/README.md)).

**ADR-0011 amendment (Phase 8F-2).** [ADR-0011](../decisions/ADR-0011-v020-contract-architecture.md) adds the opt-in `createCameraLoader` export, its `CameraLoader` handle and the `Orientation`, `CameraPose` and `CameraTransition` declarations below. `createLoader`, its handle and the configuration format are unchanged. The camera semantics are the accepted [camera contract](v020-design/camera-lifecycle.md), [operation/fault matrix](v020-design/command-faults.md) and [developer-experience contract](v020-design/api-dx.md); this document records only their public surface. Not yet release-qualified.

**ADR-0011 amendment (Phase 8F-3).** The configuration gains the optional `appearance` leaf (`AppearanceSettings`, one `baseColor`) on every preset, and normalized snapshots carry `appearance: { baseColor }` only when an explicit color is in effect. Configuration version 1, both factories and their handles are otherwise unchanged. Admission, normalization, paint ownership and role derivation are the accepted [appearance contract](v020-design/appearance.md) and [developer-experience contract](v020-design/api-dx.md#config-admission-and-round-trips). Role coefficients remain provisional pending Owner visual approval. Not yet release-qualified.

## Module

- Package `loadometry` (working name), ESM only, one entry: `import { createLoader, LoaderError, normalizeConfig } from "loadometry"`, plus the opt-in `createCameraLoader` (ADR-0011).
- **Side-effect-free import** means that evaluating the module performs no DOM read or mutation, resource acquisition, network request, timer or animation scheduling, Wasm decoding or compilation, enrollment, or global or prototype mutation. Module evaluation still runs JavaScript: it defines functions and frozen tables and keeps references to JavaScript intrinsics such as `Object.freeze` and `WeakMap.prototype.get`. It is safe in Node and server rendering.
- The Wasm module is embedded in the entry. No asset URL or loader option exists.

## Declarations

This is the normative public declaration. A recognized optional property is declared `?: T | undefined`, so explicit `undefined` type-checks the same way whether or not the consumer enables `exactOptionalPropertyTypes`, matching the proposed runtime rule ([Admission](#admission)). Fields that a variant excludes are declared `?: never`.

```ts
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
```

`getDiagnostics` and `normalizeConfig` are exports **(adopted)**. The declaration file is generated from the public entry and must contain no private type. Defaults, ranges and motion semantics are those of the [API foundation](../api.md#json-format) and the D2/D3 contracts. A Phase 5A-R1 check type-checks this block under both `exactOptionalPropertyTypes` settings ([type check](../../research/experiments/delivery-5a/r1-types/README.md)).

## Admission

The configuration validator admits plain JSON-compatible own data: objects whose prototype is `Object.prototype` or `null`, an array for `axis`, finite numbers and strings. It rejects accessors, inherited settings, symbol keys, invalid descriptors, cycles, unknown keys and non-JSON values (current behavior; see the [API foundation](../api.md#json-format)). Validation precedes any acquisition or replacement and copies admitted values into owned data.

**Explicit `undefined` (P-8) (adopted).** An own property whose value is `undefined` is treated exactly as if it were absent if and only if all of these hold:

1. it is an own data property (not an accessor) with an otherwise admissible descriptor;
2. its key is recognized by the configuration variant selected by `preset` (and, inside `camera.motion`, by the selected `type`);
3. the property is optional in that variant;
4. the containing object otherwise satisfies every admission rule above.

The validator decides admissibility first and treats the value as omitted only afterwards; it never deletes `undefined` properties before validation. Therefore these remain rejected, with the code the same key would produce with a defined value: an unknown key, another preset's geometry field, Block `camera`, `material`, a required property (`preset`, orbit-motion `axis`), a field that the selected camera motion excludes (for example `durationMs` on `fixed`) and any accessor. Normalized snapshots (`getConfig()`, `normalizeConfig()`) never contain `undefined`, and exported JSON never carries the property.

**Options.** `createLoader` options are admitted with the same rules: a plain object with own data properties `container` (required), `config` (required) and `delayMs` (optional). `delayMs: undefined` means 0. An unknown option key or an accessor is `invalid-config`. A missing own `container` (absent, inherited or an accessor) is an options-shape failure, `invalid-config` at step 1, before enrollment; an own `container` whose value is `undefined` is admitted here and judged at step 2 or 5 (clarified in [Phase 5B-R1](../../research/evidence/phase-5b-r1/README.md)). The Phase 5A prototype read options with ordinary property access and ignored unknown keys; Phase 5B implements this rule.

**Limits.** The validator reads untrusted objects through captured reflection operations. It cannot reliably detect or isolate a hostile `Proxy`; proxy traps run during validation and are outside the security model, as for the private runtime.

**Static and runtime differences.** TypeScript cannot express every runtime rule. Known differences:

| Case | TypeScript | Runtime |
| --- | --- | --- |
| Excluded field with explicit `undefined` (`camera: undefined` on Block, `material: undefined`, foreign geometry) and `exactOptionalPropertyTypes` off | Accepted (`?: never` admits `undefined`) | Rejected |
| Same, with `exactOptionalPropertyTypes` on | Rejected | Rejected |
| Unknown key in a non-literal object | Accepted (no excess-property check) | Rejected |
| Ranges, integers, Orbit disjointness, nonzero axis, `baseColor` format (`#RRGGBB`) | Accepted if the type matches | Rejected |
| Accessors, inherited values, symbols, cycles, proxies | Not expressible | Rejected (proxies: no guarantee) |

The [Phase 5B acceptance matrix](../phase-5b-plan.md#p-8-admission-matrix) lists the admissible and rejected cases and the current behavior.

## `createLoader(options)`

Checks run in this order; the first failure throws synchronously.

| Step | Check | Failure (case) | Code | Package state after failure |
| --- | --- | --- | --- | --- |
| 1 | `options` shape, `config` admission and validation, `delayMs` | A | `invalid-config`, `unsupported-config` | Unchanged. Enrollment is not attempted |
| 2 | Global browser document present | B | `unsupported-environment` | Unchanged (server, worker). No capture attempted |
| 3 | Enrollment (first call only; see [ADR-0008](../decisions/ADR-0008-public-api-integration-profile.md#enrollment-and-creation)) | B | `unsupported-environment` | **Failed, terminal**: no listener or capture retained; every later call throws `unsupported-environment` without retrying |
| 4 | Enrollment still live (not revoked) | E | `unsupported-environment` | Revoked, terminal |
| 5 | `container` is a connected `HTMLElement` of the enrolled document | C | `invalid-container` | Enrolled; nothing retained; a later valid call may succeed |
| 6 | No live loader of this package instance owns `container` | C | `invalid-container` | Same |
| 7 | Handle construction | C/D | `initialization` (unexpected internal failure) | Enrolled; slot ownership released |

`createCameraLoader(options)` (ADR-0011) runs the same steps with the same codes and shares the same enrollment and container ownership; it differs only in the returned `CameraLoader`.

On success (D) the handle is frozen, in status `hidden`, owns the container and has no surface, wake-up or Wasm work. Only step 3 of a call that passed steps 1 and 2 can establish enrollment; importing, `normalizeConfig` and failed step-1 calls never do. Precedence follows the step order: an invalid configuration reports `invalid-config` or `unsupported-config` even in an unsupported environment or with an invalid container.

## Handle operations

All methods are synchronous and return `undefined` except the getters. No method returns a promise, accepts a callback or dispatches an event. Initialization continues asynchronously after `show()` and is observable only through `getState()` and the container.

| Method | Behavior |
| --- | --- |
| `show()` | Requests visibility. Starts a new generation, the optional delay, initialization and the first eligible commit. Idempotent while wanted. After a failure, an explicit call retries with a fresh generation |
| `hide()` | Withdraws synchronously: owned visuals are detached before it returns, pending work cannot publish, explicit pause and timeline are cleared. No-op when hidden |
| `pause()`, `resume()` | Freeze or resume both tracks without a discontinuity. Idempotent |
| `reset()` | While wanted, restores both tracks to the configured initial phases; hidden reset has no effect |
| `configure(config)` | Validates first; on failure throws and keeps the previous configuration, state and visual. Applies to hidden and shown handles. A structural change (preset, or count for Orbit, Helix, Wave and Particle) synchronously withdraws the old surface and starts a new generation **while remaining wanted**: a shown loader initializes and submits the new configuration without another `show()`, after a fresh delay and initialization interval with no visual (statuses `suspended` or `pending`). No continuous visibility is promised across a structural change. Non-structural changes keep the timeline and surface |
| `getConfig()` | Detached `NormalizedMotionConfig`; `JSON.stringify` gives an exportable configuration |
| `getState()` | Detached `LoaderState`. `submitted` means a successful current commit, not physical visibility |
| `getDiagnostics()` | Detached cleanup history (up to 32 entries); readable after `destroy()` |
| `destroy()` | Terminal and idempotent. Withdraws synchronously and releases the container, which another loader may own immediately |

### Camera commands (ADR-0011)

A `CameraLoader` has every `Loader` method plus three camera methods. Camera intent belongs to one activation: it is not configuration, is absent from `getConfig()` and `getState()`, and is dropped by `hide()`, a change of the configured base camera (`yawDeg`, `pitchDeg`, `rollDeg`, `zoom`), a structural replacement, failure, revocation and `destroy()`. An equal-value `configure()`, such as a fresh React configuration object, keeps it. Under a reduced or unknown motion preference a finite transition applies its target at once.

| Method | Behavior |
| --- | --- |
| `transitionCamera(command)` | Admits plain own data `{ target: { orientation, zoom }, durationMs, easing? }` first: a nonzero four-component orientation normalized once, `zoom` in `[0.25, 1]`, integer `durationMs` in `[0, 60000]`, easing defaulting to `linear`. `durationMs: 0` applies the target immediately; otherwise the transition starts at the current base pose and retargets a running one. Returns `true` when the current activation accepts the intent (not a presentation receipt) and `false` when hidden, failed or superseded during the call |
| `holdCamera()` | Stops a running transition at the current base pose and returns a detached copy of the held pose; `null` when hidden, failed or superseded. Object and periodic camera motion continue |
| `getCameraPose()` | Detached current base pose at one logical tick (not the drawn or composed camera). Hidden and failed handles return the configured camera converted to a quaternion, without a clock read or Wasm initialization |

Returned poses are detached copies. **R1-01:** a returned orientation is valid input, but a new command normalizes it again and need not reproduce its bits (near a half-turn it may select the other branch, and it need not be an exact scheduled duplicate). Use `holdCamera()` to keep the exact current pose. Block accepts no camera commands (`unsupported-config`).

After `destroy()`, or after the package instance is revoked (which destroys every live handle), `getConfig`, `getState`, `getDiagnostics`, `hide` and `destroy` remain usable; `show`, `pause`, `resume`, `reset`, `configure` and the camera methods throw `destroyed`. The detailed transitions, delay and reduced-motion rules are the [lifecycle table](../api.md#lifecycle-and-updates) and the D2 contract.

## Errors

Phase 5E makes the constructor explicit as an Owner-approved pre-release correction. Direct construction takes `new LoaderError(code, message)` with a listed `LoaderErrorCode` and a primitive string. It sets `name` to `"LoaderError"`, preserves the supplied `message` and exposes `code` as an enumerable, non-writable, non-configurable own property. A missing or invalid argument throws a native `TypeError` without coercion. The inherited Error-style constructor is no longer supported.

| Code | Thrown synchronously by | Reported by `getState().error` |
| --- | --- | --- |
| `invalid-config` | `createLoader`, `createCameraLoader`, `configure`, `normalizeConfig`, `transitionCamera` (command admission) | — |
| `unsupported-config` | `createLoader`, `createCameraLoader`, `configure`, `normalizeConfig`; camera methods on Block | — |
| `unsupported-environment` | `createLoader`, `createCameraLoader` | — |
| `invalid-container` | `createLoader`, `createCameraLoader` | When the container or surface is lost |
| `initialization` | `createLoader`, `createCameraLoader` (unexpected internal construction failure) | Failed activation |
| `presentation` | — | Failed activation; visuals withdrawn; `show()` may retry |
| `clock` | Camera methods on a clock fault, which also fails the activation; `transitionCamera` for an unrepresentable deadline, without a lifecycle change | Failed activation; visuals withdrawn; `show()` may retry |
| `evaluation` | Camera methods on a camera evaluation fault, which also fails the activation; `getCameraPose` when superseded during the call, without a failure | Failed activation; visuals withdrawn; `show()` may retry |
| `destroyed` | Mutating methods and camera methods after `destroy()` or revocation | — |

Camera-method precedence is `destroyed`, then Block `unsupported-config`, then command admission, then the activation state ([operation/fault matrix](v020-design/command-faults.md)).

Messages are human-readable and not part of the compatibility contract. Detect errors with `error.name === "LoaderError"` and `error.code`; `instanceof` fails across duplicate package copies. Cleanup failures never throw and never change state; they appear in `getDiagnostics()`.

## Environment

- **Server rendering.** Import and `normalizeConfig` work. `createLoader` and `createCameraLoader` validate options first, then throw `unsupported-environment`.
- **Browser support.** Capability-based; see [ADR-0009](../decisions/ADR-0009-package-wasm-delivery.md#browser-support). No browser version is claimed as supported before Phase 6 evidence.
- **Trust (Profile B).** The application realm and every script in it are trusted. The package does not defend against scripts that replace browser built-ins before the first successful enrollment, nor against operations it reads dynamically ([trust boundary](../decisions/ADR-0008-public-api-integration-profile.md#profile-b-trust-boundary)).
- **Documents.** Containers must belong to the enrolled document. Iframes **(adopted conditionally)** ([iframe lifecycle](../decisions/ADR-0008-public-api-integration-profile.md#iframe-lifecycle)). Back/forward cache **(adopted conditionally)** ([BFCache lifecycle](../decisions/ADR-0008-public-api-integration-profile.md#bfcache-lifecycle)).
- **One package copy.** Multiple copies in one page are unsupported.

## CSP

Required: `'wasm-unsafe-eval'` in `script-src` (or in `default-src` when no `script-src` is set). Do not use `'unsafe-eval'` for Loadometry; `'wasm-unsafe-eval'` suffices. Not required: `connect-src`, inline scripts or Trusted Types policies. Styles: with the surface amendment S-1, no style exception is needed **(adopted)**. The Phase 5A prototype still needed `style-src-attr 'unsafe-inline'`; without it Orbit drew nothing while reporting `submitted` ([ADR-0009 CSP](../decisions/ADR-0009-package-wasm-delivery.md#csp)).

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

Create **one handle per mounted container** and destroy it in the effect cleanup. Treat the `config` prop as an **immutable snapshot**: to change the configuration, pass a new object; do not mutate one that was already passed. Detect a change by **reference** and pass the changed object directly to `configure()`, which performs the full admission check, including on unknown keys, explicit `undefined`, accessors and cycles. Do not serialize an unvalidated configuration during rendering (for example with `JSON.stringify` as a change key): serialization can hide an unknown key that holds `undefined`, invoke accessors or `toJSON` before validation, and throw during rendering on a cyclic object instead of reporting `invalid-config`. Apply every configuration change, including a preset change, with `configure()`, and keep visibility in a separate effect that the caller controls. Do not recreate the handle when the configuration changes: a new handle starts hidden, and an effect keyed only on `busy` would not show it.

```tsx
import { createLoader, type Loader, type LoaderError, type MotionConfig } from "loadometry";
import { useEffect, useRef } from "react";

export function Spinner(props: {
  busy: boolean;
  config: MotionConfig; // immutable snapshot; pass a new object to change it
  onError?: (error: LoaderError) => void;
}) {
  const { busy, config, onError } = props;
  const container = useRef<HTMLDivElement>(null);
  const loader = useRef<Loader | null>(null);
  const applied = useRef<MotionConfig | null>(null); // last snapshot handed to the loader
  const latest = useRef(props);

  useEffect(() => {
    latest.current = props; // committed props for the effects below
  });

  useEffect(() => {
    const { config, busy, onError } = latest.current;
    applied.current = config;
    let handle: Loader;
    try {
      handle = createLoader({ container: container.current!, config });
    } catch (error) {
      onError?.(error as LoaderError); // no handle; recover by remounting
      return;
    }
    loader.current = handle;
    if (busy) handle.show();
    return () => {
      loader.current = null;
      handle.destroy(); // synchronous; releases the container
    };
  }, []);

  useEffect(() => {
    const handle = loader.current;
    if (!handle || applied.current === config) return;
    applied.current = config; // a rejected snapshot is not retried
    try {
      handle.configure(config); // structural changes stay visible-wanted
    } catch (error) {
      onError?.(error as LoaderError); // the previous valid configuration is kept
    }
  }, [config]);

  useEffect(() => {
    if (busy) loader.current?.show();
    else loader.current?.hide();
  }, [busy]);

  return <div ref={container} style={{ width: 48, height: 48 }} />;
}
```

- **Snapshots.** A parent that builds the configuration inline on every render causes a `configure()` call per render. Keep the object stable (a constant, state, or `useMemo`) and replace it only when it changes. `configure()` with a value that normalizes to the current configuration is cheap, but it is still a call. Mutating an object that was already passed is not detected and is not supported.
- **Rejected updates.** `configure()` validates before it changes anything. On `LoaderError`, `onError` is called and the loader keeps the previous valid configuration, status and visibility. The rejected snapshot is recorded as applied, so re-rendering with the same object does not retry it; passing any new valid object recovers.
- **Initial creation failure.** If `createLoader` throws in the mount effect, no handle exists for that mount: later `config` or `busy` changes do not create one, and nothing is rendered in the container. Recover by remounting the component with a valid configuration, for example by changing its React `key`, or validate first with `normalizeConfig()` and render the component only when that succeeds. Remounting does not recover from an environment failure: Failed and Revoked enrollment are terminal, and every later `createLoader` call throws `unsupported-environment` ([creation outcomes](#createloaderoptions)).

StrictMode's setup, cleanup and setup on the same container works because `destroy()` releases the container synchronously. Phase 5A-R2 verified this pattern with React 19.3.1 and Vite 8.4.2 in Chromium, Firefox and WebKit, in a production build and in StrictMode development, including a same-JSON invalid update, a cyclic update, recovery after rejection and remount after creation failure ([React regression](../../research/evidence/phase-5a-r2/README.md#react-regression)). The Phase 5A-R1 `JSON.stringify` key pattern is superseded.

### Next.js (App Router)

NOT VERIFIED; a bounded production fixture is mandatory in Phase 5B. Place the component above in a client module. The package import is safe during server rendering, and the loader is created only in the effect after hydration.

```tsx
"use client";
export { Spinner } from "./spinner"; // the React component above
```

## Compatibility

- The configuration format is version 1. A later incompatible format uses a new version number.
- The package stays `0.x` and unpublished until a release decision. The API is not frozen by this document.
- Not part of v0.1.0: material, renderer or backend selection, custom geometry, preload, events, callbacks, progress values, a global configuration, CommonJS, an external Wasm option, module sharing and an early-bootstrap entry. AI-oriented usage documentation and a machine-readable configuration schema are future roadmap candidates.

## Differences from the API foundation

The [API foundation](../api.md) sketch differs from this specification as follows; ADR-0008 adopts the amendments.

| Foundation sketch | This specification |
| --- | --- |
| `Material` in `Common` | `material?: never` (P-7) |
| `ErrorCode` includes `cleanup` | Cleanup is diagnostics only; adds `unsupported-environment` and a synchronous `initialization` for internal construction failures (P-6) |
| `getConfig(): MotionConfig` | `getConfig(): NormalizedMotionConfig` |
| `getState().error.code: ErrorCode` | `LoaderFailureCode` |
| No `getDiagnostics` | Public read-only diagnostics **(adopted)** |
| `camera` allowed for every preset | Block has no camera (as the runtime already enforces) |
| Explicit `undefined` is a non-JSON value and rejected | Omission for recognized optional properties only (P-8) **(adopted)** |
