# Phase 5B implementation plan

Status: **Proposed plan**. Not authorized. Phase 5B starts only after the Owner adopts the relevant decisions in [ADR-0008](decisions/ADR-0008-public-api-integration-profile.md) and [ADR-0009](decisions/ADR-0009-package-wasm-delivery.md) and authorizes the work. It implements the [public API specification](specifications/public-api-5a.md) as an unpublished package. Publishing, release tags and registry name reservation stay out of scope.

## Prerequisites

- Owner decisions: Profile B; iframes (P-2); BFCache lifecycle (P-4); error model and material removal (P-6, P-7); `normalizeConfig` and `getDiagnostics` exports; explicit `undefined` (P-8); embedded delivery; no module sharing; strict-CSP surface amendment (S-1); browser floor; release Wasm crate.
- Authorization for the specific repository changes listed below, including any Cargo workspace or lockfile change and any new development dependency used by fixtures.
- An independent trust and lifecycle review before integration, as ADR-0006 and ADR-0008 require.

## Source layout and boundaries

| Path | Content | Rule |
| --- | --- | --- |
| `packages/web/src/public/` | Public entry (`index.ts`) and public types, ported from the Phase 5A prototype | The only module that defines the public surface. Imports private modules; private modules never import it |
| `packages/web/src/` (existing) | Private runtime | Change only for adopted amendments: P-1 final enrollment result, P-4 lifecycle, P-8 validator, S-1 surface styling. Each change keeps its existing tests passing |
| `packages/loadometry/` | Publishable package: `package.json` (`private: true`), `README.md`, `LICENSE`, build script; generated `dist/` is not committed | No sources other than the build script and package metadata |
| Release Wasm crate (location per authorization) | Path-independent `orbit-d1` binding built as a Cargo workspace member | Produces the only Wasm embedded in the package |
| `packages/web/experiments/wasm/` | Existing experiment crate | Unchanged; its CI-pinned hashes and frozen artifacts stay as they are |
| `research/experiments/delivery-5a/` | Phase 5A prototype | Remains research; not imported by product code |

## Build

1. Build the release Wasm with the locked toolchain (`--locked`, release profile).
2. Generate the entry: bundle `src/public/index.ts` with the repository-pinned esbuild as one minified ESM file with the Wasm embedded as base64. No source maps in the package.
3. Generate `dist/index.d.ts` from the public types and compare it with the declaration in the specification (API report check). Any difference fails the build until the specification is updated by an approved change.
4. Write `package.json` from a template with the exact fields of ADR-0009.
5. `npm pack` into a temporary directory and record the SHA-256 of the Wasm, `dist/index.js` and the tarball.

## Validation

### Mandatory

| Area | Checks | Engines |
| --- | --- | --- |
| Existing suites | Current Rust, Web, conformance and frozen-hash checks unchanged and passing | CI |
| Public entry | Exports exactly `createLoader`, `LoaderError`, `normalizeConfig`; check order and every synchronous error code; final enrollment result; explicit `undefined` per P-8; `destroyed` behavior; frozen handle | Node and Chromium |
| Lifecycle through the public entry | Synchronous `hide()` and `destroy()` withdrawal; `destroy()` during initialization using a gated backend through the `loaderFactory(enrollment, backends)` seam; container reuse after `destroy()`; StrictMode-style create, destroy, create; reduced motion; no recurring work when hidden, paused or zero-size | Chromium, Firefox, WebKit |
| Environment | Node import has no fetch, timer or global access; `createLoader` throws `unsupported-environment` on the server; a defined `MutationEvent` before the first call gives `unsupported-environment`; P-2 iframe tests or the documented rejection; P-4 BFCache tests | Node; three engines |
| Profile B trust | Substituting a captured native after enrollment leaves loaders working; the package mutates no global or prototype. Substitution before enrollment is documented as unsupported, not tested for resistance | Three engines |
| CSP | Required policy works; missing `'wasm-unsafe-eval'` gives `initialization`; with S-1, a strict `style-src` gives screenshots identical to no policy for all six presets; without S-1, the documented style requirement is tested | Three engines |
| Packed tarball acceptance | Install the tarball into a temporary project outside the repository. `tsc` with `moduleResolution` bundler, node16 and node10; Node import; native ESM with an import map; esbuild bundle; Vite build and dev; React StrictMode | Chromium for bundlers; three engines for native ESM |
| Package content | The tarball's file list equals the allowlist (`package.json`, `README.md`, `LICENSE`, `dist/index.js`, `dist/index.d.ts`). Fail on any path or content matching research, tests, fixtures, `src/`, `*.ts` other than `.d.ts`, `*.rs`, `Cargo.*`, source maps, `node_modules`, `.env*`, `.npmrc`, `*.pem`, `*.key`, credentials or tokens. `package.json` has no `dependencies`, no install scripts and `private: true`. Size limit recorded in CI | CI |
| Reproducibility | Two clean builds at different checkout paths give identical Wasm, entry and tarball hashes | CI |

### Optional

Next.js App Router, webpack, Rollup, Vue and Svelte fixtures; a physical Safari check; a repeat of the Phase 5A initialization measurement on the release artifact. Each is reported as run or NOT VERIFIED.

## CI

Add jobs for the package build, content check, reproducibility and packed-tarball acceptance. Pin any external GitHub Action to a full commit SHA. No job publishes, tags or uploads to a registry.

## Exit criteria

All mandatory checks pass in CI and locally where engines are needed; the API report matches the specification; the independent review returns no unresolved blocking finding; the documentation states the trust profile, CSP and browser floor. Production and release remain NOT QUALIFIED until Phase 6 release qualification.

## Risks

- The S-1 surface change touches the qualified commit path; it needs H-13 review and visual regression evidence.
- Iframe and BFCache behavior may differ between engines, forcing the conservative options.
- A workspace change may alter `Cargo.lock`; it needs explicit authorization.
- Embedding adds about 12 KB raw (5.5 KB compressed) in total against a split delivery, all in the entry module.
- Consumer tooling outside the tested set (Next.js, webpack, older bundlers) is unverified.
