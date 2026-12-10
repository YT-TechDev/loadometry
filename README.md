# Loadometry

**Geometry in Motion.**

Loadometry is a lightweight, framework-independent 3D loading and motion library for the Web. It draws small, expressive geometric animations inside a container you provide, without a general-purpose 3D engine. Configure object motion, camera motion, playback and shape with plain JSON-compatible data, and reuse the same configuration in a button, a panel or a full page region.

Motion is a visual experience, not application progress: your application keeps control of work, progress, cancellation, focus and accessible status. The loader never delays completion.

## Status

Loadometry is **under development and unpublished**. The `loadometry` package in [`packages/loadometry/`](packages/loadometry/README.md) is `private: true`: it is not on npm, and `npm install loadometry` does not work yet. Target version: v0.1.0. The public API is not frozen.

Phase 5B (the unpublished package) is integrated ([PR #18](https://github.com/YT-TechDev/loadometry/pull/18)). Production and release remain **NOT QUALIFIED**: browser support is verified only in headless software tests, and native and mobile Safari, physical devices, real networks and supported instance counts are deferred to Phase 6. See the [roadmap](docs/roadmap.md#current-position) for the exact status.

## Capabilities

- Six presets: Block, Orbit, Helix, Crystal, Wave and Particle.
- Independent object and camera motion for the five spatial presets (nine camera paths); fixed analytic view for Block.
- Playback speed and direction, per-track duration, rate, phase, easing and loop.
- Preset-specific geometry (counts, radius, size, turns, amplitude, seed and more).
- Container-relative sizing, with automatic reduced-motion handling.
- One small ESM entry (`createLoader`, `normalizeConfig`, `LoaderError`), no runtime dependencies, WebAssembly embedded, strict-CSP compatible (`'wasm-unsafe-eval'`).
- Synchronous `hide()` and `destroy()`, atomic `configure()`, deterministic cleanup.

Not in v0.1.0: color or material options, renderer selection, custom geometry, events, callbacks and progress values.

## Quick start

Because the package is unpublished, build the private tarball from a checkout and install it into your project. The [development guide](docs/development.md#package) lists the toolchain.

```sh
node packages/loadometry/build.mjs
npm install ./target/package/loadometry-0.1.0-dev.0.tgz   # from your project: use the absolute path
```

```ts
import { createLoader } from "loadometry";

const loader = createLoader({
  container: document.querySelector<HTMLElement>("#spinner")!, // give it a size, e.g. 48 × 48 px
  config: { preset: "orbit" },
});

loader.show();
try {
  await applicationWork();
} finally {
  loader.hide(); // synchronous; never waits for the animation
}

// On component or page teardown:
loader.destroy();
```

Call `createLoader` in browser code only. `normalizeConfig` is safe on a server.

## Presets

| Preset | Visual | Camera | Try |
| --- | --- | --- | --- |
| `block` | Eight cubes assemble and separate | Fixed view | `{ preset: "block" }` |
| `orbit` | Spheres circling on a ring | Yes | `{ preset: "orbit", object: { count: 6 } }` |
| `helix` | Beads along a rotating spiral | Yes | `{ preset: "helix", object: { turns: 3 } }` |
| `crystal` | A pulsing, rotating faceted solid | Yes | `{ preset: "crystal", object: { pulse: 0.25 } }` |
| `wave` | A row of beads with a traveling wave | Yes | `{ preset: "wave", object: { amplitude: 0.8 } }` |
| `particle` | A seeded cloud of grains | Yes | `{ preset: "particle", object: { seed: 7 } }` |

Each preset has a fixed palette. The [preset guide](docs/guides/presets.md) lists every setting, range and default.

## Configuration and lifecycle

```ts
import { createLoader, LoaderError } from "loadometry";

const loader = createLoader({
  container,
  delayMs: 200, // appear only if the work lasts longer than 200 ms
  config: {
    preset: "helix",
    playback: { speed: 1.2, direction: "forward" },
    object: { count: 16, turns: 3, durationMs: 2000 },
    camera: { pitchDeg: 15, motion: { type: "orbit", axis: [0, 1, 0], durationMs: 8000 } },
  },
});

loader.show();
loader.pause();
loader.resume();
loader.reset();

try {
  loader.configure({ preset: "wave" }); // replaces the whole configuration
} catch (error) {
  if (error instanceof LoaderError) console.warn(error.code); // previous configuration is kept
}

console.log(loader.getState().status);            // "hidden" | "pending" | "submitted" | "suspended" | "failed" | "destroyed"
console.log(JSON.stringify(loader.getConfig()));  // normalized, exportable
loader.hide();
loader.destroy();
```

A container has one live loader. Everything is synchronous; initialization continues in the background after `show()` and is observable through `getState()`. Details: [API reference](docs/reference/public-api.md).

## Framework independence

Loadometry is plain ESM with no framework dependency. Framework code is only a thin lifecycle wrapper around `createLoader`, `show`/`hide`, `configure` and `destroy`.

| Guide | Qualified with |
| --- | --- |
| [Vanilla TypeScript](docs/guides/vanilla-typescript.md) | Vite 8.4.2, esbuild, native ESM with an import map |
| [React](docs/guides/react.md) | React 19.3.1 (StrictMode and production build), Vite 8.4.2 |
| [Next.js (App Router)](docs/guides/nextjs.md) | Next.js 16.5.1 production build |

Vue, Svelte, webpack and other environments are **not verified**.

## Browser requirements and limitations

- Capability-based support; a missing capability throws `unsupported-environment`. Engines that still expose legacy `MutationEvent` are rejected.
- Observed only in headless Chromium, Firefox and WebKit on one Linux VM. **No shipping browser version, native Safari or iOS browser is claimed.**
- Content Security Policy: add `'wasm-unsafe-eval'` to `script-src`; no style or `connect-src` exception is needed.
- The application realm and its scripts are trusted; do not load more than one copy of the package.
- Open item: the WebKit reduced-motion re-read after back/forward-cache restoration is BLOCKED and moves to Phase 6.

Full details: [environment, CSP and limitations](docs/guides/environment.md).

## Documentation

| Document | Purpose |
| --- | --- |
| [API reference](docs/reference/public-api.md) | Exact exports, options, defaults, units, errors and lifecycle |
| [Preset guide](docs/guides/presets.md) | The six presets, shared and preset-specific settings, examples |
| [Vanilla TypeScript](docs/guides/vanilla-typescript.md), [React](docs/guides/react.md), [Next.js](docs/guides/nextjs.md) | Integration guides |
| [Environment, CSP and limitations](docs/guides/environment.md) | Browser requirements, CSP, reduced motion, trust model |
| [Product](docs/product.md) | Product direction and v0.1.0 scope |
| [API foundation](docs/api.md) | Working summary behind the API; the adopted [specification](docs/specifications/public-api-5a.md) is normative |
| [Architecture](docs/architecture.md) | Current baseline and decisions |
| [Roadmap](docs/roadmap.md) | Status, decision gates and remaining work |
| [Development](docs/development.md) | Contributor workflow and validation commands |
| [AGENTS.md](AGENTS.md) | Shared agent instructions |

Binding technical contracts are in the [decisions](docs/decisions/README.md) and [specifications](docs/specifications/README.md). [Research](research/README.md) preserves the original architecture records, experiments and evidence separately from product documentation. Coding agents: use the [API reference](docs/reference/public-api.md) and the [specification](docs/specifications/public-api-5a.md); do not assume options that they do not list.

## License

[MIT License](LICENSE)
