# API reference

Public API of the installed [Loadometry package](../package.json). [Exact TypeScript declarations](../dist/index.d.ts) are bundled with the ESM entry.

## Module and options

The four named runtime exports have these declarations:

```ts
function createLoader(options: LoaderOptions): Loader;
function createCameraLoader(options: LoaderOptions): CameraLoader;
function normalizeConfig(config: unknown): NormalizedMotionConfig;
class LoaderError extends Error {
  constructor(code: LoaderErrorCode, message: string);
  readonly name: "LoaderError";
  readonly code: LoaderErrorCode;
}
```

`LoaderOptions` is a plain record with the following own data fields.

| Field | Type | Requirement |
| --- | --- | --- |
| `container` | `HTMLElement` | Required. Connected to the enrolled document and available for exclusive use by one loader. Give it a nonzero size with CSS |
| `config` | `MotionConfig` | Required. Full preset configuration |
| `delayMs` | `number \| undefined` | Optional. Integer milliseconds in [0, 60000], default 0. Minimum wait after requesting activation |

`createLoader` returns a frozen handle in `hidden` state. It validates the options before checking for a document, enrolling the browser realm or checking the container. Unknown option keys and accessors are invalid. Enrollment failure or revocation is terminal for that package instance. Reload the page to recover. An invalid or already-owned container leaves the enrollment available for a later valid call. The delay and initialization time do not advance animation.

## Lifecycle

Every handle method returns synchronously. Initialization and first presentation after `show()` can continue asynchronously.

| Signature | Behavior |
| --- | --- |
| `show(): void` | Requests visibility, subject to delay and initialization. Idempotent while wanted. An explicit call after activation failure retries |
| `hide(): void` | Synchronously withdraws the visual and invalidates pending work. Clears pause and the timeline. The next show starts at configured phases |
| `pause(): void` / `resume(): void` | Freeze or continue both tracks without a jump. Idempotent. Before presentation, update the pause flag |
| `reset(): void` | Restores configured initial track phases while shown. Hidden loaders are unaffected |
| `configure(config: MotionConfig): void` | Replaces the full configuration. Omitted fields use defaults. Validates before changing state, so rejection preserves configuration and visual |
| `getConfig(): NormalizedMotionConfig` | Detached configuration snapshot, suitable for a JSON round trip |
| `getState(): LoaderState` | Detached status, pause flag and optional failure |
| `getDiagnostics(): LoaderDiagnostics` | Detached history of cleanup failures |
| `destroy(): void` | Terminal and idempotent. Synchronously withdraws the visual and releases the container |

A different preset or a different `count` for Orbit, Helix, Wave or Particle is a structural update. The old visual withdraws synchronously. A wanted loader starts a fresh delay and activation without another `show()`. Other edits retain the track timeline.

Call `destroy()` on teardown. A disconnected container retires its handle. Document identity loss or unloading without entering the back/forward cache revokes the enrollment. After destruction or revocation, the three getters, `hide()` and `destroy()` remain usable. The other methods throw `destroyed`. The application owns the container, layout and accessible meaning. The loader owns its decorative closed-shadow mount and activation resources.

## Camera commands

`createCameraLoader` takes the same options, runs the same checks and returns a frozen `CameraLoader`: every `Loader` method plus three camera methods. `createLoader` is unchanged; switch only callers that need camera control.

| Signature | Behavior |
| --- | --- |
| `transitionCamera(command: CameraTransition): boolean` | `command` is `{ target: { orientation, zoom }, durationMs, easing? }`. `orientation` is a nonzero XYZW quaternion (normalized on admission), `zoom` is in [0.25, 1], `durationMs` is an integer in [0, 60000] and `easing` defaults to `linear`. `0` applies the target immediately; otherwise the camera moves from its current base pose and a new command retargets. Returns `true` when accepted and `false` when hidden, failed or superseded |
| `holdCamera(): CameraPose \| null` | Stops a transition at the current pose and returns that pose; `null` when hidden, failed or superseded |
| `getCameraPose(): CameraPose` | Current base pose. Hidden and failed loaders return the configured camera as a quaternion without starting any work |

