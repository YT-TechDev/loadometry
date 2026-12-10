# loadometry

Geometry in Motion. Lightweight, framework-independent 3D loading motion for the Web.

> **Unpublished.** This package is `private: true` and is not on any registry. Browser support is not yet qualified. No shipping-browser version is claimed.

## Usage

```js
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

The loader is decorative. Your application owns progress, results, cancellation and accessible status. The loader never delays completion, and `hide()` and `destroy()` withdraw it synchronously.

## API

| Export | Purpose |
| --- | --- |
| `createLoader(options)` | Creates a hidden loader in `options.container`. Options are `container`, `config` and `delayMs` |
| `normalizeConfig(config)` | Validates and normalizes a motion configuration. Works without a document, for example on a server |
| `LoaderError` | The only thrown error. Detect it with `error.name === "LoaderError"` and its stable `error.code` |

A loader has `show()`, `hide()`, `configure(config)`, `getConfig()`, `getState()`, `getDiagnostics()` and `destroy()`.

Presets: `block`, `orbit`, `helix`, `crystal`, `wave` and `particle`.

`configure()` is atomic. An invalid configuration throws `invalid-config` and keeps the previous one. An explicitly `undefined` optional field means the default.

## Environment

- ESM only, with no runtime dependencies. The WebAssembly module is embedded in `dist/index.js`, so there is no asset to host.
- Importing the package does no drawing, network request or scheduling. `normalizeConfig` works in Node.js. `createLoader` needs a browser document.
- Under a Content Security Policy, allow `'wasm-unsafe-eval'` in `script-src`. Inline styles are set through the CSSOM, so `'unsafe-inline'` is not required.
- Import the package once, from the application's own trusted code. The first `createLoader` call captures the browser APIs it uses. Engines that still expose legacy mutation events are rejected with `unsupported-environment`.
- Use the package from one realm. Containers must belong to the document of the realm that imported it.

## License

MIT
