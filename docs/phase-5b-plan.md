# Phase 5B implementation and acceptance plan

Status: **Authorized** by the Owner with [PR #17](https://github.com/YT-TechDev/loadometry/pull/17) (merge commit `c68301b5ef429c5b4f397cefb3283bf62af9bae6`), which adopted [ADR-0008](decisions/ADR-0008-public-api-integration-profile.md) and [ADR-0009](decisions/ADR-0009-package-wasm-delivery.md). Revised in Phase 5A-R1 and Phase 5A-R2 (acceptance item 4). It implements the [public API specification](specifications/public-api-5a.md) as an unpublished package. Publishing, release tags and registry name reservation stay out of scope. Phase 5B acceptance is implementation acceptance; physical-device, shipping-browser and release qualification belong to Phase 6. Results: [Phase 5B evidence](../research/evidence/phase-5b/README.md). **Outcome:** integrated as [PR #18](https://github.com/YT-TechDev/loadometry/pull/18) (main `757657f740b8a4902df565b1a36b019da01fb954`, [main CI](https://github.com/YT-TechDev/loadometry/actions/runs/48576755068) SUCCESS). The independent Phase 5B-Q-R2-C review returned READY WITH NOTES and item 14 PASS WITH NOTES (see the [roadmap](roadmap.md#current-position)). Item 7 stays BLOCKED for the WebKit reduced-motion re-read after BFCache restoration; the Owner transferred its verification to Phase 6. The table below is the original plan and is not a current status record.

## Prerequisites

- Owner decisions: Profile B; P-1 enrollment states; P-2 iframes; P-4 and BF-1 BFCache; P-6 and P-7 error model and material; `normalizeConfig` and `getDiagnostics`; P-8 explicit `undefined`; embedded delivery; no module sharing; S-1; capability-based browser support; release Wasm crate; Next.js fixture.
- Explicit authorization for: the release Wasm crate; any Cargo `[workspace]` or member change; any `Cargo.lock` or `package-lock.json` change; new development dependencies for fixtures (Next.js, React, Vite) if they enter the repository rather than a scratch install; new CI jobs.
- An independent trust and lifecycle review of the actual implementation before integration.

## Source layout and boundaries

| Path | Content | Rule |
| --- | --- | --- |
| `packages/web/src/public/` | Public entry and public types | The only module that defines the public surface. Private modules never import it |
| `packages/web/src/` (existing) | Private runtime | Change only for adopted amendments: P-1 enrollment states and capability-before-listener order, P-4/BF-1 page lifecycle, P-8 validator and option admission, S-1 styling. Existing tests keep passing |
| `packages/loadometry/` | Publishable package metadata, `README.md`, `LICENSE`, build script; generated `dist/` not committed | `private: true` |
| Release Wasm crate (location per authorization) | Path-independent `orbit-d1` binding built as a Cargo workspace member | The only Wasm embedded in the package |
| `packages/web/experiments/wasm/` and frozen artifacts | Existing experiment crate and evidence | Unchanged |
| `research/experiments/delivery-5a/` | Phase 5A prototype and fixtures | Research; product code never imports it. Its consumer fixtures are reused as templates |

## Build

1. Build the release Wasm with the locked toolchain (`--locked`).
2. Bundle `src/public/index.ts` with the repository-pinned esbuild into one minified ESM file with the Wasm embedded as base64; no source maps in the package.
3. Generate `dist/index.d.ts` and compare it with the specification's declaration block (API report check).
4. Write `package.json` from the ADR-0009 template.
5. `npm pack` into a temporary directory; record SHA-256 of the Wasm, entry, declarations and tarball.

## Mandatory acceptance

Each item lists the engines in which it must pass. **BLOCKED** means the condition could not be produced or observed in that environment; a BLOCKED item does not pass its gate and requires an Owner decision on the supported behavior or scope. No item may be marked as passing on synthetic or indirect evidence when actual evidence is required.

| # | Area | Acceptance | Engines | If unobservable |
| --- | --- | --- | --- | --- |
| 1 | Public API and error precedence | Exactly three exports; every step of the creation order and its code; precedence A > B > E > C; `destroyed` after destroy and after revocation; frozen handle; messages not asserted | Node, Chromium, Firefox, WebKit | — |
| 2 | Enrollment state transitions | Every row of the ADR-0008 state table: invalid config never enrolls; server leaves Unattempted; injected capability failure is terminal, not retried, and leaves no listener (verified by spying on the captured `addEventListener` path in a test build); container failure keeps enrollment and a later valid call succeeds; construction failure releases ownership; revocation destroys handles and later calls throw `unsupported-environment` | Chromium, Firefox, WebKit | — |
| 3 | P-8 admission | The [matrix](#p-8-admission-matrix) below, for configuration and options, through `createLoader`, `configure` and `normalizeConfig`; snapshots contain no `undefined`; declaration check under both `exactOptionalPropertyTypes` settings | Node, Chromium | — |
| 4 | React configuration and visibility | The twelve [Phase 5A-R2 cases](../research/evidence/phase-5a-r2/README.md#react-regression) with the reference-based pattern (the eight Phase 5A-R1 cases, a same-JSON invalid update, a cyclic update rejected as `invalid-config` without a render error, recovery after rejection, and remount after initial creation failure), in a production build and StrictMode development; every invalid update reaches validation and keeps the previous valid configuration; the R1 serialized-key pattern as a negative control | Chromium, Firefox, WebKit | — |
| 5 | Profile B trust assumptions | Substituting captured globals after enrollment leaves loaders working; the package mutates no global or prototype; import performs no DOM, network, timer or Wasm work; behavior with substitutions before enrollment is documented as unsupported, not tested for resistance | Node, Chromium, Firefox, WebKit | — |
| 6 | Iframe lifecycle (if P-2 adopted) | Enrollment inside a same-origin and a cross-origin iframe; containers from the parent or another frame rejected; frame navigation and frame removal during pending initialization and while submitted publish nothing afterwards; no error escapes; the parent is unaffected | Chromium, Firefox, WebKit | BLOCKED → Owner decision; fallback is the top-level restriction |
| 7 | BFCache restoration (if P-4 adopted) | Actual restoration: `pageshow.persisted === true` and a surviving page-scoped marker. Checks: no revocation; BF-1 pose continuity (frozen interval adds no logical time); pending initialization completes after restore; explicit pause preserved; reduced motion re-read; non-persisted `pagehide` revokes. Synthetic events may supplement only | Chromium, Firefox, WebKit | BLOCKED → Owner decision; fallback is R3 revocation with documented reload |
| 8 | Strict-CSP rendering (S-1) | All ADR-0009 S-1 renderer tests for the six presets | Chromium, Firefox, WebKit | — |
| 9 | Next.js production consumer | See [Next.js fixture](#nextjs-fixture) | Chromium | — |
| 10 | Packed tarball installation | Install the actual local tarball outside the repository; `tsc` with bundler, node16 and node10; Node import; native ESM with an import map; esbuild bundle; Vite build and dev; React StrictMode | Chromium for bundlers; three engines for native ESM | — |
| 11 | Artifact allowlist | Tarball file list equals `package.json`, `README.md`, `LICENSE`, `dist/index.js`, `dist/index.d.ts`. Fail on research, tests, fixtures, `src/`, `.ts` other than `.d.ts`, `.rs`, `Cargo.*`, source maps, `node_modules`, `.env*`, `.npmrc`, `*.pem`, `*.key`, credentials or tokens. `package.json` has no `dependencies`, no install scripts and `private: true` | CI | — |
| 12 | Artifact identity | The ADR-0009 checks for the Wasm, entry, declarations and tarball, from two clean builds at different checkout paths | CI | — |
| 13 | Existing qualified runtime regressions | Current Rust, Web, conformance, realm, runtime and frozen-hash checks unchanged and passing; the private R3 fixture path still passes | CI | — |
| 14 | Independent review | Trust and lifecycle review of the actual implementation returns no unresolved blocking finding | — | Integration blocked |

### P-8 admission matrix

"Current" is the Phase 5A prototype's behavior ([baseline](../research/evidence/phase-5a-r1/raw/p8-baseline.json)). "Required" assumes P-8 is adopted; if it is rejected, every `undefined` row is rejected with `invalid-config`.

| Input | Current | Required |
| --- | --- | --- |
| `{ preset: "orbit", object: { count: undefined } }` | `invalid-config` | Accepted; default count |
| `version`, `playback`, `object`, `camera`, `playback.speed`, `camera.motion`, `angleDeg` set to `undefined` | `invalid-config` | Accepted; defaults |
| Options `delayMs: undefined` | Accepted (0) | Accepted (0) |
| Unknown key with `undefined` (`extra: undefined`) | `invalid-config` | `invalid-config` |
| Foreign geometry with `undefined` (`orbit` with `amplitude: undefined`) | `invalid-config` | `invalid-config` |
| Block `camera: undefined` (or `{}`) | `unsupported-config` | `unsupported-config` |
| `material: undefined` (or `{}`) | `unsupported-config` | `unsupported-config` |
| `preset: undefined` or missing | `invalid-config` | `invalid-config` |
| Orbit motion `axis: undefined` | `invalid-config` | `invalid-config` |
| `fixed` motion with `durationMs: undefined` (or a value) | `invalid-config` | `invalid-config` |
| Accessor property (even returning valid data or `undefined`) | `invalid-config` | `invalid-config` |
| Inherited settings, symbol keys, cycles, non-JSON values | `invalid-config` | `invalid-config` |
| Unknown option key, option accessor | Ignored or invoked | `invalid-config` |
| `config: undefined` | `invalid-config` | `invalid-config` |
| `container: undefined` | Environment-dependent | `unsupported-environment` on the server; `invalid-container` in a browser |
| `container` missing, inherited or an accessor | Not in the baseline | `invalid-config` before enrollment (Phase 5B-R1) |
| Hostile `Proxy` | Traps run | No guarantee; not a test target |

### Next.js fixture

- Install the locally packed tarball into a scratch App Router project outside the repository, with one recorded, pinned Next.js version (and its React version).
- `next build` and `next start` (production).
- Server import boundary: a server component imports only `normalizeConfig` or types, and server rendering performs no loader creation; the server log shows no `unsupported-environment` and no browser-global access.
- Client component (the specification's React pattern) creates the loader after mount; hydration completes without loader-induced errors or hydration warnings.
- The loader presents (status `submitted`, mount present) in Chromium; a configuration update applies without remount; navigation away and unmount destroy the handle with no residual mount.
- SSR acquires no browser resources: no Wasm, timer or DOM work on the server.
- Only this Next.js version is claimed. Webpack, Vue, Svelte and other combinations stay NOT VERIFIED unless separately tested.

## CI

Add jobs for the package build, allowlist, identity and packed-tarball acceptance, subject to authorization. Pin any external GitHub Action to a full commit SHA. No job publishes, tags or uploads to a registry.

## Exit criteria

All mandatory items pass, with no BLOCKED item left without an Owner decision; the API report matches the specification; the independent review has no unresolved blocking finding; the documentation states the trust profile, CSP and capability floor without advertising untested browsers. Production and release remain NOT QUALIFIED until Phase 6.

## Phase 6 (outside Phase 5B)

Physical devices, native and mobile Safari, shipping-browser versions and the `MutationEvent` capability in them, real network delivery, supported instance counts and every unresolved item in the [qualification backlog](roadmap.md#qualification-backlog), including D2Q-N01, D3Q-N01 and dark-background contrast.

## Risks

- S-1 touches the qualified commit path; it needs H-13 review and visual regression evidence.
- Iframe and BFCache behavior may differ between engines or be unobservable in automation, forcing the conservative options.
- Shipping Safari may still expose `MutationEvent`, which would exclude Safari and iOS under the current capability floor.
- Workspace and lockfile changes need explicit authorization.
- Embedding adds about 12 KB raw (5.5 KB compressed) in total against a split delivery.
