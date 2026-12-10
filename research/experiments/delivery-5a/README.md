# Phase 5A delivery prototype

Disposable research harness for the Proposed [ADR-0008](../../../docs/decisions/ADR-0008-public-api-integration-profile.md) and [ADR-0009](../../../docs/decisions/ADR-0009-package-wasm-delivery.md). It is not production code, not a published package and not a frozen API. Results: [Phase 5A evidence](../../evidence/phase-5a/README.md) and [Phase 5A-R1 evidence](../../evidence/phase-5a-r1/README.md).

The prototype wraps the unmodified private runtime (`packages/web/src`) in a Profile B entry: ordinary ESM import, enrollment at the first `createLoader()` call, one exported `LoaderError` and three exports. Every build writes only to `target/delivery-5a/`.

| File | Role |
| --- | --- |
| `entry.ts` | Prototype public entry. Build constants select embedded or external Wasm, shared or per-activation compilation, and the test-only probe |
| `package/index.d.ts` | Phase 5A prototype public declaration. The [public API specification](../../../docs/specifications/public-api-5a.md) derives from it; Phase 5A-R1 adds `| undefined` to recognized optional properties (P-8) |
| `type-conformance.ts`, `tsconfig.json`, `wasm-source.d.ts` | Compile-time checks that the public types match the private configuration types (`tsc -p research/experiments/delivery-5a`) |
| `build.mjs` | Builds the `orbit-d1` Wasm, the two packed prototype packages, the probe harness bundles and `footprint.json` |
| `server.mjs` | Loopback server with `no-store`, cross-origin isolation and the CSP policies |
| `PREREGISTRATION.md` | Module-sharing criteria, committed before any timing run |
| `measure.mjs`, `pages/app.*`, `summarize.mjs` | Functional checks, the timing campaign and the generated tables |
| `csp.mjs`, `pages/csp.*` | CSP policy probe and the styling-mechanism probe |
| `decode.mjs` | Descriptive base64 decode comparison |
| `consumers/` | Packed-tarball consumer fixtures: vanilla, React StrictMode, type resolution modes and a Node import check, driven by `run-consumers.mjs` |
| `consumers/react-r1/`, `consumers/run-react-r1.mjs` | Phase 5A-R1 corrected React pattern, legacy negative control and the eight-case regression |
| `consumers/react-r2/`, `consumers/run-react-r2.mjs` | Phase 5A-R2 reference-based React pattern, R1 serialized-key negative control and the twelve-case regression (supersedes the R1 pattern) |
| `r1-types/` | Phase 5A-R1 declaration check of the specification under both `exactOptionalPropertyTypes` settings |
| `p8-baseline.mjs` | Phase 5A-R1 record of the current validator outcome for the P-8 boundary cases |

The test-only probe (`globalThis.__loadometryProbe`) exists only in harness builds; the packed packages are built without it. Reproduction commands are in the [evidence README](../../evidence/phase-5a/README.md#reproduce).
