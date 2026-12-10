# loadometry

Geometry in Motion. Lightweight, framework-independent 3D loading motion for the Web.

> **Unpublished.** This package is `private: true` and is not on any registry, so `npm install loadometry` does not work. Browser support is not yet qualified, and no shipping-browser version is claimed. Production and release are not qualified.

## Usage

```ts
import { createLoader } from "loadometry";

const loader = createLoader({
  container: element, // a connected HTMLElement with an explicit size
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

The loader is decorative. Your application owns progress, results, cancellation, focus and accessible status (for example a `role="status"` message). The loader never delays completion, and `hide()` and `destroy()` withdraw it synchronously.

Customize with plain JSON-compatible data. Omitted fields use defaults:

```ts
createLoader({
  container: element,
  delayMs: 200, // optional: appear only if the work lasts longer than this
  config: {
    preset: "helix",
    playback: { speed: 1.2 },
    object: { count: 16, turns: 3, durationMs: 2000 },
    camera: { pitchDeg: 15, motion: { type: "orbit", axis: [0, 1, 0], durationMs: 8000 } },
  },
});
```

## API

| Export | Purpose |
| --- | --- |
| `createLoader(options)` | Creates a hidden loader in `options.container`. Options are `container`, `config` and optional `delayMs` (integer ms, 0 to 60000) |
| `normalizeConfig(config)` | Validates and normalizes a motion configuration. Works without a document, for example on a server |
| `LoaderError` | The only thrown error. Detect it with `error.name === "LoaderError"` and its stable `error.code` |

A loader has `show()`, `hide()`, `pause()`, `resume()`, `reset()`, `configure(config)`, `getConfig()`, `getState()`, `getDiagnostics()` and `destroy()`. All are synchronous.

Presets: `block`, `orbit`, `helix`, `crystal`, `wave` and `particle`. Each has a fixed palette; color and material are not configurable in v0.1.0. Block has a fixed view; the other five accept a `camera`.

`configure()` replaces the whole configuration and is atomic: an invalid configuration throws `invalid-config` or `unsupported-config` and keeps the previous configuration and visual. An explicitly `undefined` optional field means the default. `getConfig()` returns the normalized configuration, which you can export with `JSON.stringify`.

Error codes: `invalid-config`, `unsupported-config`, `unsupported-environment`, `invalid-container`, `initialization`, `evaluation`, `presentation`, `clock` and `destroyed`.

## Environment

- ESM only, with no runtime dependencies. The WebAssembly module is embedded in `dist/index.js`, so there is no asset to host.
- Importing the package does no drawing, network request or scheduling. `normalizeConfig` works in Node.js. `createLoader` needs a browser document, so call it only in browser code (for example in a React effect).
- Under a Content Security Policy, allow `'wasm-unsafe-eval'` in `script-src`. Inline styles are set through the CSSOM, so `'unsafe-inline'` is not required.
- Reduced motion is followed automatically with a static pose.
- Import the package once, from the application's own trusted code. The first `createLoader` call captures the browser APIs it uses. Engines that still expose legacy mutation events are rejected with `unsupported-environment`.
- Use the package from one realm. Containers must belong to the document of the realm that imported it.
- Verified only in headless software tests: Chromium, Firefox and WebKit engines, React 19.3.1, Vite 8.4.2 and Next.js 16.5.1. Everything else is not verified.

## Documentation

Documentation lives in the repository, not in this package:

- [README and quick start](https://github.com/YT-TechDev/loadometry#readme)
- [Public API reference](https://github.com/YT-TechDev/loadometry/blob/main/docs/reference/public-api.md)
- [Preset guide](https://github.com/YT-TechDev/loadometry/blob/main/docs/guides/presets.md)
- Integration guides: [Vanilla TypeScript](https://github.com/YT-TechDev/loadometry/blob/main/docs/guides/vanilla-typescript.md), [React](https://github.com/YT-TechDev/loadometry/blob/main/docs/guides/react.md), [Next.js](https://github.com/YT-TechDev/loadometry/blob/main/docs/guides/nextjs.md)
- [Environment, CSP and limitations](https://github.com/YT-TechDev/loadometry/blob/main/docs/guides/environment.md)

## License

MIT
