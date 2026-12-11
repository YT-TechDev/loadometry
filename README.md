# Loadometry

**Geometry in Motion.**

Loadometry is a lightweight, framework-independent 3D loading and motion library for the Web. It draws small, expressive geometric animations inside a container you provide, without a general-purpose 3D engine. Configure object motion, camera motion, playback and shape with plain JSON-compatible data, and reuse the same configuration in a button, a panel or a full page region.

Motion is a visual experience, not application progress: your application keeps control of work, progress, cancellation, focus and accessible status. The loader never delays completion.

## Status

Loadometry is **under development and unpublished**. The target is v0.1.0. Use the private development tarball for evaluation today. Production and release remain **NOT QUALIFIED**. See the [roadmap](docs/roadmap.md#current-position), [draft release notes](docs/release-notes-v0.1.0.md) and [qualification report](docs/phase-6c-qualification.md).

## Capabilities

- Six presets: Block, Orbit, Helix, Crystal, Wave and Particle.
- Independent object and camera motion for the five spatial presets (nine camera paths); fixed analytic view for Block.
- Playback speed and direction, per-track duration, rate, phase, easing and loop.
- Preset-specific geometry (counts, radius, size, turns, amplitude, seed and more).
- Container-relative sizing, with automatic reduced-motion handling.
- One small ESM entry (`createLoader`, `normalizeConfig`, `LoaderError`), no runtime dependencies, embedded WebAssembly and [controlled Strict CSP coverage](docs/guides/environment.md#content-security-policy).
- Synchronous `hide()` and `destroy()`, atomic `configure()`, deterministic cleanup.

Not in v0.1.0: color or material options, renderer selection, custom geometry, events, callbacks and progress values.

## Quick start

Build the private development tarball in a Loadometry checkout with the locked tools in the [development guide](docs/development.md#package).

```sh
umask 022
rustup target add wasm32-unknown-unknown
npm --prefix packages/web ci --ignore-scripts
node packages/loadometry/build.mjs
```

From your application directory, install the tarball using its absolute path.

```sh
npm install /absolute/path/to/loadometry/target/package/loadometry-0.1.0-dev.0.tgz
```

After a separately approved npm publication, the planned install command is `npm install loadometry@0.1.0`.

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

Call `createLoader` in browser code only. Size the container, and provide your own accessible status and focus handling. Importing the package and calling `normalizeConfig` work on a server.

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

A container has one live loader. Public methods return synchronously. Initialization continues in the background after `show()`, and `getState()` reports its state. Details: [API reference](docs/reference/public-api.md).

## Framework independence

Loadometry is plain ESM with no framework dependency. Framework code is only a thin lifecycle wrapper around `createLoader`, `show`/`hide`, `configure` and `destroy`.

| Guide | Tested with |
| --- | --- |
| [Vanilla TypeScript](docs/guides/vanilla-typescript.md) | Vite 8.4.2, esbuild, native ESM with an import map |
| [React](docs/guides/react.md) | React 19.3.1 (StrictMode and production build), Vite 8.4.2 |
| [Next.js (App Router)](docs/guides/nextjs.md) | Next.js 16.5.1 production build |

Vue, Svelte, webpack and other environments are **not verified**.

## Browser requirements and limitations

Admission is capability-based and rejects legacy `MutationEvent`. Packed acceptance covers pinned Chromium, Firefox and WebKit builds. Native iPhone Safari evidence covers three BFCache scenarios. See the [compatibility guide](docs/guides/environment.md) for the scope of those observations, the Strict CSP policy, the trusted application realm and the remaining gaps.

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
