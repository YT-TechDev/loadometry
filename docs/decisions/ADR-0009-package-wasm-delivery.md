# ADR-0009 — Package and Wasm delivery

Status: **Proposed**. Owner approval required. Scope: v0.1.0 package structure, Wasm delivery, module sharing, CSP and artifact identity, proposed in Phase 5A. No existing decision is superseded. It assumes the Profile B entry proposed in [ADR-0008](ADR-0008-public-api-integration-profile.md). Measurements: [Phase 5A evidence](../../research/evidence/phase-5a/README.md) (headless software browsers, loopback, one VM).

## Decision proposal

1. **One package**, working name `loadometry` (registry availability not checked; nothing reserved). ESM only, no runtime dependencies and no install scripts. It remains `private: true` until an Owner release decision.
2. **Embedded Wasm.** The entry module carries the Wasm bytes as a base64 string, decodes them in the browser and compiles them with `WebAssembly.compile`. The package makes no network request and needs no asset URL, MIME type, CORS header, `connect-src` or base-path configuration.
3. **No module sharing in v0.1.0.** Each activation decodes, compiles and instantiates its own module, as preregistered criteria require ([Module sharing](#module-sharing)).
4. **Explicit CSP requirements.** `'wasm-unsafe-eval'` in `script-src` is required for any Wasm use. The current inline-style dependency must be removed or documented by Owner decision ([CSP](#csp)).
5. **Capability-defined browser floor** checked at enrollment, with `unsupported-environment` instead of partial behavior.
6. **Reproducible release artifact** from a dedicated, path-independent Wasm build, with recorded hashes for the Wasm and the packed tarball.

## Package structure

```text
loadometry/
  package.json
  LICENSE
  README.md
  dist/index.js      # ESM entry with embedded Wasm
  dist/index.d.ts    # public declarations only
```

```json
{
  "name": "loadometry",
  "type": "module",
  "exports": {
    ".": { "types": "./dist/index.d.ts", "default": "./dist/index.js" },
    "./package.json": "./package.json"
  },
  "main": "./dist/index.js",
  "types": "./dist/index.d.ts",
  "files": ["dist"],
  "sideEffects": false,
  "private": true
}
```

The packed tarball contains only these files. It must not contain research, tests, fixtures, TypeScript or Rust sources, source maps of private sources, Wasm build intermediates, environment files, credentials or keys. `main` and `types` serve `moduleResolution` `node10`; all three resolution modes type-checked in Phase 5A. There is no CommonJS build: Node `import` and every bundler tested here consume ESM, and a dual build would risk two package instances (see ADR-0008 P-9).

## Wasm delivery options

| Option | Measured or observed (Phase 5A) | Consumer burden | Assessment |
| --- | --- | --- | --- |
| **B · Embedded base64 (proposed)** | Worked unchanged with native ESM, esbuild, Vite build, Vite dev and React. +5.5 KB after gzip or Brotli against A's two files. Decode 0.7–5.5 ms per activation | None beyond `wasm-unsafe-eval` | Proposed |
| A · Separate file via `new URL("./loadometry.wasm", import.meta.url)` | Worked with native ESM and Vite (asset emitted). **Failed in an esbuild bundle**: no asset emitted, so every loader reported `initialization`. 32-instance cold median +27.8 ms (Chromium) and +40.3 ms (Firefox) against B on loopback | `connect-src`, correct MIME type, CORS and base path; bundler asset support | Rejected as the default |
| C · Consumer-provided URL | Not built; same network costs as A | Configuration and asset hosting for every application | Rejected for v0.1.0; would add API surface |
| D · B by default plus A or C as an option | Not built | Two code paths to test and document | Deferred until a consumer need is demonstrated |

The embedded package is 40.1 KB gzip (35.7 KB Brotli) in total. Version lockstep between JavaScript and Wasm holds by construction. Real network latency, HTTP caching and compression negotiation were not measured.

Decoding uses the native `atob` captured at enrollment. `Uint8Array.fromBase64` was fastest or tied in all three engines, and an uncurried captured `charCodeAt` loop was slower on repeated WebKit calls. A Phase 5B implementation may choose a decoder within the captured-native rule. This does not change the delivery decision.

## Module sharing

Question: keep one compiled `WebAssembly.Module` per package instance while each activation creates its own instance, memory and evaluator? The [preregistered criteria](../../research/experiments/delivery-5a/PREREGISTRATION.md) were committed before any timing run.

| Engine | 32-concurrent cold S/E (C1 ≤ 0.70) | Single cold paired S−E (C2) | Warm (C3) | Functional (C4) |
| --- | --- | --- | --- | --- |
| Chromium | 27.0 / 31.7 = 0.852 **fail** | median −0.2 ms, CI upper 4.6 > L 3.0, **inconclusive** | pass | pass |
| Firefox | 26.0 / 72.0 = 0.361 pass | median 0.1, CI upper 9.1 > 3.0, **inconclusive** | pass | pass |
| WebKit | 93.7 / 168.1 = 0.557 pass | median 1.4, CI upper 6.4 > 4.0, **inconclusive** | pass | pass |

By the preregistered rule, C1 fails in Chromium, so the recommendation is **do not adopt module sharing for v0.1.0**. The D4 reductions (35–81%) were measured against per-activation fetch and streaming compilation. Embedded compilation costs only 0.6–2.3 ms, which leaves less to share in Chromium. The functional checks found no isolation, stale-completion or retry defect in the shared design.

Revisit only with new prospective criteria, for example if supported instance counts grow, if an external delivery option is added, or if physical-device evidence shows initialization cost. If revisited, the following amendment text is the proposed starting point:

- *H-13:* a shared compilation is not an activation-owned acquisition. An activation that is withdrawn, superseded or destroyed while awaiting it cannot publish, and its late continuation only releases what that activation acquired.
- *H-14:* the compiled module is immutable data owned by the package instance. It is not entered in any activation ledger, is never released per activation and a rejected compilation is not retained.
- *H-17:* compilation cost scales with package instances; instance, memory and surface costs still scale with activations.

The Phase 5B stale-initialization test should use the existing `loaderFactory(enrollment, backends)` seam with a gated backend, as the Phase 5A probe did, rather than a timing race.

## CSP

All three engines gave identical outcomes ([CSP evidence](../../research/evidence/phase-5a/README.md#csp)):

| Directive | Embedded (proposed) | External (option A) |
| --- | --- | --- |
| `script-src` without `'wasm-unsafe-eval'` (or `'unsafe-eval'`) | Compile blocked; `initialization` failure | Same |
| `connect-src 'none'` | Unaffected | Fetch blocked; `initialization` failure |
| `require-trusted-types-for 'script'` with `trusted-types 'none'` | Unaffected | Unaffected |
| `style-src` without `'unsafe-inline'` for attributes | **Silent presentation failure**: state is `submitted`, mounts lose `display` and `pointer-events`, and Orbit draws nothing visible | Same |

WebKit blocked compilation under `default-src 'self'` without dispatching a violation event.

The style result conflicts with "no weakened CSP as a hidden prerequisite" and with H-08 (submission means a complete current commit). The mount styles and Orbit's per-frame disc positions are written as `style` attributes. On the same pages, `element.style.setProperty`, `style.cssText` and a constructed stylesheet in `adoptedStyleSheets` applied under every policy; `setAttribute("style")` and a shadow `<style>` element were blocked.

**Owner decision S-1.** Recommended: amend the Block SVG, Orbit (D1) and catalog (D3) surface contracts so that the Host writes styles through captured CSSOM operations or a constructed stylesheet adopted by the closed shadow root, keeping the H-13 write-sequence guarantees. Phase 5B would add a strict-CSP regression test in every engine. Alternative: keep the surfaces and document `style-src-attr 'unsafe-inline'` (or `style-src 'unsafe-inline'`) as a v0.1.0 requirement. Either way, the public documentation states the full CSP needed.

Minimum policy for v0.1.0 if S-1 is adopted: `script-src 'self' 'wasm-unsafe-eval'` (with the application's own sources). Without S-1, add `style-src-attr 'unsafe-inline'`.

## Browser floor

The package defines support by capabilities checked at enrollment, not by user-agent strings. A failed check throws `unsupported-environment`; there is no partial or degraded mode.

- WebAssembly compilation and instantiation, and `'wasm-unsafe-eval'` where a CSP is present.
- Closed shadow roots, `ResizeObserver`, `matchMedia` for reduced motion, `AbortController`, `requestAnimationFrame` and `performance.now`, as the private bootstrap already checks.
- **No legacy `MutationEvent`.** This is the binding constraint. It was absent in the tested Chromium 145, Firefox 146 and WebKit 26 builds. Vendor documentation reports removal in Chrome 127 ([Chrome blog](https://developer.chrome.com/blog/mutation-events-deprecation)) and Firefox 140 ([MDN release notes](https://developer.mozilla.org/en-US/docs/Mozilla/Firefox/Releases/140)). Neither those versions nor any shipping Safari version was tested, and the Safari removal version was not established.
- A top-level document, unless ADR-0008 P-2 is adopted.

Browsers that still expose `MutationEvent` would need a different commit-guard argument; that is out of scope for v0.1.0.

## Artifact identity

The private Wasm build is not path-independent: it embeds absolute source paths, and Cargo hashes path-dependency metadata. Builds at the repository path were identical; a build at another path was not, and remapping paths alone did not fix it. Building the binding and the core as members of one Cargo workspace produced identical bytes at two different paths ([identity evidence](../../research/evidence/phase-5a/README.md#artifact-identity)).

Proposed for Phase 5B: a dedicated release Wasm crate built as a workspace member with the locked toolchain, release profile and lockfile. CI builds it twice at different paths and compares hashes, and records the SHA-256 of the Wasm, the generated entry and the packed tarball. The existing experiment crate, its CI-pinned hashes and frozen artifacts stay unchanged. Adding the crate and any workspace or lockfile change needs Phase 5B authorization.

## Owner decisions

1. Adopt the single ESM-only `loadometry` package structure, keeping `private: true` until a release decision. The name is unverified.
2. Adopt embedded Wasm (option B) as the only v0.1.0 delivery.
3. Confirm the preregistered result: no module sharing in v0.1.0.
4. S-1: amend the surfaces for strict `style-src` (recommended) or document the inline-style requirement.
5. Adopt the capability-defined browser floor, including the legacy mutation-event exclusion.
6. Authorize the dedicated reproducible release Wasm crate in Phase 5B.

## Consequences

Consumers install one package and import it, with one CSP requirement. The package is about 5.5 KB larger compressed than a split delivery, and every activation compiles its own module. Network, cache and physical-device behavior remain unmeasured. Production and release remain NOT QUALIFIED.
