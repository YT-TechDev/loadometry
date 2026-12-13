# Loadometry for coding agents

`loadometry` **{{packageVersion}}** is an ESM package for decorative Web motion. The installed [manifest](./package.json) identifies the package. Configuration version 1 is independent.

Start with [capabilities.json](./docs/capabilities.json). Look up `presets[name]` for keys, object settings, normalized defaults and restriction IDs. Resolve IDs in `restrictions` and shared settings at the root. References are relative to the index. Use the [JSON Schema](./schema/config.schema.json) for editor feedback and [declarations](./dist/index.d.ts) for exact types. Metadata is descriptive only.

## Quick start

The runtime exports are `createLoader`, `createCameraLoader`, `normalizeConfig` and `LoaderError`. Import and normalization work on the server. Pass JSON text through `JSON.parse` and then `normalizeConfig` for authoritative validation. Handle syntax errors and inspect `LoaderError.code` for rejected input.

For declarative motion, call `createLoader({ container, config: { preset: "orbit" } })` and call `show()` on the returned handle. Choose `createCameraLoader` for explicit camera control on a spatial preset. Block has a fixed view and rejects camera methods and any own camera key, even undefined. Use plain own data. Only admitted optional keys treat undefined as omission. Check [Orbit spacing](./docs/presets.md#geometry) even when the schema passes. Swing and partial camera orbits require pingPong.

## Mount and take over a camera

```ts file=camera-takeover.ts
import { createCameraLoader, normalizeConfig, type Orientation } from "loadometry";

export function mount(container: HTMLElement) {
  const config = normalizeConfig({ preset: "orbit" });
  const loader = createCameraLoader({ container, config });
  const home = loader.getCameraPose();
  loader.show();
  return {
    beginDrag() {
      const held = loader.holdCamera();
      if (!held) return null;
      return {
        origin: held.orientation,
        move(orientation: Orientation) {
          return loader.transitionCamera({
            target: { orientation, zoom: held.zoom }, durationMs: 0,
          });
        },
      };
    },
    reset: () => loader.transitionCamera({ target: home, durationMs: 600 }),
    tint: () => loader.configure({ ...config, appearance: { baseColor: "#3366CC" } }),
    clearTint: () => loader.configure(config),
    dispose: () => loader.destroy(),
  };
}
```

Hold once at drag start. Apply application quaternion deltas to the held origin. Stop on cancellation, lost capture or ownership loss. The application owns scrolling, pointer arbitration, keyboard alternatives, focus, work and accessible status (use a separate `role="status"`).

`show()` requests activation. A true command result means intent accepted. Presentation can still fail. Check `getState()` for failure. Hidden or failed handles return false for transitions and null for hold. Reduced or unknown motion preference uses static motion and snaps transitions to target.

`getConfig()` retains configured Euler angles. `getCameraPose()` samples the effective base quaternion and zoom before periodic motion, independent of the last drawn frame. **R1-01** — Re-admission normalizes again and may change bits, duplicate detection or the branch near a half-turn. Use `holdCamera()` for exact internal retention.

## Integrate and clean up

Create one handle in a client effect after mount. Use a sized, connected, exclusive HTMLElement. Apply fresh immutable snapshots with `configure()` on the same handle. It replaces the full config and preserves the previous one on rejection. Equal camera values and color-only edits keep the deadline. Base changes and structural replacements clear commands. Omit appearance to restore the default palette. Only opaque `#RRGGBB` is supported.

Call `hide()` synchronously when work ends and `destroy()` synchronously in effect cleanup, including StrictMode replay. Keep work usable on failure. Use one copy per trusted realm with intact browser APIs, embedded Wasm allowed by CSP (`'wasm-unsafe-eval'`) and no legacy MutationEvent. The first valid creation captures browser operations. Enrollment failure or revocation requires reload. See [environment and framework examples](./docs/integration.md) and [API reference](./docs/api-reference.md).

There are no progress APIs, runtime discovery, material or opacity settings, renderer selection, built-in gestures, inertia or external Wasm assets.
