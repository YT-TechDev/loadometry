# Environment, CSP and limitations

The published v0.1.1 patch inherits the v0.1.0 support scope for the same qualified runtime. That scope covers the tested packed consumer configurations, controlled Strict CSP and scoped Owner observations. [v0.1.1 publication record](../publication-checklist.md#v011-publication-record) · [Phase 6C qualification report](../phase-6c-qualification.md) · [Phase 6B evidence](../phase-6b-evidence.md)

## Requirements at a glance

| Topic | Requirement |
| --- | --- |
| Module system | ESM only; import from your own application code, once per page |
| Runtime dependencies | None. The WebAssembly module is embedded in the entry |
| Server | `import` and `normalizeConfig` work. `createLoader` needs a browser document |
| Browser | Capability-based; see [Browser requirements](#browser-requirements) |
| CSP | Allow the application module and `'wasm-unsafe-eval'` in the effective script policy |
| Container | A connected `HTMLElement` of the document that imported the package |
| Reduced motion | Followed automatically; static pose |

## Browser requirements

The first valid `createLoader()` call admits the realm based on capabilities. Missing enrollment capabilities raise `unsupported-environment`. A CSP that supports the browser APIs but blocks Wasm compilation produces `initialization` when the loader activates.

Required: WebAssembly compilation and instantiation (and `'wasm-unsafe-eval'` where a CSP is present), closed shadow roots, `ResizeObserver`, `matchMedia`, `AbortController`, `requestAnimationFrame`, `performance.now`, the CSSOM operations used for styling, and **no legacy `MutationEvent`**. The runtime rejects engines or configurations that expose legacy mutation events.

What has been observed:

| Engine | Result |
| --- | --- |
| Playwright Chromium 145.0.7632.6, Firefox 146.0.1 and WebKit 26.0 (headless, Linux) | Packed acceptance covers the capability floor for these builds |
| Shipping browser versions | Coverage is limited to the observations below. No minimum version or version range is established |
| Native iPhone Safari | Three scoped Orbit BFCache scenarios passed functionally. Phase 6B also recorded preliminary Block and Particle callbacks |
| Native macOS and iPadOS Safari, app-internal and other iOS browsers | **NOT VERIFIED** for support |
| Physical presentation, real-network delivery | **NOT VERIFIED** |

Treat Playwright WebKit and native Safari as separate test environments. The vendor mutation-event removal milestones apply to that single capability. See the [browser contract](../decisions/ADR-0009-package-wasm-delivery.md#browser-support).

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
| `style-src` / `style-src-attr` | No `'unsafe-inline'` is needed. Styling is written through the CSSOM. All six presets rendered under the controlled strict-policy tests |
| Trusted Types (`require-trusted-types-for 'script'`) | Unaffected |

```http
Content-Security-Policy: default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'
```

Serve the application JavaScript and stylesheet externally under this example policy. The v0.1.0 Strict CSP claim covers verified controlled hosting. The Owner approved excluding ChatGPT Sites-specific Strict CSP compatibility after observing blocked inline script injected by the platform. The [qualification report](../phase-6c-qualification.md#strict-csp) records both outcomes.

## Reduced motion

The loader follows `prefers-reduced-motion` automatically. With reduced motion, or when the preference cannot be determined, it shows a stable static pose (object and camera at traversal zero) and does no recurring work. The loader re-reads the preference while it runs (the private playground exercises this), there is no option to override it in v0.1.0, and the package emits no event when it changes. Application-level status text and `aria-busy` remain your responsibility either way.

## Accessibility

The loader is decorative. Its `aria-hidden`, inert, unfocusable and pointer-transparent mount hosts a closed shadow root for the visual. The loader never announces anything. Provide a text status such as `role="status"`, set `aria-busy` where appropriate and manage focus yourself. Software tests exercised the accessible tree, input and forced-color emulation. VoiceOver, other native assistive technology and native forced colors remain unverified.

## Sizing

The loader renders only inside the container you provide and never changes its layout. It fits a centered square uniformly into the container's content box, so give the container an explicit size (for example `width: 48px; height: 48px`). A zero-size container leaves the loader `suspended` until it has a size. Resizing the container re-fits the visual. Small sizes reduce legibility (documented limits at 24 px for mark separation and Crystal facets); see the [preset guide](presets.md#choosing-a-size).

## Documents, frames and the back/forward cache

- The container must belong to the document of the realm that imported the package. Containers from another document are rejected with `invalid-container`.
- **Iframes** are adopted conditionally. Enrollment inside same-origin and cross-origin iframes, rejection of foreign containers and frame removal during initialization passed in the three headless engines. Import the package inside the frame that owns the container.
- **Back/forward cache** is adopted conditionally. Actual restoration, frozen time exclusion, pending initialization and explicit pause were observed in the Phase 5B engine records. The WPE driver could not change the reduced-motion preference. Three Phase 6B iPhone Safari cycles passed functionally (off→on, on→off and off→off). In the changed cycles the fixture first observed the previous preference at `pageshow`, then the new preference before its first logged submission. Transient presentation and frame-exact continuity on iPhone remain unverified. Ordinary non-persisted unload revokes the realm and destroys its handles. Two historical Firefox trials out of 18 timed out waiting for persisted `pageshow`. The cause remains unresolved. [BFCache evidence](../phase-6b-evidence.md#ios-safari-bfcache)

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

Firefox Particle measurements have provisional browser attribution. Physical FPS and supported instance counts are unestablished. Comprehensive performance qualification and high-load optimization remain deferred until before stable release.
