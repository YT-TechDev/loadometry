# Environment, CSP and limitations

What the unpublished `loadometry` package needs from its environment, and what it does and does not claim. Production and release remain NOT QUALIFIED. The Phase 5B results come from headless software tests on one Linux VM. Phase 6B-4 adds scoped Owner observations on iPhone and Windows. Shipping-browser support remains unqualified. [Phase 5B](../../research/evidence/phase-5b-r2/README.md) · [Phase 6B evidence](../phase-6b-evidence.md)

## Requirements at a glance

| Topic | Requirement |
| --- | --- |
| Module system | ESM only; import from your own application code, once per page |
| Runtime dependencies | None. The WebAssembly module is embedded in the entry |
| Server | `import` and `normalizeConfig` work. `createLoader` needs a browser document |
| Browser | Capability-based; see [Browser requirements](#browser-requirements) |
| CSP | `'wasm-unsafe-eval'` in `script-src`; nothing else is required |
| Container | A connected `HTMLElement` of the document that imported the package |
| Reduced motion | Followed automatically; static pose |

## Browser requirements

Support is decided by capabilities checked on the first valid `createLoader()` call, not by user-agent strings. A missing capability throws `unsupported-environment`; there is no degraded mode.

Required: WebAssembly compilation and instantiation (and `'wasm-unsafe-eval'` where a CSP is present), closed shadow roots, `ResizeObserver`, `matchMedia`, `AbortController`, `requestAnimationFrame`, `performance.now`, the CSSOM operations used for styling, and **no legacy `MutationEvent`**. The last one is the binding constraint: an engine that still exposes mutation events is rejected.

What has been observed:

| Engine | Result |
| --- | --- |
| Playwright Chromium 145, Firefox 146, WebKit 26 (headless, Linux) | All capability checks passed and the package acceptance suite ran |
| Shipping browser versions | **No version is claimed as supported** |
| Native iPhone Safari | Three scoped Orbit BFCache scenarios and preliminary Block and Particle callback observations recorded in Phase 6B |
| macOS and iPadOS Safari, other iOS browsers | **NOT VERIFIED** |
| Physical presentation, real-network delivery | **NOT VERIFIED** |

Playwright WebKit is not Safari. Vendor notes: Chrome removed mutation events in Chrome 127 and Firefox in Firefox 140; no Safari removal version was established ([ADR-0009](../decisions/ADR-0009-package-wasm-delivery.md#browser-support)). Review shipping-browser claims against the capability floor and the scoped evidence in Phase 6C.

## Server rendering

- Importing the package performs no browser work, so a server module may import `normalizeConfig` and the types.
- Never call `createLoader` while rendering on the server. Create the loader in a browser-only lifecycle hook (for example `useEffect` or an event handler).
- If it is called on a server it validates the options first, then throws `unsupported-environment`.

## Content Security Policy

| Directive | Requirement |
| --- | --- |
| `script-src` (or `default-src` without `script-src`) | Must include `'wasm-unsafe-eval'`. Without it the Wasm compile is blocked and the loader reports an `initialization` failure |
| `'unsafe-eval'` | Not needed. Do not add it for Loadometry |
| `connect-src` | Not needed; the Wasm is embedded and no request is made |
| Inline scripts | Not needed |
| `style-src` / `style-src-attr` | No `'unsafe-inline'` is needed. Styling is written through the CSSOM. All six presets were rendered under a strict policy in the three headless engines |
| Trusted Types (`require-trusted-types-for 'script'`) | Unaffected |

```http
Content-Security-Policy: default-src 'self'; script-src 'self' 'wasm-unsafe-eval'
```

## Reduced motion

The loader follows `prefers-reduced-motion` automatically. With reduced motion, or when the preference cannot be determined, it shows a stable static pose (object and camera at traversal zero) and does no recurring work. The loader re-reads the preference while it runs (the private playground exercises this), there is no option to override it in v0.1.0, and the package emits no event when it changes. Application-level status text and `aria-busy` remain your responsibility either way.

## Accessibility

The loader is decorative: its mount is `aria-hidden`, inert, unfocusable and pointer-transparent, inside a closed shadow root, and it never announces anything. Provide a text status such as `role="status"`, set `aria-busy` where appropriate and manage focus yourself. Actual assistive-technology and forced-color behavior have not been qualified.

## Sizing

The loader renders only inside the container you provide and never changes its layout. It fits a centered square uniformly into the container's content box, so give the container an explicit size (for example `width: 48px; height: 48px`). A zero-size container leaves the loader `suspended` until it has a size. Resizing the container re-fits the visual. Small sizes reduce legibility (documented limits at 24 px for mark separation and Crystal facets); see the [preset guide](presets.md#choosing-a-size).

## Documents, frames and the back/forward cache

- The container must belong to the document of the realm that imported the package. Containers from another document are rejected with `invalid-container`.
- **Iframes** are adopted conditionally. Enrollment inside same-origin and cross-origin iframes, rejection of foreign containers and frame removal during initialization passed in the three headless engines. Import the package inside the frame that owns the container.
- **Back/forward cache** is adopted conditionally. A page restored from the cache keeps its loaders and continues without a time jump in Chromium and Firefox. The Phase 5B WebKit preference change was **BLOCKED** by the test driver. Phase 6B logged three successful native iPhone Safari functional scenarios, including off→on and on→off changes after restoration. The broader native Safari and WebKit scope remains open. A page unloaded without entering the cache revokes the package instance and destroys its loaders. An intermittent Firefox restore timeout in the reduced-motion cycle (2 of 18 runs in an earlier phase) has an undetermined cause.

## Trust model (Profile B)

The application realm and every script in it are trusted. The package captures the browser operations it uses at the first valid `createLoader()` call and uses the captured operations afterwards. It does not defend against scripts that replace browser built-ins before that call, hostile `Proxy` inputs or a second copy of the package, and it mutates no global or prototype. Do not describe it as a sandbox for untrusted code.

## Verified and not verified

| Area | Status |
| --- | --- |
| Vanilla ESM with an import map; esbuild bundle; Vite 8.4.2 | Packed-tarball acceptance in headless Chromium (native ESM in three engines) |
| React 19.3.1 (Vite production build and StrictMode development) | Three headless engines, twelve cases |
| Next.js 16.5.1 App Router (`next build` / `next start`) | Headless Chromium, 16 checks |
| webpack, Vue, Svelte, other Next.js or React versions, other bundlers | **NOT VERIFIED** |
| TypeScript consumer type checks (`bundler`, `node16`, `node10` resolution) | Verified against the packed declarations |
| Physical-device and native iPhone observations, actual-size visual ratings | Scoped Phase 6B observations and Owner ratings |
| Physical FPS, real-network timing, supported instance counts, native assistive technology and forced colors | **NOT VERIFIED** |

Other combinations may work, but nothing is claimed for them.