Camera state belongs to the current activation and is not configuration: `getConfig()` and `getState()` never contain it. `hide()`, a change of `yawDeg`, `pitchDeg`, `rollDeg` or `zoom`, a structural update, failure and `destroy()` discard it; an equal-value `configure()` (for example a fresh React object) keeps it. With reduced or unknown motion preference a finite transition applies its target at once. Object and periodic camera motion continue during commands. Block rejects camera methods with `unsupported-config`.

Returned poses are detached copies. A returned orientation is valid input, but a new command normalizes it again and may not reproduce its exact bits; near a half-turn it can choose the other rotation branch. Use `holdCamera()` to keep the exact current pose. The library provides no gestures or inertia: map input in the application, for example hold on drag start and send `durationMs: 0` poses while dragging.

## State and errors

`LoaderState` contains `status: LoaderStatus`, `paused: boolean` and optional `error: { code: LoaderFailureCode; message: string }`.

| Status | Meaning |
| --- | --- |
| `hidden` | Visibility is not wanted |
| `pending` | Waiting for the activation delay or initialization |
| `submitted` | Presentation committed to the DOM, with physical display unconfirmed |
| `suspended` | Wanted while the document is hidden, the container has zero size, or activation has yet to produce a frame |
| `failed` | Activation failed and the visual was withdrawn. An explicit `show()` may retry |
| `destroyed` | Terminal. Container loss can include an `invalid-container` error |

Read `getState()` to observe activation failures. `LoaderFailureCode` is `invalid-container`, `initialization`, `evaluation`, `presentation` or `clock`.

| `LoaderErrorCode` | Where to look |
| --- | --- |
| `invalid-config` | Shape, unknown key, wrong type or numeric domain, including Orbit spacing and camera commands |
| `unsupported-config` | Unsupported preset or configuration version, Block camera or camera command, material override, unsupported camera path or non-closing repeat |
| `unsupported-environment` | Creation outside the browser, missing capability, or failed/revoked enrollment |
| `invalid-container` | Invalid, foreign or already-owned element at creation, or loss reported in state |
| `initialization` | Unexpected creation failure or activation initialization failure (including Wasm blocked by CSP) |
| `evaluation`, `presentation`, `clock` | Activation failure reported in state. Camera methods also throw `clock` or `evaluation` for the fault that fails the activation, `clock` for an unrepresentable transition deadline, and `evaluation` from `getCameraPose()` when superseded during the call |
| `destroyed` | Operation that requires a live handle |

Direct construction takes `new LoaderError(code, message)` with a listed `LoaderErrorCode` and a primitive string. It sets `name` to `"LoaderError"`, preserves the supplied `message` and exposes `code` as an enumerable, non-writable, non-configurable own property. A missing or invalid argument throws a native `TypeError` without coercion. The inherited Error-style constructor is no longer supported.

Use `LoaderError.code` for programmatic decisions. Library-generated messages may change. Diagnostics contain `cleanup` (up to 32 recent entries) and `droppedCleanupCount`. Each `CleanupDiagnostic` has `activationId`, `code: "cleanup"`, `stage: string | null` and `residualResourceStatus: "unknown"`. Cleanup failures are recorded separately and neither throw nor change state.

## Configuration validation

`MotionConfig` is a discriminated union keyed by required `preset: Preset`. It has optional `version` (integer 1, default 1), `playback: PlaybackSettings`, `object: ObjectSettings<Preset>` (geometry and track fields for the selected preset), `camera: CameraSettings` for spatial presets, and `appearance: AppearanceSettings` for every preset. See [preset fields, camera variants and defaults](./presets.md) and the [exact declarations](../dist/index.d.ts). Numbers have inclusive bounds unless stated otherwise.

