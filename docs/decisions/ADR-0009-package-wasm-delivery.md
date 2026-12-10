# ADR-0009 — Package and Wasm delivery

Status: **Accepted**. Revised in Phase 5A-R1. Scope: v0.1.0 package structure, Wasm delivery, module sharing, CSP, browser support and artifact identity. No existing decision is superseded. It assumes the Profile B entry of the Accepted [ADR-0008](ADR-0008-public-api-integration-profile.md). Measurements: [Phase 5A evidence](../../research/evidence/phase-5a/README.md) (headless software browsers, loopback, one VM).

## Adoption record

The Owner approved this decision with [PR #17](https://github.com/YT-TechDev/loadometry/pull/17). The verified squash merge commit `c68301b5ef429c5b4f397cefb3283bf62af9bae6` (tree `0006bb8faacf7a3e1d359119c96e25be5337c027`, 2026-12-10 JST) records: "ADR-0009 single ESM package, embedded Wasm, no module sharing; S-1 mandatory. Scoped release Wasm crate/workspace/lockfile/CI changes authorized; Next.js production fixture and independent implementation trust/lifecycle review required." The reviewed tree kept the Proposed status; Phase 5B synchronizes it.

| Item | Status |
| --- | --- |
| One ESM-only `loadometry` package, `private: true`, name not reserved | Adopted |
| Embedded Wasm as the only v0.1.0 delivery | Adopted |
| No compiled-module sharing in v0.1.0 | Adopted |
| S-1 strict-CSP surface amendment | Adopted; mandatory in Phase 5B |
| Capability-based browser support with the `MutationEvent` exclusion | Adopted; shipping-browser support and the Safari scope remain subject to Phase 6 qualification |
| Release Wasm crate and the workspace, lockfile and CI changes it needs | Authorized for Phase 5B |
| Next.js App Router production fixture | Mandatory in Phase 5B |

No publication, registry name reservation, release or shipping-browser claim is adopted. Production and release remain NOT QUALIFIED.

## Decision proposal

1. **One package**, working name `loadometry` (registry availability not checked; nothing reserved). ESM only, no runtime dependencies and no install scripts. It remains `private: true` until an Owner release decision.
2. **Embedded Wasm.** The entry module carries the Wasm bytes as a base64 string, decodes them in the browser and compiles them with `WebAssembly.compile`. The package makes no network request and needs no asset URL, MIME type, CORS header, `connect-src` or base-path configuration.
3. **No module sharing in v0.1.0.** Each activation decodes, compiles and instantiates its own module, as preregistered criteria require ([Module sharing](#module-sharing)).
4. **Explicit CSP requirements.** `'wasm-unsafe-eval'` in `script-src` is required for any Wasm use; `'unsafe-eval'` is not recommended. The S-1 surface amendment is a required part of the recommended Phase 5B implementation, so that strict `style-src` needs no exception ([CSP](#csp)).
5. **Capability-based browser support** checked at enrollment, with `unsupported-environment` instead of partial behavior; no shipping-browser claim before Phase 6 evidence ([browser support](#browser-support)).
6. **Reproducible release artifacts** from a dedicated, path-independent Wasm build, with separate checks for the Wasm, generated JavaScript, declarations and packed tarball ([artifact identity](#artifact-identity)).
7. **Bounded Next.js App Router acceptance** of the packed tarball is mandatory in Phase 5B, in addition to the Phase 5A Vanilla, Vite, esbuild and React fixtures.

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
| **B · Embedded base64 (proposed)** | Worked unchanged in every tested configuration: native ESM, esbuild, Vite build, Vite dev and React. +5.5 KB after gzip or Brotli against A's two files. Decode 0.7–5.5 ms per activation | None beyond `wasm-unsafe-eval` | Proposed |
| A · Separate file via `new URL("./loadometry.wasm", import.meta.url)` | Worked with native ESM and Vite (asset emitted). **Failed in the tested esbuild configuration** (esbuild 0.27.2, `--bundle --format=esm`, no asset loader, plugin or copy step): no asset was emitted, so every loader reported `initialization`. This shows that configuration failed, not that external Wasm is incompatible with esbuild or other bundlers; copying the file or an asset plugin was not tested. 32-instance cold median +27.8 ms (Chromium) and +40.3 ms (Firefox) against B on loopback | `connect-src`, correct MIME type, CORS and base path; bundler asset support | Rejected as the default |
| C · Consumer-provided URL | Not built; same network costs as A | Configuration and asset hosting for every application | Rejected for v0.1.0; would add API surface |
| D · B by default plus A or C as an option | Not built | Two code paths to test and document | Deferred until a consumer need is demonstrated |

The recommendation rests on integration simplicity (no asset handling in any tested consumer), the measured cost (about 5.5 KB compressed) and version consistency. The embedded package is 40.1 KB gzip (35.7 KB Brotli) in total. Version lockstep between JavaScript and Wasm holds by construction. Real network latency, HTTP caching and compression negotiation were not measured.

Decoding uses the native `atob` captured at enrollment. `Uint8Array.fromBase64` was fastest or tied in all three engines, and an uncurried captured `charCodeAt` loop was slower on repeated WebKit calls. A Phase 5B implementation may choose a decoder within the captured-native rule. This does not change the delivery decision.

## Module sharing

Question: keep one compiled `WebAssembly.Module` per package instance while each activation creates its own instance, memory and evaluator? The [preregistered criteria](../../research/experiments/delivery-5a/PREREGISTRATION.md) were committed before any timing run.

| Engine | 32-concurrent cold S/E (C1 ≤ 0.70) | Single cold paired S−E (C2) | Warm (C3) | Functional (C4) |
| --- | --- | --- | --- | --- |
| Chromium | 27.0 / 31.7 = 0.852 **fail** | median −0.2 ms, CI upper 4.6 > L 3.0, **inconclusive** | pass | pass |
| Firefox | 26.0 / 72.0 = 0.361 pass | median 0.1, CI upper 9.1 > 3.0, **inconclusive** | pass | pass |
| WebKit | 93.7 / 168.1 = 0.557 pass | median 1.4, CI upper 6.4 > 4.0, **inconclusive** | pass | pass |

The independent Phase 5A-Q review recomputed all 360 raw initialization records (G3, READY WITH NOTES). Thresholds and data are unchanged; the campaign was not rerun. By the preregistered rule, C1 fails in Chromium (0.852 against a maximum of 0.70), and C2 is inconclusive in all three engines, so the recommendation is **do not adopt module sharing for v0.1.0**. The D4 reductions (35–81%) were measured against per-activation fetch and streaming compilation. Embedded compilation costs only 0.6–2.3 ms, which leaves less to share in Chromium. The functional checks found no isolation, stale-completion or retry defect in the shared design.

Revisit only with new prospective criteria, for example if supported instance counts grow, if an external delivery option is added, or if physical-device evidence shows initialization cost. If revisited, the following amendment text is the proposed starting point:

- *H-13:* a shared compilation is not an activation-owned acquisition. An activation that is withdrawn, superseded or destroyed while awaiting it cannot publish, and its late continuation only releases what that activation acquired.
- *H-14:* the compiled module is immutable data owned by the package instance. It is not entered in any activation ledger, is never released per activation and a rejected compilation is not retained.
- *H-17:* compilation cost scales with package instances; instance, memory and surface costs still scale with activations.

The Phase 5B stale-initialization test should use the existing `loaderFactory(enrollment, backends)` seam with a gated backend, as the Phase 5A probe did, rather than a timing race.

## CSP

All three engines gave identical outcomes ([CSP evidence](../../research/evidence/phase-5a/README.md#csp)):

| Directive | Embedded (proposed) | External (option A) |
| --- | --- | --- |
| `script-src` without `'wasm-unsafe-eval'` | Compile blocked; `initialization` failure | Same |
| `connect-src 'none'` | Unaffected | Fetch blocked; `initialization` failure |
| `require-trusted-types-for 'script'` with `trusted-types 'none'` | Unaffected | Unaffected |
| `style-src` without `'unsafe-inline'` for attributes | **Silent presentation failure**: state is `submitted`, mounts lose `display` and `pointer-events`, and Orbit draws nothing visible | Same |

WebKit blocked compilation under `default-src 'self'` without dispatching a violation event.

**Wasm requirement.** The policy must allow WebAssembly compilation with `'wasm-unsafe-eval'` in `script-src`, or in `default-src` when `script-src` is absent. That is sufficient; Loadometry documentation must not recommend `'unsafe-eval'`, which also permits JavaScript `eval`. Phase 5A did not test `'unsafe-eval'` and makes no claim about it.

**Style defect.** The mount styles and Orbit's per-frame disc positions are written as `style` attributes, which a strict `style-src` blocks, while the runtime still reports `submitted`. This contradicts H-08 (submission means a complete current commit) and the rule that weakened CSP must not be a hidden prerequisite. Allowing `'unsafe-inline'` is not the remedy.

### S-1 · Strict-CSP surface amendment (adopted)

S-1 is a required part of the Phase 5B implementation. It amends the Block SVG (LM-HOST), Orbit (D1) and catalog (D3) surface contracts only in how styles are written. It is not implemented in Phase 5A or 5A-R1.

Requirements:

1. **Mechanism.** Inline declarations are written through `CSSStyleDeclaration.prototype.setProperty` (and `removeProperty` if needed) on the element's `style` object, both obtained from operations captured at enrollment, with the same cascade position as today's `style` attribute. Static declarations inside the closed shadow root may instead use a constructed stylesheet adopted through a captured `adoptedStyleSheets` setter. `setAttribute("style")`, `cssText` and `<style>` elements are not used.
2. **H-13 commit authority.** Per-frame writes (Orbit disc size and transform) are inside the existing bounded synchronous sequence after the final commit check. The captured operations run no script, custom-element reaction or consumer code. Static styles are applied during detached preparation, before the surface is attached.
3. **H-08 complete submission.** Values come from checked finite numbers and fixed strings, so every declaration is valid by construction. Phase 5B tests read back effective styles; a write that cannot be established refuses publication before any visible write, as H-13 requires.
4. **Appearance and fit.** Effective styles equal today's attribute styles under an unrestricted policy: identical renderer output, fit and painter order.
5. **Withdrawal, ownership and staleness.** Synchronous `hide()`/`destroy()` detachment, exact resource ownership, stale-frame rejection and partial-failure handling (detach before any yield, retire the generation) are unchanged. A constructed stylesheet is a surface-owned resource released with the surface.
6. **Accessibility.** The mount stays `aria-hidden`, `inert`, unfocusable and `pointer-events: none`; surrounding application controls remain interactive.

Required Phase 5B renderer tests for all six presets in Chromium, Firefox and WebKit:

- strict `style-src 'self'` (no `'unsafe-inline'`) with `script-src 'self' 'wasm-unsafe-eval'`;
- actual rendered ink and expected geometry, compared with the same configuration and pose under an unrestricted policy;
- effective mount and positioning styles (`display`, size, `contain`, `overflow`, `pointer-events`, Orbit `transform`);
- pointer transparency: clicks reach application controls under and around the loader;
- injected failure during preparation and during publication, with no partial visual left;
- resize and structural replacement (preset and count changes);
- reduced-motion presentation;
- synchronous `hide()` and `destroy()`;
- missing `'wasm-unsafe-eval'` producing the documented `initialization` failure.

The Phase 5A CSSOM and constructed-stylesheet probes showed that those mechanisms apply under strict policies. They are feasibility evidence, not renderer qualification.

## Browser support

Support is defined by capabilities checked at enrollment, not by user-agent strings. A failed check throws `unsupported-environment`; there is no partial or degraded mode.

Required capabilities: WebAssembly compilation and instantiation (and `'wasm-unsafe-eval'` support where a CSP is present); closed shadow roots, `ResizeObserver`, `matchMedia` for reduced motion, `AbortController`, `requestAnimationFrame` and `performance.now`, as the private bootstrap checks; with S-1, the captured CSSOM operations; and **no legacy `MutationEvent`**, the binding constraint.

| Evidence class | What is known |
| --- | --- |
| Vendor documentation | Chrome removed mutation events in Chrome 127 ([Chrome blog](https://developer.chrome.com/blog/mutation-events-deprecation)); Firefox 140 removed them ([MDN release notes](https://developer.mozilla.org/en-US/docs/Mozilla/Firefox/Releases/140)). No Safari removal version was established |
| Tested engine builds | `MutationEvent` absent and all checks passed in Playwright Chromium 145, Firefox 146 and WebKit 26 (headless, Linux). Playwright WebKit is not Safari |
| Shipping browsers | No version is claimed as supported |
| Native Safari and mobile Safari | Not tested. All iOS browsers use WebKit, so iOS support depends on the same capability |

Implications of the `MutationEvent` exclusion: browsers or configurations that still expose it are rejected with `unsupported-environment`. By vendor documentation this includes Chrome before 127, Firefox before 140 (including extended-support releases based on earlier versions) and any configuration that re-enables mutation events. If shipping Safari still exposes `MutationEvent`, every Safari and iOS user would be unsupported. That would be a material scope limitation, needing an Owner decision between: accepting the exclusion for v0.1.0; designing and qualifying a different commit-guard argument for engines with mutation events (a contract change to H-13); or delaying release. Phase 6 physical and native-browser evidence is required before any shipping-browser compatibility claim. Documentation must not advertise browsers that were not shown to satisfy the capability floor.

## Artifact identity

| Artifact | Phase 5A evidence | Mandatory Phase 5B check |
| --- | --- | --- |
| Release Wasm | Prototype only: the binding and core built as members of one Cargo workspace gave identical bytes at two paths. The existing build is path-dependent (absolute paths, Cargo metadata hash) | Build twice from clean target directories at two different checkout paths with the locked toolchain and `--locked`; byte-identical; record SHA-256 |
| Generated JavaScript entry | Not tested for reproducibility | Two clean builds give identical `dist/index.js`; the embedded base64 decodes to the recorded Wasm hash |
| Declarations | Not tested for reproducibility | Two builds give identical `dist/index.d.ts`, equal to the specification's declaration block |
| Packed tarball | Hashes recorded for single builds only | Two `npm pack` runs from the two builds give identical tarball bytes and file lists; record SHA-256 |
| Existing experiment crate and frozen artifacts | Unchanged | Remain unchanged; their CI-pinned hashes keep passing |

Phase 5B requires explicit implementation authorization for: adding the release Wasm crate; any `[workspace]` table or member change in a `Cargo.toml`; any `Cargo.lock` or `package-lock.json` change; and any new CI job. Phase 5A-R1 changes none of them.

## Owner decisions

1. **Decided:** the single ESM-only `loadometry` package structure, `private: true` until a release decision. The name is unverified and not reserved.
2. **Decided:** embedded Wasm (option B) as the only v0.1.0 delivery.
3. **Decided:** no module sharing in v0.1.0.
4. **Decided:** S-1 as a required Phase 5B surface amendment with the renderer tests above.
5. **Decided:** capability-based browser support with the `MutationEvent` exclusion. Open: the Safari scope if Phase 6 finds the capability missing.
6. **Decided:** the release Wasm crate and the workspace, lockfile and CI changes it needs are authorized in Phase 5B.
7. **Decided:** the bounded Next.js App Router production fixture is mandatory in Phase 5B.

## Consequences

Consumers install one package and import it, with one CSP requirement (`'wasm-unsafe-eval'`) once S-1 is implemented. The package is about 5.5 KB larger compressed than a split delivery, and every activation compiles its own module. Network, cache, physical-device and shipping-browser behavior remain unmeasured. Production and release remain NOT QUALIFIED.
