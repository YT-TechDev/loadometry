# API direction

Status: Proposed design sketch, not an implemented or adopted public API. Names, shapes, defaults and units below are candidates for the next API-first design task. Do not use these examples as installation or compatibility claims.

## Integration model

Separate the serializable configuration from the application-owned container and runtime handle. Prefer one intuitive entry point and typed preset-specific options. Keep the renderer, Wasm memory and native capabilities private.

```ts
// Proposed shape only.
const loader = createLoader({
  container: element,
  config: { preset: "helix" },
});
loader.show();
```

The final import path, initialization prerequisites and error behavior remain open. In particular, the existing R3 SVG path requires an early trusted document bootstrap; a normal late ESM import alone has not been established as compatible with that contract.

## Declarative configuration

An example of a reusable JSON-compatible configuration:

```json
{
  "preset": "crystal",
  "playback": {
    "speed": 1.2,
    "direction": "forward"
  },
  "object": {
    "durationMs": 2000,
    "easing": "easeInOutSine"
  },
  "camera": {
    "yawDeg": 30,
    "pitchDeg": 20,
    "rollDeg": 0,
    "zoom": 1.1,
    "motion": {
      "type": "orbit",
      "axis": [-1, 1, 0],
      "angleDeg": 360,
      "durationMs": 5000,
      "easing": "linear",
      "loop": "repeat"
    }
  },
  "material": {
    "color": "#8b5cf6",
    "opacity": 0.9
  }
}
```

Object and camera motion should compose without sharing a forced cycle boundary. Global rate affects both; local rates and phases remain independent. The example uses milliseconds and degrees at the consumer boundary; exact conversion and duration semantics must be defined before implementation. In the existing Block contract, duration is one directional traversal, not the full ping-pong cycle. Do not reinterpret it silently.

Use JSON values only for serialized settings. Define defaults, finite ranges, discriminated preset options, normalized nonzero axes, unknown-field policy and configuration versioning before freezing a public schema. Validate a complete proposed configuration before applying it; invalid updates should not partially change a live instance. An imported configuration must not supply executable code or privileged handles.

## Runtime operations

Candidate operations: create, show, hide, pause, resume, reset, update configuration and destroy. Runtime speed changes should preserve phase; changing camera or appearance should not unintentionally reset object motion. Specify behavior for duration changes, preset replacement, seek, repeated calls and updates during initialization before implementation.

The application owns its asynchronous operation and calls the visual lifecycle independently of actual work progress. Destroy and withdrawal must preserve the existing lifecycle guarantees.

## Next design task

Define the TypeScript types, configuration normalization and validation, lifecycle semantics, examples for button/panel usage, default camera paths, and compatibility with the trusted host. Start with Block and one spatial preset as a vertical slice. Keep renderer and delivery decisions separate from the JSON-facing interface unless a concrete capability requires an explicit restriction.

See [product](product.md) and [architecture](architecture.md).
