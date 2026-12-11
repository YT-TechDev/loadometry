# API and configuration foundation

Working summary for v0.1.0. The private D3 candidate implemented the initial catalog of six presets. The Owner adopted the public entry, integration profile and Wasm delivery in [ADR-0008](decisions/ADR-0008-public-api-integration-profile.md), [ADR-0009](decisions/ADR-0009-package-wasm-delivery.md) and the [public API specification](specifications/public-api-5a.md) ([PR #17](https://github.com/YT-TechDev/loadometry/pull/17)); iframe support and BFCache handling are conditional on their Phase 5B evidence. The specification is normative; this page does not override it. Phase 5B implemented the public entry in the private development package ([evidence](../research/evidence/phase-5b/README.md); [R1 corrections](../research/evidence/phase-5b-r1/README.md); [R2 corrections](../research/evidence/phase-5b-r2/README.md)). The API is provisional. [Loadometry v0.1.0](https://www.npmjs.com/package/loadometry) is published. For the implemented public API and usage, start with the [public API reference](reference/public-api.md), the [preset guide](guides/presets.md) and the [integration guides](guides/vanilla-typescript.md) (Phase 5C). [D3 integration boundary](#d3-integration-boundary)

## Developer experience

Use a preset with defaults or reuse a JSON-compatible configuration exported from the playground. Keep the DOM, callbacks, renderer selection and runtime state outside serialized motion data. [Private motion playground](development.md#private-motion-playground)

```ts
// Public entry (ADR-0008). The v0.1.0 API is provisional.
import { createLoader } from "loadometry";

const loader = createLoader({
  container: element,
  config: { preset: "orbit" },
});
loader.show();
try {
  await applicationWork();
} finally {
  loader.hide();
}
// On component or page teardown:
loader.destroy();
```

The application owns progress, result, cancellation and accessible status. The loader is decorative. It never delays application completion.

## TypeScript contract sketch

```ts
type Preset = "block" | "orbit" | "helix" | "crystal" | "wave" | "particle";
type Vec3 = readonly [number, number, number];
type Easing = "linear" | "easeInOutSine" | "easeInOutCubic";
type Direction = "forward" | "reverse";
type Loop = "repeat" | "pingPong";

interface Track {
  durationMs?: number;
  rate?: number;
  phase?: number;
  easing?: Easing;
  loop?: Loop;
}
interface Playback {
  speed?: number;
  direction?: Direction;
}
type CameraMotion =
  | { type: "fixed" }
  | ({ type: "left" | "right" | "up" | "down" |
        "diagonalRight" | "diagonalLeft" | "swing" } & Track)
  | ({ type: "orbit"; axis: Vec3; angleDeg?: number } & Track);
interface Camera {
  yawDeg?: number;
  pitchDeg?: number;
  rollDeg?: number;
  zoom?: number;
  motion?: CameraMotion;
}
interface Material {
  color?: string;
  opacity?: number;
  lighting?: "none" | "soft";
}
interface Common {
  version?: 1;
  playback?: Playback;
  camera?: Camera;
  material?: Material;
}
type MotionConfig = Common & (
  | { preset: "block"; object?: Track & {
      halfEdge?: number; gap?: number;
    } }
  | { preset: "orbit"; object?: Track & {
      count?: number; radius?: number; size?: number;
    } }
  | { preset: "helix"; object?: Track & {
      count?: number; turns?: number; radius?: number; height?: number;
    } }
  | { preset: "crystal"; object?: Track & {
      size?: number; pulse?: number;
    } }
  | { preset: "wave"; object?: Track & {
      count?: number; amplitude?: number; wavelength?: number;
    } }
  | { preset: "particle"; object?: Track & {
      count?: number; radius?: number; seed?: number;
    } }
);
type LoaderStatus = "hidden" | "pending" | "submitted" |
  "suspended" | "failed" | "destroyed";
type ErrorCode = "invalid-config" | "invalid-container" |
  "unsupported-config" | "initialization" | "evaluation" |
  "presentation" | "clock" | "cleanup" | "destroyed";
interface LoaderState {
  readonly status: LoaderStatus;
  readonly paused: boolean;
  readonly error?: { readonly code: ErrorCode; readonly message: string };
}
interface Loader {
  show(): void;
  hide(): void;
  pause(): void;
  resume(): void;
  reset(): void;
  configure(config: MotionConfig): void;
  getConfig(): MotionConfig;
  getState(): LoaderState;
  destroy(): void;
}
interface LoaderOptions {
  container: HTMLElement;
  config: MotionConfig;
  delayMs?: number;
}
declare function createLoader(options: LoaderOptions): Loader;
```

These sketches predate the adopted specification, whose declarations are normative. The private types and validator enforce the capability matrix and exclude other presets' geometry fields. [D3 integration boundary](#d3-integration-boundary)

The Phase 5A [public API specification](specifications/public-api-5a.md) refines this sketch: no `material` in v0.1.0, no `cleanup` error code, a new `unsupported-environment` code, `LoaderFailureCode` for failed activations, a normalized `getConfig()` result, Block without `camera`, and public `getDiagnostics()` and `normalizeConfig()`. [Differences](specifications/public-api-5a.md#differences-from-the-api-foundation)

## JSON format

This configuration works in the private motion playground. Orbit completes an object traversal every 2000 logical milliseconds and a camera traversal every 5000 logical milliseconds before global speed is applied.

```json
{
  "version": 1,
  "preset": "orbit",
  "playback": { "speed": 1.2, "direction": "forward" },
  "object": {
    "count": 8,
    "radius": 1.5,
    "size": 0.25,
    "durationMs": 2000,
    "phase": 0.25
  },
  "camera": {
    "yawDeg": 30,
    "pitchDeg": 20,
    "zoom": 0.9,
    "motion": {
      "type": "orbit",
      "axis": [-1, 1, 0],
      "angleDeg": 360,
      "durationMs": 5000,
      "loop": "repeat"
    }
  }
}
```

An omitted version denotes version 1. Export normalized settings with an explicit version. Parse imported JSON and pass it through the same runtime validator that checks typed calls. The validator admits plain JSON-compatible own data, including plain null-prototype records. It rejects accessors, inherited settings, cyclic objects, unknown keys, unsupported versions and non-JSON values. Validation precedes resource acquisition or replacement. The loader copies admitted settings into owned data. Proxy traps and hostile same-realm code are outside the JSON validator's security model.

### Shared defaults and ranges

All numeric values are finite; normalize negative zero. Bounds are inclusive unless stated otherwise. Counts and seeds are integers. Version 1 initially proposes these conservative limits; visual defaults for the later four presets may be revised before public freeze.

| Field | Default | Domain |
| --- | --- | --- |
| playback.speed / track.rate | 1 | 0.1–5 each |
| playback.direction | forward | forward, reverse |
| durationMs | object 1500, camera 5000 | integer 1–4,294,967 ms. Multiply by 1000 exactly for µs |
| phase | 0 | normalized cycle position in [0,1) |
| easing | easeInOutSine for Block, linear otherwise | listed Easing values, subject to capability |
| loop | Block pingPong, spatial object repeat, camera path dependent | repeat, pingPong, subject to continuity |
| yawDeg / pitchDeg / rollDeg | 20 / 25 / 0 for new spatial view | [-360,360] each |
| zoom | 1 | [0.25,1]. Higher zoom requires an approved fit and clip policy |
| camera.motion | fixed | supported path or explicit unsupported-config |
| custom axis | required for orbit | finite components [-1,1], nonzero vector |
| angleDeg | 360 for orbit | [0,360] |
| color | #8b5cf6 for spatial presets | six-digit hexadecimal RGB |
| opacity | 1 | [0,1] |
| lighting | soft | none, soft, subject to capability |
| delayMs (runtime option) | 0 | integer [0,60000] |

Block uses the H-05 analytic view, H-06 fit and the mint palette. Its normalized settings omit camera and material. Orbit fits a stable envelope across supported views and object phases.

### Preset geometry

| Preset | Private defaults and ranges |
| --- | --- |
| Block | halfEdge 0.5 [1/1024,1]; gap 0.75 [0,4] (accepted internal domain) |
| Orbit | count 8 [1,32], radius 1.5 [0.25,3], size 0.25 [0.05,0.5]. Size must satisfy `size ≤ radius / 2` at every count and the strict binary64 D1 disjointness comparison at `count ≥ 6` |
| Helix | count 12 [2,32]; turns 2 [1,4]; radius 1 [0.25,3]; height 2 [0.25,4] |
| Crystal | size 1 [0.25,2]; pulse 0.15 [0,0.5] |
| Wave | count 9 [2,32]; amplitude 0.5 [0,2]; wavelength 4 [2,16] |
| Particle | count 32 [1,64]; radius 1.5 [0.25,3]; seed 0 [0,4294967295] |

Orbit retains the D1 separation rules within these domains. Helix, Crystal, Wave and Particle admit every combination of their own geometry fields within the listed bounds. Helix turns and Wave wavelength are real-valued. [D1 separation rules](specifications/orbit-d1.md#input-and-repeat) · [D3 geometry and rendering contract](specifications/preset-catalog-d3.md)

## Motion semantics

One monotonic Host clock drives both tracks. For a track, duration means one traversal, so a repeat cycle is D and a ping-pong cycle is 2D. Let c be the normalized **cycle** position, increasing with forward and decreasing with reverse. Advance by signed global speed times local rate divided by cycle duration and wrap into [0,1). The configuration phase sets the initial cycle position before folding and easing.

For repeat use p=c. For ping-pong use p=2c on the first half and p=2(1-c) on the second half. Apply easing to p after folding. Ping-pong phase 0.5 is the far endpoint, and repeat wraps at phase 1. EaseInOutCubic is 4p^3 below 0.5 and 1-4(1-p)^3 above it. Repeat requires a closing path.

Legacy configurations retain integer-microsecond evaluation. The D2 contract defines extended cursor quantization, elapsed-time checks and boundary comparisons. [D2 clock and tracks](specifications/motion-d2.md#clock-and-tracks)

Spatial presets use right-handed active rotations on column vectors. In the base orientation, apply yaw about +Y, pitch about +X, then roll about +Z, yielding Rz(roll) Rx(pitch) Ry(yaw). Camera motion premultiplies this base orientation as a world-axis rotation. Apply the inverse orientation to project into the centered orthographic view. All configuration angles are in degrees. Block retains the H-05 analytic view.

Spatial camera paths are `fixed`, `left`/`right` (negative/positive Y), `up`/`down` (positive/negative X), `diagonalRight`/`diagonalLeft` (normalized axes [-1,1,0] / [-1,-1,0]), `swing` (Y axis, −30° to +30°) and custom `orbit`. Full orbits use 360° times the eased traversal phase and default to repeat. Swing defaults to ping-pong. Custom orbits use the configured angle times the eased traversal phase. Custom angles strictly between 0° and 360° default to ping-pong and reject repeat. A zero-angle custom orbit defaults to repeat. Fixed motion accepts only its `type` field.

## Lifecycle and updates

| Operation | Required proposed behavior |
| --- | --- |
| createLoader | Validate and snapshot config; require an eligible connected container in the chosen host profile. Allocate no rendering surface or animation wake before show. One live handle per slot; duplicate ownership fails. |
| show | Establish new wanted generation, optional delay, then initialization and first eligible commit. Idempotent while wanted, including pending/suspended. After a failed activation, an explicit show may retry with a fresh generation. |
| hide | Synchronously withdraw current intent and detach owned visuals. Cancel owned wakeups and retire pending work; late results cannot publish. Clear the explicit pause and timeline. Repeated hide is a no-op. |
| pause / resume | Idempotent while wanted; freeze/resume both track cursors without a discontinuity. While hidden, failed or destroyed, no work is scheduled (destroyed rules below). Before first commit, only change the pause flag. |
| reset | While wanted, restore both tracks to configured initial phases without changing configuration or explicit pause. A pending activation uses the new reset state at its first commit. Hidden reset has no effect. |
| configure | Replace the complete configuration and use defaults for omitted fields. Validate and check supported capabilities before changing intent or live state. If the proposed configuration is invalid or unsupported, retain the prior configuration and visual. |
| getConfig / getState | Return detached snapshots; normalized config includes version and explicit applicable defaults. submitted denotes a successful current presentation commit, not physical screen visibility. suspended denotes wanted but currently not drawable. |
| destroy | Terminal, idempotent, synchronous withdrawal and release of slot ownership; late work is retired. getState/getConfig remain readable, hide/destroy are no-ops, other mutating methods throw destroyed. |

The first successful commit establishes the clock origin. Delay and initialization before that commit accrue no time. Once established, hidden/zero-size/reduced-motion suspension does not pause logical time unless explicitly paused; reduced motion displays a stable approved direct pose, with no recurring animation wake. Unknown motion preference takes the conservative static path. Returning to motion evaluates current logical time. Hide differs from suspension: hide discards the activation and restarts on next show.

Same-preset configure preserves both raw cycle cursors at one sampled transition time, including when direction, duration, rate or loop changes. Changes to loop, easing or geometry can change the resulting pose at that phase. A change of configured phase reanchors only that track. Camera path type changes restart only the camera track. Preset replacement starts a new generation with configured initial phases. Orbit, Helix, Wave and Particle count changes replace the surface and retain the current raw positions unless another setting reanchors a track. Both structural replacements withdraw obsolete visuals synchronously and start a fresh delay while preserving explicit pause. Nonstructural edits retain the active timeline and existing resources.

Configuration and invalid-container failures throw synchronous typed errors with a stable code and message. Malformed settings, invalid values and disjointness violations report `invalid-config`. Unsupported presets, camera paths, materials and repeat on non-closing paths report `unsupported-config`. Initialization, clock, evaluation and presentation failures retire the affected generation, expose a failed state and withdraw its visuals. Cleanup diagnostics report retirement failures independently of the application's result.

## D3 integration boundary

All six presets accept global speed and direction, object duration, rate, phase, three easings and closing loops. The five spatial presets accept centered orthographic camera settings and an independent camera track. Material overrides remain unsupported. [Six-preset capability matrix](specifications/preset-catalog-d3.md#capability-matrix) · [D2 track contract](specifications/motion-d2.md)

The private factory remains bound to the R3 early enrollment. It accepts `container`, `config` and optional integer `delayMs`. Its handle adds `configure()` and `reset()` to the D1 operations. [Cleanup diagnostics](#private-cleanup-diagnostics)

Export with `JSON.stringify(loader.getConfig())` and import by passing the parsed config to `configure()` or `createLoader()`. The snapshot includes version and applicable defaults. Each spatial preset emits its default or configured camera settings and preserves custom axis components for round-trip. The evaluator normalizes the axis during projection. [Motion playground](development.md#private-motion-playground)

Omit optional configuration properties to use defaults. The Web TypeScript project enforces this with `exactOptionalPropertyTypes`. The private input types exclude other presets' geometry fields even for variable assignments. Runtime validation also checks structural assignments, casts and untyped JSON.

## D2 integration boundary

D2 established independent tracks, spatial camera composition for Orbit, reset and live configuration replacement. Block and Orbit retain the D2 behaviors and the applicable earlier exact evaluation paths. [D2 contract](specifications/motion-d2.md) · [D2 integration PR](https://github.com/YT-TechDev/loadometry/pull/14)

## D1 integration boundary

Use a private factory bound to the existing R3 enrollment for the first vertical slice, not an arbitrary late-import shim. Keep that enrollment and native capability table private. The final ordinary npm experience remains a product goal, with a separate proposed trust-profile decision described in [ADR-0006](decisions/ADR-0006-declarative-api-foundation.md). No Wasm delivery format or package export is adopted here.

The integrated D1 baseline implemented the following subset. See the [Orbit contract](specifications/orbit-d1.md) for its numerical, view, visibility and resource semantics.

| D1 capability | Block adapter | Orbit adapter |
| --- | --- | --- |
| Preset geometry | Existing exact h/g contract | Equal-radius solid spheres on a ring in XZ; center i = (R cos(theta+2pi i/N), 0, R sin(theta+2pi i/N)), theta = 2pi p. Require `size ≤ radius / 2` at every count. For `count ≥ 6`, also apply the strict binary64 lower-bound half-chord comparison from the D1 contract. |
| Playback | Default speed/rate 1, forward, phase 0, pingPong, Linear/Sine, integer µs D | Default speed/rate 1, forward, phase 0, repeat, Linear, integer µs D; phase from exact remainder t mod D before division. |
| View | Existing H-05/06 fixed analytic view; no explicit camera/material fields | Fixed orthographic spatial default orientation and stable envelope from radius+size; no animated camera or explicit orientation change yet. |
| Appearance | Existing mint palette | Fixed default violet RGB, opaque solid spheres with simple orientation-consistent shading; no configurable opacity or lighting yet. |
| Runtime | create, show, hide, pause, resume, getConfig, getState, destroy | Same minimal handle |

D1 accepted `container`, `config` and optional integer `delayMs` (default 0). Its validator accepted version 1 or omission, default-valued playback, and the preset-specific object settings in the table. Default duration was 1500 ms. D1 rejected explicit camera and material fields. Its snapshots contained version, playback and object defaults.

For example, this D1 input uses the default fixed view and material with five larger spheres and a 2.2-second cycle.

```json
{
  "version": 1,
  "preset": "orbit",
  "object": { "count": 5, "radius": 1.2, "size": 0.4, "durationMs": 2200 }
}
```

### Private cleanup diagnostics

`getDiagnostics()` returns a detached snapshot with `cleanup` entries and a `droppedCleanupCount`. Each entry has a decimal-string `activationId`, `code: "cleanup"`, the failed cleanup `stage`, and `residualResourceStatus: "unknown"`. The ID is local to the handle and starts at `"1"`. It advances only when the Host starts a new generation, including an explicit retry. Failures from multiple releases in one generation share the same ID.

The stage is the original internal label, such as `detach` or `surface`. The history retains labels of 1–64 ASCII characters that start with a letter or digit. Spaces, periods, underscores and hyphens are also allowed after the first character. Other labels appear as `null`. The unknown residual status means the failed operation could not establish successful release.

The handle retains the 32 most recently reported cleanup failures in report order. Each eviction increments `droppedCleanupCount` up to `Number.MAX_SAFE_INTEGER`. Reads leave the history available, and deferred failures can add entries after hide, replacement or destroy. The history stores only these diagnostic fields. The legacy Host receipt keeps its existing diagnostic interface.

`getState()` continues to report lifecycle status and operational failures. Cleanup reports cannot change that state or the result of application work. The caller can read `getDiagnostics()` after destroy to inspect late cleanup failures.
