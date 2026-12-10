# Phase 5B package implementation evidence

Phase 5B implements the first installable, unpublished `loadometry` package under the Owner's adoption of [ADR-0008](../../../docs/decisions/ADR-0008-public-api-integration-profile.md) (Profile B, P-1 to P-9; iframe and BFCache conditional), [ADR-0009](../../../docs/decisions/ADR-0009-package-wasm-delivery.md) (embedded Wasm, no module sharing, S-1) and the [public API specification](../../../docs/specifications/public-api-5a.md) ([PR #17](https://github.com/YT-TechDev/loadometry/pull/17)), against the [Phase 5B plan](../../../docs/phase-5b-plan.md). Base: main `c68301b5ef429c5b4f397cefb3283bf62af9bae6`. Every result below was observed on headless engines on one Linux VM. No browser version, native Safari, physical device or network delivery is claimed. Conditional adoption is not qualification; production and release remain NOT QUALIFIED. Nothing was published, tagged, released or deployed, and the registry name was not reserved.

## Package

| Path | Content |
| --- | --- |
| `packages/web/src/public/` | ESM entry (`createLoader`, `normalizeConfig`, `LoaderError`), the adopted declarations (byte-identical to the specification block), embedded Wasm import and the test-only probe seam |
| `crates/loadometry-wasm/` | Release Wasm crate, a workspace member built from the existing evaluator bindings with the `wasm-release` profile; the experiment crate and its frozen hashes are unchanged |
| `packages/loadometry/` | `package.json` (`private: true`, ESM only, no dependencies or scripts), README, LICENSE, `build.mjs`, `check.mjs` (allowlist), `identity.mjs` (two-path identity) and `test/` (packed-tarball acceptance and consumers) |

Tarball `loadometry-0.1.0-dev.0.tgz` contains exactly `package/{LICENSE,README.md,dist/index.d.ts,dist/index.js,package.json}` ([manifest](raw/manifest.json)).

| Artifact | SHA-256 | Raw | gzip | Brotli |
| --- | --- | --- | --- | --- |
| Release Wasm | `74fca170c0291bc7cc01231ec30563be173a159f2a58fbe0bc2503f0f4b4c4b6` | 36,549 | 16,341 | 14,264 |
| `dist/index.js` (embedded Wasm) | `b2762d7983c42ea2ca60107029074e4c29545ad5eb58c6b0dabc582d81508bec` | 100,120 | 41,591 | 36,360 |
| `dist/index.d.ts` | `99d853a6ed0cd55a772f91bc8abd5fce64c792d152bc782e1791b074682321ea` | 6,051 | 1,760 | 1,546 |
| Tarball | `49159c250b7031500d9ab7726f4544f800f65293fdaeb1cdd1d7b1acede6a7e1` | 45,189 (unpacked 109,998) | — | — |

The release Wasm hash equals the Phase 5A prototype record. The test build (`target/package/test/index.js`, `674e4344…`, 100,675 bytes) adds the probe used by items 2, 6 and 7 and is never packed; the production build is checked to contain no probe, no source map and the Wasm literal exactly once.

Toolchain: Rust 1.88.0, Node 24.22.3, npm 11.19.1, esbuild 0.27.2, TypeScript 5.9.3, Playwright 1.58.2 with Chromium 145.0.7632.6, Firefox 146.0.1 and WebKit 26.0 (Playwright builds). Consumer tools installed only into scratch projects: Vite 8.4.2, React and React DOM 19.3.1, Next.js 16.5.1 (Turbopack), `@types/react` 19.3.3, `@types/react-dom` 19.3.0, `@types/node` 24.19.4.

## Reproducibility

Two clones at different depths (`…/repro/a/loadometry` and `…/repro/bb/nested/deeper/lm`) of commit `917a4c515a9f57a9e3839a0d0e4a51ec5b72c774`, each with a clean `target/` and `npm ci --ignore-scripts`, produced **bit-for-bit identical** Wasm, entry, declarations and tarball; the base64 literal in each entry decodes to the manifest's Wasm hash; file lists, manifests and toolchains match ([identity](raw/identity.json)). The working-tree build matches the same hashes. This is byte identity on one toolchain and VM, not a claim for other hosts; CI repeats it on two checkout paths.

