# API and configuration foundation

Status: **Proposed** for v0.1.0. The private Phase 4D-D1 candidate implements the [bounded Block and Orbit slice](#d1-integration-boundary) under the working direction approved in [PR #12](https://github.com/YT-TechDev/loadometry/pull/12). Public exports and the expanded contract remain proposals.

## Developer experience

Use a preset with defaults, or reuse the same JSON-compatible configuration exported from a future Playground. Keep the DOM, callbacks, renderer selection and runtime state outside serialized motion data.

```ts
// Illustrative API; the public module entry and bootstrap are not yet adopted.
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

## Proposed TypeScript contract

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

These are contract sketches, not existing exports. Do not add production declarations for unavailable features merely to satisfy this example. D1 exposes only the implemented capabilities in its private candidate. Public typing and supported catalog must agree before release.

## JSON format

This example illustrates the proposed format. The [D1 subset](#d1-integration-boundary) has a separate working example below.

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
  },
  "material": { "color": "#8b5cf6", "opacity": 0.9 }
}
```

An omitted version denotes version 1. Export normalized settings with an explicit version. Import via JSON parsing followed by the same runtime validation as typed calls; TypeScript types are not validation. No coercion, executable properties, inherited settings, cyclic objects, unknown keys, unsupported versions or silent clamping. Accept plain JSON-compatible own data only (including plain null-prototype records); reject accessors and non-JSON values. Copy admitted configuration into owned data; do not retain caller references. Validation is not a security isolation claim against hostile same-realm JavaScript or Proxy traps. Validate before resource acquisition or replacement.

### Shared defaults and ranges

All numeric values are finite; normalize negative zero. Bounds are inclusive unless stated otherwise. Counts and seeds are integers. Version 1 initially proposes these conservative limits; visual defaults for the later four presets may be revised before public freeze.

| Field | Default | Domain |
| --- | --- | --- |
| playback.speed / track.rate | 1 | 0.1–5 each |
| playback.direction | forward | forward, reverse |
| durationMs | object 1500; camera 5000 | integer 1–4,294,967 ms; multiply by 1000 exactly for µs |
| phase | 0 | normalized cycle position in [0,1) |
| easing | easeInOutSine for Block; linear otherwise | listed Easing values, subject to capability |
| loop | Block pingPong; other objects repeat | repeat, pingPong, subject to continuity |
| yawDeg / pitchDeg / rollDeg | 20 / 25 / 0 for new spatial view | [-360,360] each |
| zoom | 1 | [0.25,1]; zoom above 1 requires a separately approved fit/clip policy |
| camera.motion | fixed | supported path or explicit unsupported-config |
| custom axis | required for orbit | finite components [-1,1], nonzero; stable normalization |
| angleDeg | 360 for orbit | [0,360] |
| color | #8b5cf6 for spatial presets | six-digit hexadecimal RGB |
| opacity | 1 | [0,1] |
| lighting | soft | none, soft, subject to capability |
| delayMs (runtime option) | 0 | integer [0,60000] |

For the fixed Block profile, omission of the camera means the existing analytic view, not yaw/pitch/roll zero. Default Block fit remains H-06. The default Block palette is the existing mint palette; no arbitrary RGB or new material is synthesized by the legacy adapter. Normalization of omitted legacy Block camera/material preserves their omission (it does not fill spatial defaults); a normalized legacy config must re-import without changing profile. Do not route an explicit arbitrary camera, a different lighting model or unsupported opacity through the qualified fixed-view adapter. Unsupported combinations fail explicitly rather than silently falling back. Spatial fit must use a stable bounded envelope over the supported motion/view domain; zoom must not violate containment in the default fit policy. Zoom above 1 is not admitted by the initial fit policy.

### Preset geometry

| Preset | Proposed defaults and ranges |
| --- | --- |
| Block | halfEdge 0.5 [1/1024,1]; gap 0.75 [0,4] (accepted internal domain) |
| Orbit | count 8 [1,32]; radius 1.5 [0.25,3]; size 0.25 [0.05,0.5]; require size <= radius/2 and the D1 disjointness bound below |
| Helix | count 12 [2,32]; turns 2 [1,4]; radius 1 [0.25,3]; height 2 [0.25,4] |
| Crystal | size 1 [0.25,2]; pulse 0.15 [0,0.5] |
| Wave | count 9 [2,32]; amplitude 0.5 [0,2]; wavelength 4 [2,16] |
| Particle | count 32 [1,64]; radius 1.5 [0.25,3]; seed 0 [0,4294967295] |

These bounds describe configuration domains. The private D1 slice applies the [Orbit fit and separation contract](specifications/orbit-d1.md) within those domains. The four later presets each require a preview and geometry semantics before implementation.

## Motion semantics

One monotonic host clock drives both tracks; no renderer owns a clock. For a track, duration means one traversal, so a repeat cycle is D and a ping-pong cycle is 2D. Let c be the normalized **cycle** position, increasing with forward and decreasing with reverse. Advance at signed global speed times local rate divided by cycle duration; wrap into [0,1). The configuration phase is the initial cycle position, not eased pose phase.

For repeat use p=c. For ping-pong use p=2c on the first half and p=2(1-c) on the second half. Apply easing to p, not c. Thus ping-pong phase 0.5 is the far endpoint; repeat wraps at phase 1. EaseInOutCubic is 4p^3 below 0.5 and 1-4(1-p)^3 above it. Repeat is allowed only for paths whose start/end poses agree; otherwise reject it. These formulas specify proposed real semantics, not permission to replace the existing integer-remainder Block contract with rounded division.

For default Block, reuse exact existing integer µs, first successful commit origin, ping-pong reduction, hard pose predicates and Linear/Sine easing. New phase, seek-like reset, cubic, direction/rate and track controls require a scoped approved extension; D1 may reject unsupported values. The host must retain elapsed-time overflow/failure semantics. Define a checked phase accumulator, quantization, numerical comparison and boundary tests in the relevant amendment before advanced implementation.

Camera orientation candidate: right-handed coordinates, active rotations using column vectors, apply yaw about +Y, then pitch about +X, then roll about +Z, i.e. Rz(roll) Rx(pitch) Ry(yaw). Use the inverse camera orientation for world-to-view. Apply camera motion as a world-axis rotation before world-to-view (camera orientation Qmotion Qbase). For fixed Block preserve H-05 without reinterpretation. All angles at the public boundary are degrees. Spatial default is an orthographic view centered on the motif; no arbitrary target or perspective is required for D1.

The nine path candidates are fixed, left/right (negative/positive Y), up/down (positive/negative X), diagonalRight/diagonalLeft (normalized axes [-1,1,0] / [-1,-1,0]), swing (Y axis, -30 to +30 degrees, ping-pong), and custom orbit. For full orbital paths, use 360 degrees times eased traversal phase; default repeat. Swing starts at -30 degrees and defaults to ping-pong; reject repeat for swing or a partial custom orbit unless endpoints are equivalent. The names describe camera motion and must be visually confirmed in D2; they are not claims about the inaccessible Creative Lab source.

## Lifecycle and updates

| Operation | Required proposed behavior |
| --- | --- |
| createLoader | Validate and snapshot config; require an eligible connected container in the chosen host profile. Allocate no rendering surface or animation wake before show. One live handle per slot; duplicate ownership fails. |
| show | Establish new wanted generation, optional delay, then initialization and first eligible commit. Idempotent while wanted, including pending/suspended. After a failed activation, an explicit show may retry with a fresh generation. |
| hide | Synchronously withdraw current intent and detach owned visuals. Cancel owned wakeups and retire pending work; late results cannot publish. Clear the explicit pause and timeline. Repeated hide is a no-op. |
| pause / resume | Idempotent while wanted; freeze/resume both track cursors without a discontinuity. While hidden, failed or destroyed, no work is scheduled (destroyed rules below). Before first commit, only change the pause flag. |
| reset | While wanted, restore both tracks to configured initial phases without changing configuration or explicit pause. A pending activation uses the new reset state at its first commit. Hidden reset has no effect. |
| configure | Full replacement, not deep merge. Missing fields restore defaults. Validate and check supported capabilities before changing intent or live state. On failure, retain prior config and visual. |
| getConfig / getState | Return detached snapshots; normalized config includes version and explicit applicable defaults. submitted denotes a successful current presentation commit, not physical screen visibility. suspended denotes wanted but currently not drawable. |
| destroy | Terminal, idempotent, synchronous withdrawal and release of slot ownership; late work is retired. getState/getConfig remain readable, hide/destroy are no-ops, other mutating methods throw destroyed. |

The first successful commit establishes the clock origin. Delay and initialization before that commit accrue no time. Once established, hidden/zero-size/reduced-motion suspension does not pause logical time unless explicitly paused; reduced motion displays a stable approved direct pose, with no recurring animation wake. Unknown motion preference takes the conservative static path. Returning to motion evaluates current logical time. Hide differs from suspension: hide discards the activation and restarts on next show.

Same-preset configure preserves both raw cycle cursors at one sampled transition time, even when direction, duration, rate or loop changes. This preserves phase, not necessarily geometry when loop/easing/shape changes. An explicit change of configured phase reanchors only that track to its new initial cycle phase. Changes of camera path type restart the camera track only. Preset replacement starts a new generation with configured initial phases. Appearance-only updates preserve both cursors. If the supported adapter must be replaced, withdraw old visuals synchronously; publish only a current-generation frame. Do not promise gapless structural replacement. Reset is explicit reanchoring, not application progress.

Configuration and invalid-container failures are synchronous typed errors (a stable code plus message); unsupported combinations are rejected before changing an instance. Async initialization, clock, evaluation and presentation failures retire the affected generation, expose a failed state and withdraw its visuals. Cleanup diagnostics are recorded without giving the loader authority over application success. No automatic infinite retry or hidden renderer fallback. Detailed diagnostics and async notification ergonomics can be added after D1 if needed; do not expose native capabilities or internal mutable state.

## D1 integration boundary

Use a private factory bound to the existing R3 enrollment for the first vertical slice, not an arbitrary late-import shim. Keep that enrollment and native capability table private. The final ordinary npm experience remains a product goal, with a separate proposed trust-profile decision described in [ADR-0006](decisions/ADR-0006-declarative-api-foundation.md). No Wasm delivery format or package export is adopted here.

The private D1 candidate implements the following subset. See the [Orbit contract](specifications/orbit-d1.md) for numerical, view, visibility and resource semantics.

| D1 capability | Block adapter | Orbit adapter |
| --- | --- | --- |
| Preset geometry | Existing exact h/g contract | Equal-radius solid spheres on a ring in XZ; center i = (R cos(theta+2pi i/N), 0, R sin(theta+2pi i/N)), theta = 2pi p. For N>=2 require size < R sin(pi/N) to keep distinct spheres disjoint; reject non-admitted combinations. |
| Playback | Default speed/rate 1, forward, phase 0, pingPong, Linear/Sine, integer µs D | Default speed/rate 1, forward, phase 0, repeat, Linear, integer µs D; phase from exact remainder t mod D before division. |
| View | Existing H-05/06 fixed analytic view; no explicit camera/material fields | Fixed orthographic spatial default orientation and stable envelope from radius+size; no animated camera or explicit orientation change yet. |
| Appearance | Existing mint palette | Fixed default violet RGB, opaque solid spheres with simple orientation-consistent shading; no configurable opacity or lighting yet. |
| Runtime | create, show, hide, pause, resume, getConfig, getState, destroy | Same minimal handle |

Normalized default-valued playback fields remain admissible. Legacy Block omissions and default spatial view/material must round-trip without introducing an unsupported override. Keep non-admitted values and operations explicit: the private D1 type and runtime expose only supported fields/operations; the complete proposed type above is a target, not a declaration of D1 capabilities. For an explicit retry of a failed Block activation, withdraw its failed receipt before asking the legacy Host to show again. The Orbit adapter draws bounded projected opaque spheres as shaded discs in deterministic depth order. Its visibility proof applies only to the admitted equal-sphere geometry. No general scene graph is required.

The admitted options are `container`, `config` and the integer runtime option `delayMs` (default 0). Config accepts version 1 or omission, a supported preset, optional default-valued playback, and the preset-specific object fields in the table. `durationMs` defaults to 1500. Explicit camera and material fields are rejected. Normalization copies the input and reports version, playback and object defaults. Export with `JSON.stringify(loader.getConfig())` and import via `JSON.parse` into the same validator.

Omit optional configuration properties to use their defaults. The Web TypeScript project checks this rule with `exactOptionalPropertyTypes`. The private input types also exclude the other preset's geometry fields when the caller assigns a variable. Other extra fields can still pass through structural assignment, casts or untyped input. Runtime validation checks all input, including parsed JSON, for allowed fields and values.

For example, this D1 input uses the default fixed view and material with five larger spheres and a 2.2-second cycle.

```json
{
  "version": 1,
  "preset": "orbit",
  "object": { "count": 5, "radius": 1.2, "size": 0.4, "durationMs": 2200 }
}
```

The private handle implements the runtime operations in the table and the cleanup reporting below. Explicit hide discards activation time and pause intent. An explicit show after an activation failure retries, and destroy releases the slot for a separate new handle. Independent tracks, camera customization and configuration replacement remain proposed extensions. See the [development guide](development.md#private-d1-browser-example) for the browser example.

### Private cleanup diagnostics

`getDiagnostics()` returns a detached snapshot with `cleanup` entries and a `droppedCleanupCount`. Each entry has a decimal-string `activationId`, `code: "cleanup"`, the failed cleanup `stage`, and `residualResourceStatus: "unknown"`. The ID is local to the handle and starts at `"1"`. It advances only when the Host starts a new generation, including an explicit retry. Failures from multiple releases in one generation share the same ID.

The stage is the original internal label, such as `detach` or `surface`. The history retains labels of 1–64 ASCII characters that start with a letter or digit. Spaces, periods, underscores and hyphens are also allowed after the first character. Other labels appear as `null`. The unknown residual status means the failed operation could not establish successful release.

The handle retains the 32 most recently reported cleanup failures in report order. Each eviction increments `droppedCleanupCount` up to `Number.MAX_SAFE_INTEGER`. Reads leave the history available, and deferred failures can add entries after hide, replacement or destroy. The history stores only these diagnostic fields. The legacy Host receipt keeps its existing diagnostic interface.

`getState()` continues to report lifecycle status and operational failures. Cleanup reports cannot change that state or the result of application work. The caller can read `getDiagnostics()` after destroy to inspect late cleanup failures.
