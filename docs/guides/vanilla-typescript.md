# Integration guide: Vanilla TypeScript

Use Loadometry from plain TypeScript or JavaScript with no framework. The package is unpublished, so install it from a locally built tarball (see [Install](#install)). The qualified vanilla path is a bundler-built or import-map ESM page; other setups are not claimed.

## Install

Build the private tarball in a checkout of this repository, then install it into your project. See the [package workflow](../development.md#package) for the toolchain.

```sh
# in the loadometry checkout
node packages/loadometry/build.mjs            # writes target/package/loadometry-0.1.0-dev.0.tgz

# in your project
npm install /path/to/loadometry/target/package/loadometry-0.1.0-dev.0.tgz
```

The package has no runtime dependencies. TypeScript resolves its declarations under `bundler`, `node16` and `node10` module resolution. The packed-tarball acceptance covered an esbuild bundle, Vite 8.4.2 (build and dev) and native ESM with an import map.

## Minimal example

An element with an explicit size is the container. The application owns the status text and the work; the loader only decorates the wait.

```html file=index.html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>Loadometry</title>
  </head>
  <body>
    <button id="save" type="button">Save</button>
    <div id="spinner" style="width: 48px; height: 48px"></div>
    <p id="status" role="status"></p>
    <script type="module" src="/src/main.ts"></script>
  </body>
</html>
```

```ts file=src/main.ts
import { createLoader } from "loadometry";

const button = document.querySelector<HTMLButtonElement>("#save")!;
const status = document.querySelector<HTMLElement>("#status")!;

// Created once, hidden, and owning #spinner until destroy().
const loader = createLoader({
  container: document.querySelector<HTMLElement>("#spinner")!,
  config: { preset: "orbit", object: { count: 6 } },
});

// Replace with your own request.
const saveData = () => new Promise<void>((resolve) => setTimeout(resolve, 1500));

button.addEventListener("click", async () => {
  button.disabled = true;
  status.textContent = "Saving…"; // the application owns the message
  loader.show();
  try {
    await saveData();
    status.textContent = "Saved";
  } finally {
    loader.hide(); // synchronous; never waits for the animation
    button.disabled = false;
  }
});
```

Serve it with any bundler that resolves `loadometry` (for example `npm install --save-dev vite` and `npx vite`).

## Lifecycle

| When | Call |
| --- | --- |
| Once, after the container exists in the document | `createLoader({ container, config })` |
| An operation starts | `loader.show()` |
| The operation settles (success, failure or cancel) | `loader.hide()` in `finally` |
| The view or component that owns the container goes away | `loader.destroy()` |

- `show()` is idempotent, so overlapping operations may call it repeatedly. Track your own counter if one operation finishing must not hide a loader that another operation still needs.
- Use `delayMs` to avoid flashing the loader for fast operations: `createLoader({ container, config, delayMs: 200 })`. The loader appears only if the work is still running after the delay.
- A container can have only one live loader. Call `destroy()` before creating another loader on the same element.
- You never need to wait for the animation: `hide()` and `destroy()` detach the visual before they return.

## Configuration updates

`configure()` replaces the whole configuration and validates it first. An invalid configuration throws and leaves the previous configuration and visual untouched.

```ts file=src/configure.ts
import { LoaderError, normalizeConfig, type Loader, type Preset } from "loadometry";

declare const loader: Loader;
declare const select: HTMLSelectElement;
declare const output: HTMLElement;

// Switch preset from a control. Block and the spatial presets take different fields,
// so build a complete configuration each time.
select.addEventListener("change", () => {
  try {
    loader.configure({ preset: select.value as Preset });
  } catch (error) {
    if (error instanceof LoaderError) output.textContent = `Rejected: ${error.code}`;
    else throw error;
  }
});

// Load a saved configuration (for example JSON exported from `loader.getConfig()`).
export function applySaved(json: string) {
  const config = normalizeConfig(JSON.parse(json)); // throws LoaderError on bad input
  loader.configure(config);
}
```

A preset change, or a different `count` for Orbit, Helix, Wave or Particle, replaces the visual: the loader withdraws the old one synchronously and presents the new one after a fresh delay and initialization, without another `show()`. Other edits keep the running animation.

## Errors

```ts file=src/errors.ts
import { createLoader, LoaderError } from "loadometry";

declare const container: HTMLElement;

export function tryCreate() {
  try {
    return createLoader({ container, config: { preset: "orbit" } });
  } catch (error) {
    if (!(error instanceof LoaderError)) throw error;
    // error.code: "invalid-config" | "unsupported-config" | "unsupported-environment" | "invalid-container" | "initialization"
    console.warn("Loader unavailable:", error.code);
    return null; // the application still works without the decoration
  }
}
```

Treat the loader as optional decoration. After creation, a failed activation does not throw; read `loader.getState()` (`status: "failed"`, `error.code`) if you care, and call `show()` again to retry. See the [error table](../reference/public-api.md#errors).

## Reduced motion

Nothing to do: with `prefers-reduced-motion: reduce`, or when the preference is unknown, the loader shows a stable static pose and runs no animation. Keep your text status so the wait is communicated either way.

## Strict CSP

Add `'wasm-unsafe-eval'` to `script-src`; no inline-style, `connect-src` or `'unsafe-eval'` exception is needed.

```http
Content-Security-Policy: default-src 'self'; script-src 'self' 'wasm-unsafe-eval'
```

The example above sets `style="width: 48px; height: 48px"` on the container only to keep it short. Under a policy that forbids inline style attributes, size the container with a stylesheet class instead. The loader's own styling does not depend on `'unsafe-inline'`.

## Native ESM without a bundler

Because the package is a single ESM file, an import map works:

```html
<script type="importmap">
  { "imports": { "loadometry": "/vendor/loadometry/dist/index.js" } }
</script>
<script type="module" src="/main.js"></script>
```

Copy `dist/` from the installed package to a path your server serves. Native ESM was exercised in headless Chromium, Firefox and WebKit.

## Troubleshooting

| Symptom | Cause |
| --- | --- |
| `unsupported-environment` | No browser document, a missing browser capability (including legacy mutation events), or an earlier failed enrollment. Reload the page |
| `invalid-container` | The element is not connected, belongs to another document, or already owns a loader |
| Status stays `suspended` | The container has zero size (the loader presents once it has a size), or the document is hidden. `suspended` is also reported briefly while initialization runs |
| `getState()` reports `destroyed` with `invalid-container` | The container was removed from the document. Create a new loader for a new container |
| `initialization` failure in `getState()` | A CSP without `'wasm-unsafe-eval'` |