## Acceptance

Runners load only the packed tarball (extracted) or install it; none substitutes repository sources. Raw: [Node](raw/node.json), [browser items 1–3, 5, 6, 8](raw/acceptance.json) (88 passed, 0 failed), [BFCache](raw/bfcache.json), [consumers](raw/consumers-packed.json), [React](raw/consumers-react.json), [Next.js](raw/consumers-next.json).

| # | Area | Result |
| --- | --- | --- |
| 1 | API and precedence | **PASS** Node and three engines. Exactly three exports; frozen `LoaderError` code; creation order and codes; A > B > E > C in a document, A > B in Node and a module worker; enrollment failure B > C; construction failure is `initialization` and releases ownership; `destroyed` after `destroy()` and after revocation (items 6 and 7) |
| 2 | Enrollment transitions | **PASS** three engines. Invalid configuration never enrolls; a container failure enrolls once and keeps it; injected capability failures (missing `ResizeObserver`; legacy `MutationEvent` present) are terminal, not retried, and register no listener (spied on the captured `addEventListener` path in the test build); the server stays Unattempted (Node). Revocation destroys handles and later calls throw `unsupported-environment` (items 6 and 7) |
| 3 | P-8 admission | **PASS** Node and Chromium: the plan's matrix through `createLoader`, `configure` and `normalizeConfig`, including options and accessor read counts; snapshots contain no `undefined`. Declaration cases pass against the installed `dist/index.d.ts` with `exactOptionalPropertyTypes` on and off |
| 4 | React (twelve cases) | **PASS** 6 of 6 runs: Vite production build and StrictMode development in Chromium, Firefox and WebKit, reference-based pattern; every invalid update reached validation and kept the previous configuration. The R1 serialized-key pattern reproduced its defect in all three engines (negative control) |
| 5 | Profile B trust | **PASS** Node and three engines. Import performs no DOM, network, timer or Wasm work and changes no global or prototype (attributed by the package URL on the stack, with a positive control); substituting captured globals after enrollment leaves loaders working. Substitution before enrollment is unsupported and was not tested for resistance |
| 6 | Iframe lifecycle | **PASS** 11 of 11 in each engine. Enrollment and presentation in same-origin and cross-origin iframes; containers from the parent or another frame rejected; actual frame navigation and actual frame removal during pending initialization and while submitted: a non-persisted `pagehide` revoked, the handle was `destroyed` at `pagehide`, no evaluation followed, later calls threw `unsupported-environment` (also for an invalid container, E > C), no error escaped and the parent was unaffected |
| 7 | BFCache restoration | **Chromium PASS 9/9, Firefox PASS 9/9 (see note), WebKit 8/9 with one BLOCKED check.** Actual restoration observed (`pageshow.persisted === true` with a surviving page marker) in all three engines. No revocation; BF-1 continuity: frozen ≈2.0 s added no logical time (logical gap 22, 3 and 10 ms equal to the running time, excess ≤ 1 µs); pending initialization completed after restore; an explicit pause was preserved; a reload's non-persisted `pagehide` revoked. Reduced motion changed while frozen was re-read at `pageshow` in Chromium and Firefox; **WebKit: BLOCKED** (below) |
| 8 | Strict CSP (S-1) | **PASS** 8 of 8 in each engine, six presets, policy `script-src 'self' 'wasm-unsafe-eval'; style-src 'self'` (no `'unsafe-inline'`). Static pose pixel-identical to the unrestricted policy and to pre-S-1 output; effective mount, root and disc styles; injected CSSOM `setProperty` failures (skip and throw) leave no partial visual and never report a submission; resize, structural replacement, reduced motion, synchronous hide and destroy; without `'wasm-unsafe-eval'` activation fails with `initialization`. Negative control (pre-S-1 bundle, strict policy): Orbit `submitted` with zero ink in all engines |
| 9 | Next.js production | **PASS** 16 of 16 (Chromium). `next build` (with type checking) and `next start`; a server component imports only `normalizeConfig` and types; the specification's client module renders from a server component; hydration with no console error, warning or page error; `submitted` with the mount present; configuration change without remount; hide and show; unmount and remount; a rejected update keeps the configuration; client navigation away destroys every handle with no residual mount; server and build logs show no `unsupported-environment` or browser-global error. Server probe: 0 package-attributed Wasm and timer calls in build and server processes, with a positive control (validation calls attributed to the package chunks) |
| 10 | Packed installation | **PASS** 13 of 13: `tsc` bundler, node16, node10 and both P-8 declaration modes; Node import through the exports map (deep import `ERR_PACKAGE_PATH_NOT_EXPORTED`); native ESM with an import map in three engines; esbuild bundle; Vite build; Vite dev with default and excluded dependency optimization (Chromium). React StrictMode: item 4 |
| 11 | Artifact allowlist | **PASS** in every build: exact file list, regular files, deny patterns, metadata (`private: true`, no dependencies, no scripts, no `publishConfig`), ESM-only entry without source map or probe |
| 12 | Artifact identity | **PASS** locally (Reproducibility); CI repeats it |
| 13 | Existing regressions | **PASS** locally (below); CI on the candidate is authoritative |
| 14 | Independent review | **PENDING**. Not performed or claimed; the trust and lifecycle review of the actual implementation is required before integration |

