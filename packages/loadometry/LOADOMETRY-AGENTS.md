# Loadometry for coding agents

`loadometry` **0.1.0** is an ESM package for decorative 3D loading motion on the Web. It contains a single entry with embedded Wasm and zero runtime dependencies. This guide applies to the installed version. Read only the sections needed for your current task.

## Quick start

Put a sized element and a separate status region in the client page.

```html
<div id="loader" style="width:48px;height:48px"></div>
<p id="status" role="status"></p>
```

```ts file=quick-start.ts
import { createLoader } from "loadometry";

const loader = createLoader({
  container: document.querySelector<HTMLElement>("#loader")!,
  config: { preset: "orbit" },
});
const status = document.querySelector<HTMLElement>("#status")!;

export async function withLoader(work: () => Promise<void>) {
  status.textContent = "Loading…";
  loader.show();
  try {
    await work();
    status.textContent = "Ready";
  } catch (error) {
    status.textContent = "Failed";
    throw error;
  } finally {
    loader.hide();
  }
}

export function dispose() {
  loader.destroy();
}
```

Call `withLoader` for a single operation at a time and `dispose` when removing the view. The app owns work, cancellation, progress, focus and accessible status. Use a stylesheet class to size the element under strict CSP.

## API and boundaries

The exact runtime exports are `createLoader`, `createCameraLoader`, `normalizeConfig` and `LoaderError`. Preset strings are `block`, `orbit`, `helix`, `crystal`, `wave` and `particle`.

Create one hidden handle per connected `HTMLElement`. `show()` requests activation. `hide()` withdraws synchronously and `destroy()` also releases ownership. `configure(config)` replaces the full configuration and keeps the old one on rejection. Handle methods are synchronous.

Import and `normalizeConfig` work on the server. Call `createLoader` after the browser container mounts. Use one copy per trusted application realm and a container from its document. An engine exposing legacy `MutationEvent` is rejected. CSP requires `'wasm-unsafe-eval'` in `script-src`. Reduced motion automatically uses a static pose.

Avoid generating progress APIs, events, callbacks, preload, CommonJS imports, renderer selection, external Wasm URLs, material, opacity or palette overrides, arbitrary CSS colors, or a camera for Block. The only supported color option is `appearance: { baseColor: "#RRGGBB" }`; omit it for the default palette. Keep the loader optional so an unsupported environment leaves application work usable.

For JSON input, use the schema for editor feedback and always call `normalizeConfig` for authoritative validation. An admitted optional field may be omitted to use its default. Orbit always requires `size ≤ radius / 2`; the additional strict binary64 lower-bound half-chord comparison applies from `count ≥ 6`. See the [Orbit spacing rule](./docs/presets.md#geometry). Inspect `LoaderError.code` for rejection and `getState()` for an activation failure.

For explicit camera control, use `createCameraLoader` (same options; `createLoader` is unchanged). Camera state is transient, not configuration: `getConfig()` keeps the configured camera and `getCameraPose()` reads the current pose. Take over a running transition with `holdCamera()` and send immediate poses with `durationMs: 0`:

```ts file=camera-takeover.ts
import { type CameraPose, createCameraLoader, type Orientation } from "loadometry";

const camera = createCameraLoader({
  container: document.querySelector<HTMLElement>("#loader")!,
  config: { preset: "orbit" },
});
const home = camera.getCameraPose(); // the configured camera
camera.show();

let start: CameraPose | null = null;
// Drag start: hold once for the exact current pose (null while hidden or failed).
export const dragStart = () => (start = camera.holdCamera());
// Drag move: an application-derived orientation, applied immediately.
export const dragMove = (orientation: Orientation) =>
  start && camera.transitionCamera({ target: { orientation, zoom: start.zoom }, durationMs: 0 });
export const goHome = () => camera.transitionCamera({ target: home, durationMs: 600 });
export const dispose = () => camera.destroy(); // synchronous; never wait for an animation
```

Re-sending a returned pose normalizes it again; use `holdCamera()` for the exact current pose. Block rejects camera methods. The library has no gestures or inertia.

When constructing a `LoaderError` directly, pass a listed `LoaderErrorCode` followed by a primitive string message. Missing or invalid arguments throw native `TypeError` without coercion. The inherited Error-style constructor is no longer supported.

## Find the next section

- Customize geometry or camera using [presets](./docs/presets.md).
- Find React cleanup, Next.js client boundaries or CSP in [integration](./docs/integration.md).
- Diagnose rejected input in [configuration validation](./docs/api-reference.md#configuration-validation), with the [JSON schema](./schema/config.schema.json) for editor tooling.
- Look up signatures and status in the [API reference](./docs/api-reference.md) and exact [TypeScript declarations](./dist/index.d.ts).