| Shared field | Domain and default |
| --- | --- |
| `playback.speed` | 0.1–5, default 1. Global multiplier for both tracks |
| `playback.direction` | `forward`, `reverse`. Default `forward` |
| `durationMs` | Integer 1–4,294,967 ms per traversal before multipliers. Object default 1500, moving camera default 5000 |
| `rate` | 0.1–5, default 1. Multiplies global speed on this track |
| `phase` | [0, 1), default 0. Initial cycle position |
| `loop` | `repeat`, `pingPong`. Defaults and restrictions depend on preset or camera path |
| `easing` | `linear`, `easeInOutSine`, `easeInOutCubic`. Default `linear`, except Block object defaults to `easeInOutSine` |

### Appearance

`appearance.baseColor` is one opaque base color for every preset: exactly `#RRGGBB` in ASCII hex, either case, normalized to uppercase. Short hex, alpha, names, functional CSS, variables, gradients, whitespace and `null` are `invalid-config`, as is any other `appearance` key. Omitting `appearance`, or passing `undefined`, `{}` or `{ baseColor: undefined }`, keeps the exact default palette and omits `appearance` from the normalized snapshot. Because `configure()` replaces the whole configuration, dropping the property restores the default.

The library derives each preset's existing paint roles from the base color with a fixed integer sRGB tint rule; geometry, depth order, motion and camera are unchanged. Role coefficients are provisional. There is no automatic contrast correction or theme detection: choose a color that suits your background, and keep status text and accessible meaning in the application. For dimming, apply CSS `opacity` to a wrapper element that you own, outside your status and focus elements. A color-only `configure()` keeps the running motion, camera transition and deadline, and redraws once when paused. To export a snapshot for a 0.1.x reader, which rejects any `appearance` key, remove the property first.

The last five fields are `TrackSettings`, used by `object` and each moving `camera.motion`. `normalizeConfig` validates without a document and returns a detached `NormalizedMotionConfig` with explicit applicable defaults and no `undefined`. The snapshot can be passed back to `createLoader` or `configure`.

```ts file=read-config.ts
import { LoaderError, normalizeConfig } from "loadometry";

export function readConfig(json: string) {
  try {
    return normalizeConfig(JSON.parse(json));
  } catch (error) {
    if (error instanceof LoaderError) console.warn(error.code, error.message);
    throw error; // includes JSON syntax errors from JSON.parse
  }
}
```

Start with the selected preset and its allowed keys. Check numeric ranges and cross-field rules, especially Orbit spacing. For failed live updates keep the prior snapshot or submit a new corrected one.

### Schema scope

The [Draft 2020-12 schema](../schema/config.schema.json) checks JSON-compatible input. Use it for editor feedback with mutation and type coercion disabled. Defaults are annotations. `normalizeConfig` fills defaults and is the authority for acceptance and error codes.

- Orbit requires `size ≤ radius / 2` at every supported count. For `count ≥ 6`, it also requires `size < radius × lowerBound(sin(π / count))`. The cutoff uses a binary64 lower-bound table and rounds the product to nearest-even. Use `normalizeConfig` for the authoritative result near the boundary. Standard Draft 2020-12 cannot relate two independently supplied numeric values this way. The schema can accept an Orbit input that normalization rejects with `invalid-config`, including when defaults supply an operand.
- The schema checks the `appearance.baseColor` pattern; the runtime also rejects `null` and accessors.
- The schema represents Block's repeat rule, the nonzero camera axis and the closing-angle rule for camera repeat. The camera orbit loop has a conditional runtime default.
- JSON has no `undefined`, property descriptors or prototypes. The runtime accepts `undefined` as omission only on admitted optional fields, and checks plain records and enumerable own data properties. Unknown keys, prohibited fields, accessors, symbols and cyclic inputs should be rejected by the runtime. Hostile Proxy inputs are outside the trusted-realm model.
- Browser capabilities, CSP, container ownership and lifecycle are outside the `MotionConfig` schema. See [environment](./integration.md#environment).
