# Phase 5A-R1 corrections and targeted evidence

Phase 5A-R1 answers the independent Phase 5A-Q review (disposition REVISE: G0 PASS, G1 REVISE, G2 REVISE, G3 READY WITH NOTES, G4 REVISE, G5 READY WITH NOTES, G6 REVISE, G7 REVISE) for the Phase 5A candidate `8a3efdca25b7b5ff4cbd22c7fe51353249f89f07`. The full review report was not supplied to this revision, so the corrections below follow the correction brief's numbered topics; no finding identifiers are invented. All decisions remain Proposed. No runtime, manifest, lockfile, CI or frozen artifact was changed, and the [Phase 5A evidence](../phase-5a/README.md) and its raw data are preserved. Production and release remain NOT QUALIFIED.

## Corrections

| Topic | Phase 5A problem | Correction | Where |
| --- | --- | --- | --- |
| React integration | The example and fixture recreated the handle on a preset change and showed it only when `busy` changed: a preset change while busy left a hidden loader, and same-preset changes were never applied. The 5A fixture passed because it checked child counts and logs, not the presented preset | One handle per mounted container; `configure()` for every change, including presets; separate caller-owned visibility effect; errors reported, previous configuration kept. New regression with a negative control | [Specification example](../../../docs/specifications/public-api-5a.md#react), [regression](#react-regression) |
| P-8 explicit `undefined` | Proposed as blanket omission, which would have admitted `undefined` in excluded or unknown fields | Omission only for an own data property that the selected variant recognizes and makes optional, decided after admissibility. Options follow the same rule. Declarations use `?: T \| undefined`; static/runtime differences listed; admission matrix | [Admission](../../../docs/specifications/public-api-5a.md#admission), [matrix](../../../docs/phase-5b-plan.md#p-8-admission-matrix), [declaration check](#declaration-check) |
| Enrollment and creation (P-1, P-3, P-6) | "The first failure leaves no state behind" contradicted terminal enrollment failure; container failure vs enrollment, revocation and leftover listeners were unspecified | Outcomes A–E, validation order and precedence, a state-transition table, terminal vs retryable failures, no retained ownership, synchronous `initialization` for construction failure, post-revocation behavior | [ADR-0008](../../../docs/decisions/ADR-0008-public-api-integration-profile.md#enrollment-and-creation), [specification](../../../docs/specifications/public-api-5a.md#createloaderoptions) |
| Profile B trust boundary | Claims did not separate import-time intrinsics, first-use capture and dynamic access, and were not reconciled with the prototype | Six categories with explicit claims; "side-effect-free" defined; H-13 unchanged; prototype differences listed (enrollment retry, listener left by a late capture failure, revocation code, option reads) | [ADR-0008 trust boundary](../../../docs/decisions/ADR-0008-public-api-integration-profile.md#profile-b-trust-boundary) |
| Iframe lifecycle (P-2) | Only "allow iframes, validate later" | Own-window enrollment, container rejection, navigation, removal, identity invalidation, pending initialization, no stale publication, observation boundary, conservative fallback; not verified | [ADR-0008 iframe lifecycle](../../../docs/decisions/ADR-0008-public-api-integration-profile.md#iframe-lifecycle) |
| BFCache lifecycle (P-4) | No time, freshness or resource semantics | Event table and BF-1: the frozen interval adds no logical time; actual restoration required for acceptance; BLOCKED → Owner decision | [ADR-0008 BFCache lifecycle](../../../docs/decisions/ADR-0008-public-api-integration-profile.md#bfcache-lifecycle) |
| S-1 strict CSP | Offered `'unsafe-inline'` documentation as an equal alternative; mentioned `'unsafe-eval'` | S-1 is part of the recommended Phase 5B implementation, with mechanism, H-08/H-13 and accessibility requirements and six-preset renderer tests in three engines. `'wasm-unsafe-eval'` stated as sufficient; `'unsafe-eval'` not recommended. Probes are not qualification | [ADR-0009 CSP](../../../docs/decisions/ADR-0009-package-wasm-delivery.md#csp) |
| Browser support | Tested engine builds and vendor documentation were close to a support claim | Evidence classes separated; no shipping version claimed; `MutationEvent` implications, including a possible Safari and iOS exclusion and its decision options; Phase 6 required | [ADR-0009 browser support](../../../docs/decisions/ADR-0009-package-wasm-delivery.md#browser-support) |
| Wasm delivery and sharing | The esbuild result read as general incompatibility | Qualified as a failure of the tested configuration. Sharing result restated with the reviewer's recomputation (G3); thresholds, data and recommendation unchanged; no rerun | [ADR-0009](../../../docs/decisions/ADR-0009-package-wasm-delivery.md#wasm-delivery-options) |
| Next.js | Optional and unverified | Bounded production App Router fixture mandatory in Phase 5B; other frameworks stay unverified | [Plan](../../../docs/phase-5b-plan.md#nextjs-fixture) |
| Artifact identity | Prototype Wasm evidence and future artifacts were mixed | Per-artifact checks (Wasm, entry, declarations, tarball) and the list of changes needing authorization | [ADR-0009 artifact identity](../../../docs/decisions/ADR-0009-package-wasm-delivery.md#artifact-identity) |
| Phase 5B acceptance | Missing lifecycle, trust and consumer gates; no BLOCKED rule | Fourteen mandatory items, BLOCKED → Owner decision, Phase 6 separated, backlog retained | [Plan](../../../docs/phase-5b-plan.md#mandatory-acceptance) |

## React regression

Superseded: the `JSON.stringify` change key of this pattern skipped validation and could throw during rendering; [Phase 5A-R2](../phase-5a-r2/README.md) replaces it. The record below is preserved unchanged.

Runner: [run-react-r1.mjs](../../experiments/delivery-5a/consumers/run-react-r1.mjs); fixture: [react-r1](../../experiments/delivery-5a/consumers/react-r1/main.js); raw: [raw/react-regression.json](raw/react-regression.json). The packed embedded Phase 5A prototype tarball was installed in a scratch project outside the repository with Vite 8.4.2, React 19.3.1 and React DOM 19.3.1, and run as a production build and in StrictMode development, in Playwright Chromium 145.0.7632.6, Firefox 146.0.1 and WebKit 26.0 (headless, one VM).

| Case | Check | Result (6 runs) |
| --- | --- | --- |
| 1 Initial mount, busy | Orbit submitted; StrictMode created, destroyed and recreated on the same container | Pass |
| 2 Preset change while busy | Orbit → Wave without touching `busy`: same handle, Wave mount submitted in 17–31 ms. Right after `configure()` the status was `suspended` with no child: structural replacement withdraws synchronously; no continuous visibility is claimed | Pass |
| 3 Same-preset change while busy | Wave `playback.speed` 2 and `amplitude` 1.2 applied, still submitted, same handle | Pass |
| 4 Change while hidden | `hide` withdrew synchronously; Helix configured while hidden stayed hidden with no child; `show` submitted Helix | Pass |
| 5 Busy transitions | Five hide/show pairs; each hide left no child before returning | Pass |
| 6 Unmount before and during initialization | Unmount while `suspended` (before the first size observation) and, separately, in the first task that observed `pending` (caught on the first attempt in every run): destroyed, no child, no cleanup diagnostic, no error | Pass |
| 7 Remount and container reuse | Remount presented Particle; in StrictMode the second handle reused the container | Pass |
| 8 Invalid configuration | `count: 0` → `invalid-config`, Block `camera` → `unsupported-config`; previous Helix configuration, status and mount kept; a later valid Crystal configuration applied | Pass |

Negative control: the Phase 5A pattern (`?pattern=legacy`, StrictMode development) reproduced the defect in all three engines. After a preset change while busy, a new handle was created and stayed `hidden` with no child, and a same-preset amplitude change was not applied.

Limitations: one React and Vite version; Next.js not tested; the public API cannot show whether a Wasm compilation was in flight at the `pending` observation (the Phase 5A functional checks held compilation pending with a test-only gate); the prototype is not the Phase 5B implementation.

## Declaration check

[r1-types](../../experiments/delivery-5a/r1-types/README.md) extracts the specification's declaration block and type-checks P-8 cases with TypeScript 5.9.3 under `exactOptionalPropertyTypes` true and false. Both passed ([raw/declaration-check.json](raw/declaration-check.json)): recognized optional properties accept `undefined`; required properties, defined excluded values and unknown literal keys are rejected; excluded fields with `undefined` are rejected only with the flag on, as documented.

## P-8 baseline

[p8-baseline.mjs](../../experiments/delivery-5a/p8-baseline.mjs) recorded how the Phase 5A prototype currently treats the boundary cases ([raw/p8-baseline.json](raw/p8-baseline.json)): every explicit `undefined` is rejected, Block camera and material with `unsupported-config`, all other cases with `invalid-config`. This is the "Current" column of the Phase 5B matrix, not an implementation of P-8.

## Reproduce

```bash
LOADOMETRY_5A_SCRATCH=/path/outside/repo node research/experiments/delivery-5a/consumers/run-react-r1.mjs
node research/experiments/delivery-5a/r1-types/check.mjs
node research/experiments/delivery-5a/p8-baseline.mjs target/delivery-5a/pkg-embedded/dist/index.js
```

The first command rebuilds the prototype packages and downloads Vite and React into the scratch directory.