Note on item 7 (Firefox): in 2 of 18 Firefox runs on the same build the reduced-motion cycle timed out after 10 s waiting for a persisted `pageshow` ([failing run](raw/bfcache-firefox-timeout.json), [all runs](raw/bfcache-repeats.json)). No assertion about the loader failed; the restore itself was not observed. The runner now records the page state on such a timeout; it captured no failure in the following 14 runs, so the cause (for example engine eviction after the preference change) is not determined.

### WebKit reduced-motion re-read: BLOCKED

WebKit restores from the BFCache only under WPEWebDriver with Playwright's WPE MiniBrowser 2.51.4 (Playwright's own WebKit disables it). That driver offers no preference emulation and no runtime control of `prefers-reduced-motion` was found, so this check could not be produced. The code path (re-reading the preference at a persisted `pageshow`) is shared and passed in Chromium and Firefox. Owner decision required; options:

1. Accept the sub-check as NOT VERIFIED in WebKit for v0.1.0 and verify it on native Safari in Phase 6 (recommended).
2. Conservative fallback from the plan: R3 revocation at every `pagehide` with a documented reload, dropping BF-1 for all engines.
3. Hold item 7 open until a WebKit automation path with preference control is found.

### Drivers and engine variance

- Chromium: Playwright, full Chromium build (`channel: "chromium"`) without `--disable-back-forward-cache`. Firefox: Marionette on Playwright's Firefox build without its automation preferences (they disable the BFCache), reduced motion set through `ui.prefersReducedMotion`. WebKit: WPEWebDriver. CI runs the Chromium driver only.
- `Cache-Control: no-store` pages entered the BFCache in Chromium and WebKit, not in Firefox; in every case revocation followed `pagehide.persisted` (informative).
- Node's `require()` of ES modules loads the entry in Node 24; there is no CommonJS build (informative).
- The Next.js build process compiled Node's own HTTP parser Wasm for an outbound request (undici); no Wasm was attributed to the package. Next.js removed the effect bodies from the server bundles, which therefore contain the configuration validation but not the Wasm literal.

## Regressions (item 13)

On `917a4c5` with Node 24.22.3: Web typecheck, lint (3 pre-existing infos) and unit tests (89 of 89); `cargo fmt --check`; the three experiment Wasm builds with unchanged hashes (`867f4ada…`, `008da4bf…`, `74eec1b7…`); frozen SHA256SUMS for Phases 3A-R1, 3B and 4A; `test:browser` (frozen mathematical comparison), `test:browser:realm` (private R3 path) and `test:browser:runtime` in three engines: all exit 0. Rust Clippy and tests (four configurations) passed after the workspace change and Rust sources have not changed since; CI reruns them.

## Open qualification items

Unchanged and still open: D2Q-N01, D3Q-N01, dark-background contrast, Q02–Q05, Q13, Q18, Q22, LM-2A-F01, LM-2B-F01, LM-2C-F01, shipping-browser and native or mobile Safari support (including the `MutationEvent` capability floor in shipping engines), physical devices, supported instance counts and real network delivery. Webpack, Vue, Svelte and other Next.js versions are NOT VERIFIED.
