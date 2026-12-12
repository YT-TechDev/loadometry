# Roadmap

This is the working planning index. Phase execution and release decisions require Owner authorization.

## Current position

Loadometry v0.1.1 was published on 2026-12-11 from main `6e27f20bd563bdd87cdd758cb80f786dded05b18`, tree `34358f6e8f62e9f4506c501815ad603ec42e1965`, after [PR #30](https://github.com/YT-TechDev/loadometry/pull/30) integrated. [Main CI 48834837684](https://github.com/YT-TechDev/loadometry/actions/runs/48834837684) passed. The Owner-approved OIDC staging, interactive npm approval and automated GitHub finalization are recorded in the [v0.1.1 publication record](publication-checklist.md#v011-publication-record).

Loadometry v0.1.0 was published on 2026-12-11 within the Owner-approved compatibility scope. The npm package and GitHub Release carry the approved archive from commit `a2f35b93a9638d4e038b94ec883dd4dbe48c8a6c`. The GitHub finalization recovery followed [PR #26](https://github.com/YT-TechDev/loadometry/pull/26), which integrated as main `f01a842fb797fe64ed4d0e1ccd073947fc42098c`, tree `9fdbe96d9eeb5bb6bef07c739d7e14d0f0d0a0e0`. [Main CI 48781940331](https://github.com/YT-TechDev/loadometry/actions/runs/48781940331) succeeded. [npm package](https://www.npmjs.com/package/loadometry) · [GitHub Release](https://github.com/YT-TechDev/loadometry/releases/tag/v0.1.0) · [Publication record](publication-checklist.md#v010-publication-record)

Phase 7B pins the [Playground](playground.md) to published `loadometry@0.1.0` and checks it against the packed declarations. Historical qualification evidence retains its private Phase 5E artifact identity. Controlled Strict CSP coverage excludes ChatGPT Sites-specific Strict CSP. Native macOS and iPadOS Safari, native assistive technology and forced colors, physical FPS and supported instance counts remain unverified. The historical Firefox BFCache restoration timeout remains unresolved. See the [compatibility guide](guides/environment.md) and [qualification backlog](#qualification-backlog).

## v0.1.1 phase closeout

| Phase | Status and scope |
| --- | --- |
| 7A · Post-release Documentation | Complete. Aligned installation, compatibility and publication records with v0.1.0 and preserved runtime digests and qualification pins. |
| 7B · Typed Playground | Complete. Verifies the exact published v0.1.0 archive, type-checks all four Playground site modules against its declarations, and exercises offline builds and browser smoke in CI. |
| 7C · Measurement Foundation | Complete via [PR #29](https://github.com/YT-TechDev/loadometry/pull/29). Adds [repeatable workloads and local evidence analysis](playground.md#evidence-contract-and-analysis) with version 1 evidence and exact Phase 5E and published artifact attribution as applicable. Three-engine software smoke covers the measurement path. |
| 7D · v0.1.1 Release | Complete. Release preparation (7D-A) integrated via PR #30. Owner-approved validation, stage-only OIDC with provenance, interactive npm 2FA approval and automated finalization completed. [Release notes](release-notes-v0.1.1.md) · [Publication record](publication-checklist.md#v011-publication-record) |

The Phase 7C baseline is main `7eb0fbf5f6260a7008049edbfd72be5b213ff841`, tree `fdd8296e9a561118c17820ed7434a0806f74a893`. [Main CI 48830233831](https://github.com/YT-TechDev/loadometry/actions/runs/48830233831) succeeded. Subsequent patch releases follow the [Trusted Publishing procedure](publication-checklist.md#trusted-publishing-for-subsequent-patches) with separate Owner authorizations.

## v0.2.0 — Motion & Customization

The Owner approved the v0.2.0 product direction and responsibility boundaries on 2026-12-12 JST. See [ADR-0010](decisions/ADR-0010-v020-motion-and-customization.md) for the authoritative scope. The milestone emphasizes common capabilities and expressive control rather than expanding the preset catalog. The planning baseline is main `01624057c3693f7d2afcf2a1f3916acba53807bc`, tree `6b3de62b14a0631028ed7f15cb3efd203f6f7a9b`, after [PR #31](https://github.com/YT-TechDev/loadometry/pull/31).

The three pillars are **Motion Control**, **Appearance Control**, and **Developer Experience** (human- and AI-friendly). The existing six presets, SVG/CSS renderer, and zero-runtime-dependency direction remain. New geometries, alternate production renderers, and Native/Mobile implementations are deferred.

### Phase 8 working plan

| Phase | Scope and intended outcome |
| --- | --- |
| 8A · Capability Baseline | Record the approved direction; map current public capabilities, gaps, candidate improvements, dependencies and validation cost. Recover relevant Creative Lab assets where available. |
| 8B · Motion Control | Prototype camera transitions, interpolation and interaction candidates on the existing mathematical foundation. Compare usability and continuity before selecting features. |
| 8C · Appearance Control | Prototype palette, opacity and shading options within renderer capabilities; assess visual quality and existing-preset refinements. |
| 8D · Developer Experience | Explore a consistent declarative configuration, typed and machine-readable capabilities, and concise executable integration examples. |
| 8E · Contract & Architecture | Design qualification complete (8E-5-Q-R1); Owner adopted [ADR-0011](decisions/ADR-0011-v020-contract-architecture.md) on 2026-12-13 JST. Effective upon integration of PR #35. Visual parameters and performance allowances retain their conditional gates. |
| 8F · Implementation | Implement approved features in small production increments with targeted tests. |
| 8G · Qualification | Evaluate changed contracts, integration, accessibility, visual quality and performance regressions against the existing measurement foundation. |
| 8H · Release | Prepare and publish v0.2.0 only with separate Owner authorization under the existing release procedure. |

This is the agreed planning direction, not blanket authorization to execute later phases. Phase boundaries and feature selection remain adjustable based on evidence and Owner decisions. No Phase 8 implementation or qualification is completed by this planning record. The next work item is the 8A capability matrix; historical release and qualification records below remain unchanged.

## Historical qualification and decisions

**Phase 6C** starts from fixed main `fbb1501fd810eebe1daf6790c0ef5279cfdc9238`, tree `9a110a1f7aaa6e1acef80ad7c6a4adc47f896f8e`. The Owner approved the requirement-level scope when [PR #23](https://github.com/YT-TechDev/loadometry/pull/23) integrated. [Fixed main CI](https://github.com/YT-TechDev/loadometry/actions/runs/48723657275) succeeded. The [qualification report](phase-6c-qualification.md) records controlled-host Strict CSP, two-path reproduction of the private Phase 5E artifact, the mandatory gate dispositions and open decisions. At that stage, production and release were **NOT QUALIFIED** pending the separate release decision and final archive verification.

**Phase 6B-4** records three successful iPhone Safari BFCache scenarios, 108 ordinary Owner ratings and preliminary measurements. The Firefox restoration timeout remains unresolved. Comprehensive performance qualification and high-load optimization are deferred until before stable release. [Phase 6B-4 evidence](phase-6b-evidence.md) · [Approved gate scope](phase-6c-release-gates.md)

**Phase 6A** starts from main `43c9f518d02ce4f343bc6155cc9824203face6d4`, tree `8da2eae4e996cc2bd82b4b87a0634b7b4c1459af`, with [PR #21](https://github.com/YT-TechDev/loadometry/pull/21) integrated and [main CI](https://github.com/YT-TechDev/loadometry/actions/runs/48604385640) successful. The [Playground](playground.md) used the fixed Phase 5E tarball to prepare [Phase 6B physical qualification](phase-6b-qualification.md). Production and release were NOT QUALIFIED at that stage.

Phase 5E (pre-release contract corrections) starts from main `3e9e6ba53d56df88eeff59d40e2dc23964e312e0`, tree `0aebda92a9affec478e0ed9825daded0d85d4cde`, which integrated [PR #20](https://github.com/YT-TechDev/loadometry/pull/20) (Phase 5D). [Main CI](https://github.com/YT-TechDev/loadometry/actions/runs/48596761880) succeeded.

Phase 5D (AI-friendly distribution) starts from main `401cd594537ba77a59308cf5f47dd740cb20796d`, tree `c52d096f1754940966c9f27348534c10f2560215`, which integrated [PR #19](https://github.com/YT-TechDev/loadometry/pull/19) (Phase 5C). [Main CI](https://github.com/YT-TechDev/loadometry/actions/runs/48587607482) succeeded.

Phase 5C (developer experience and documentation) starts from main `757657f740b8a4902df565b1a36b019da01fb954`, tree `512ed6a65d7bee043bc26d302188bae0f5b24c40`, which integrated [PR #18](https://github.com/YT-TechDev/loadometry/pull/18) (Phase 5B). Its main CI succeeded. [Main CI](https://github.com/YT-TechDev/loadometry/actions/runs/48576755068) Phase 5B had started from main `c68301b5ef429c5b4f397cefb3283bf62af9bae6`, tree `0006bb8faacf7a3e1d359119c96e25be5337c027`, which integrated [PR #17](https://github.com/YT-TechDev/loadometry/pull/17); its main CI also succeeded. [Main CI](https://github.com/YT-TechDev/loadometry/actions/runs/48487172533)

- Accepted architecture and private Block mathematical/Host/SVG foundation are integrated.
- Phase 4C-A/B functional and software performance evidence is integrated.
- Phase 4D-A/B Creative Lab experiments reportedly demonstrate six presets and independent camera/object control; not production-qualified.
- Phase 4D-C production planning remains proposed. Its original design documents have not been integrated.
- Phase 4D-C1 [shared-renderer experiment](../research/experiments/shared-renderer/README.md), originally [PR #10](https://github.com/YT-TechDev/loadometry/pull/10), is preserved as research, not a production decision or a prerequisite to API-first development.
- [PR #12](https://github.com/YT-TechDev/loadometry/pull/12) approved the scoped D1 working direction. [ADR-0006](decisions/ADR-0006-declarative-api-foundation.md) retains its Proposed status.
- D1 integrated private Block and Orbit loaders after the independent D1-Q-R2 review returned READY with G0–G6 PASS and all three findings resolved. [PR #13](https://github.com/YT-TechDev/loadometry/pull/13)
- D2 integrated independent tracks, Orbit camera composition, live configuration replacement, reset and a private playground. Independent D2-Q reported READY WITH NOTES, with G0–G6 PASS. [PR #14](https://github.com/YT-TechDev/loadometry/pull/14) · [D2 contract](specifications/motion-d2.md)
- D3 integrated Helix, Crystal, Wave and Particle and extended the playground to the six-preset catalog. Independent D3-Q reported READY WITH NOTES, with G0–G6 PASS. [PR #15](https://github.com/YT-TechDev/loadometry/pull/15) · [D3 contract and capabilities](specifications/preset-catalog-d3.md)
- D4 measured the integrated runtime and screened Canvas 2D, attribute-write elision and compiled-module sharing. It changed no runtime code. The Owner approved Option A of [ADR-0007](decisions/ADR-0007-renderer-runtime-direction.md) and integrated [PR #16](https://github.com/YT-TechDev/loadometry/pull/16): SVG/CSS for all six presets in v0.1.0 (Accepted). Independent D4-Q returned REVISE for evidence integrity and documentation; D4-R1 corrected the workload labels, CPU accounting, initialization, trial and module-sharing criterion reporting without new measurements. [D4 evidence](../research/evidence/phase-4d-d4/README.md)
- Phase 5A recorded the Accepted ADR-0007 status and proposed the public entry and delivery: [ADR-0008](decisions/ADR-0008-public-api-integration-profile.md) (trusted-application-realm profile, public surface, amendments P-1–P-9), [ADR-0009](decisions/ADR-0009-package-wasm-delivery.md) (embedded Wasm, no module sharing in v0.1.0, CSP, browser floor, reproducible artifact) and the [public API specification](specifications/public-api-5a.md), then Proposed. Module sharing failed its preregistered Chromium criterion. It changed no runtime code. [Phase 5A evidence](../research/evidence/phase-5a/README.md) · [Phase 5B plan](phase-5b-plan.md)
- Independent Phase 5A-Q returned REVISE (G0 PASS; G3 and G5 READY WITH NOTES; G1, G2, G4, G6 and G7 REVISE). Phase 5A-R1 corrected the React integration pattern (with a three-engine regression), explicit-`undefined` admission, enrollment states, the Profile B trust boundary, iframe and BFCache lifecycles, S-1 requirements, browser-support claims and the Phase 5B acceptance gates. [Corrections](../research/evidence/phase-5a-r1/README.md). Phase 5A-R2 replaced the serialized React change key with reference-based change detection and passed a twelve-case three-engine regression. [R2 correction](../research/evidence/phase-5a-r2/README.md)
- The Owner adopted ADR-0008 (Profile B and P-1–P-9; iframe support, BFCache and BF-1 conditionally), ADR-0009 with the mandatory S-1 amendment, the public API specification and the Phase 5B plan, and integrated PR #17. Conditional adoption is not qualification.
- Phase 5B implemented the private development package: public ESM entry and declarations, Profile B enrollment, BF-1, S-1, the release Wasm crate, a reproducible private package build, packed-tarball acceptance in Node and three headless engines, React, Vite and Next.js 16.5.1 consumers and a CI package job. The WebKit reduced-motion re-read after BFCache restoration is BLOCKED (no preference control in the only WebKit driver that restores from the BFCache); see the Phase 5B-Q-R2-C record below. No package had been published at that stage. [Phase 5B evidence](../research/evidence/phase-5b/README.md)
- Independent Phase 5B-Q returned REVISE (item 14 performed, criteria not met). Phase 5B-R1 corrected required option admission, required media capabilities, enrollment-wide revocation on document identity loss, the BFCache restore size re-read and Orbit attached-frame verification, each reproduced before and verified after the correction; Independent Phase 5B-Q-R1 returned REVISE (F01 and F04 resolved; F02, F03 and F05 unresolved). Phase 5B-R2 made import independent of optional host capabilities, made a wake cancellation that detects identity loss revoke the enrollment, and replaced the Orbit tolerance with exact browser-canonical verification, each reproduced before and verified after the correction; item 14 then went to a renewed independent differential review. [R1 corrections](../research/evidence/phase-5b-r1/README.md); [R2 corrections](../research/evidence/phase-5b-r2/README.md)
- **Phase 5B integrated.** [PR #18](https://github.com/YT-TechDev/loadometry/pull/18) is integrated as main `757657f740b8a4902df565b1a36b019da01fb954`; its [main CI](https://github.com/YT-TechDev/loadometry/actions/runs/48576755068) is SUCCESS. The independent Phase 5B-Q-R2-C review returned **READY WITH NOTES**: acceptance item 14 is **PASS WITH NOTES**, findings F01–F05 are resolved, independent reproduction of the four package artifacts (Wasm, entry, declarations, tarball) gave four SHA-256 matches, Node passed 7 of 7, the R2 regression harness 33 of 33 and the independent production-tarball tests 78 of 78. These independent results are recorded from the Owner's Phase 5C instruction. The independent reports and raw evidence are **not archived in this repository**, and the earlier Phase 5B-Q-R1 report was likewise never supplied to the implementation sessions ([R2 record](../research/evidence/phase-5b-r2/README.md)); they are not claimed as archived evidence here. The Owner approved transferring the WebKit BFCache reduced-motion re-read verification to Phase 6. The WPE driver check remained **BLOCKED** at that stage. The historical Firefox restoration timeout (2 of 18 runs) stays undetermined. Production and release were NOT QUALIFIED at that stage.
- **Phase 5C** adds the user-facing developer documentation: a rewritten [README](../README.md), the [public API reference](reference/public-api.md), the [preset guide](guides/presets.md), [Vanilla TypeScript](guides/vanilla-typescript.md), [React](guides/react.md) and [Next.js](guides/nextjs.md) integration guides and an [environment, CSP and limitations guide](guides/environment.md). It changes no runtime code, public API, Wasm, ESM entry or declaration, and publishes nothing.

- **Phase 5D** adds the [consumer agent entry point](../packages/loadometry/LOADOMETRY-AGENTS.md), offline reference and integration guides, and a Draft 2020-12 configuration schema to the private npm artifact. The runtime and public API are outside the phase scope. Website AI discovery files are deferred. The [qualification backlog](#qualification-backlog) remains open, including the blocked WebKit BFCache reduced-motion re-read deferred to Phase 6 and the undetermined Firefox restoration timeout. Production and release were NOT QUALIFIED at that stage.

- **Phase 5E** makes the [public LoaderError constructor](specifications/public-api-5a.md#errors) explicit and documents the implemented [Orbit spacing rule](guides/presets.md#shared-and-preset-specific-capabilities). The constructor correction changes the ESM and declarations, so Phase 5B runtime artifact identity does not apply to this build. The Phase 5D package allowlist and all Phase 6 qualification obligations still apply. Production and release were NOT QUALIFIED at that stage.

## Original implementation order

| Increment | Outcome and completion condition |
| --- | --- |
| C2a · Documentation | Clear product, API, architecture and roadmap entry points; historical evidence separated under research |
| C2b · API and foundation design | Owner-approved configuration types, defaults, units, lifecycle semantics, renderer boundary, integration approach and necessary scoped contract amendments |
| D1 · First vertical slice | Config validation, runtime handle, Block adapter and one spatial preset working in a container; targeted regression and lifecycle tests |
| D2 · Motion composition | Independent playback and camera tracks, continuous rate changes, validated live editing and an interactive browser example |
| D3 · Preset catalog | Remaining presets, meaningful customization, small-size previews and graceful unsupported-configuration behavior |
| D4 · Renderer and runtime refinement | Select and improve the production path based on actual integrated workload and product needs |
| 5 · Developer experience | 5A: public API, integration profile and delivery design (Adopted). 5B: unpublished package, packed-tarball acceptance and package-content checks per the [plan](phase-5b-plan.md) (integrated as [PR #18](https://github.com/YT-TechDev/loadometry/pull/18); Phase 5B-Q-R2-C READY WITH NOTES, item 14 PASS WITH NOTES). 5C: developer documentation and integration guides. 5D: offline package documentation and JSON configuration schema. 5E: explicit public error constructor and Orbit documentation correction. Phase 6A uses the fixed Phase 5E artifact |
| 6 · Release qualification | 6A: build and smoke-test the public-candidate Playground (integrated as PR #22). 6B: retain the [physical qualification proposal](phase-6b-qualification.md) and reconcile supplied observations. 6C: apply the [proposed v0.1.0 release gates](phase-6c-release-gates.md) after Owner scope review, including strict CSP and final artifact identity. Obtain separate Owner approval for publication |

This sequencing emphasized usable implementations over speculative optimization. Each increment must obey applicable accepted contracts and approved amendments. Renderer-specific correctness and lifecycle checks occur when that renderer is introduced, not solely at release. Do not imply that an unadopted API or renderer is a completed feature.

## Qualification backlog

The table retains the historical obligations. See the [Phase 6B-4 evidence record](phase-6b-evidence.md) for new observations and the [Phase 6C qualification report](phase-6c-qualification.md) for their current dispositions. The [Phase 4C-A coverage](../research/architecture/evidence/phase-4c-a/coverage.md) records 15 Q cases PASS for the historical Block candidate. The [Phase 4C-B findings](../research/architecture/evidence/phase-4c-b/findings.md) add software observations.

| Items | Outstanding evidence |
| --- | --- |
| Q02, Q03 | Additional physical near-contact visibility and supplemental pixel-mask coverage |
| Q04 | Native zoom, display migration and same-environment DPR transitions |
| Q05 | Actual-size visual acceptance and blinded comparison |
| Q13 | Remaining native slot/root removal and synchronous destruction combinations |
| Q18 | Actual assistive technology and forced-color behavior |
| Q22 | Physical-device presentation and input, matched cold/warm delivery and runtime observations |
| LM-2A-F01 | Wasm delivery decision and physical cold-start evidence |
| LM-2B-F01, LM-2C-F01 | Remaining contact and small-size visual acceptance |
| D2Q-N01 | Non-blocking D2-Q observation for actual-size visual acceptance: a one-ULP difference between legacy timed and composed Block evaluation near contact can change the exact SVG topology classification; no epsilon contact decision |
| D3Q-N01 | Non-blocking D3-Q observation: limited 24 px mark separation and Crystal facet readability; amplitude-zero Wave viewed along its axis can project its nine marks almost onto one another (permitted by the view-space mark contract; no domain restriction) |
| D4 software evidence | Physical-device cadence, CPU and initialization; supported instance counts; dark-background contrast of the darkest preset tones; Wasm artifact binary reproducibility; any Canvas 2D contingency or factory-scoped Wasm module needs its own approval, prospective criteria and evidence ([ADR-0007](decisions/ADR-0007-renderer-runtime-direction.md)) |
| Phase 5A software evidence | Shipping Safari and the `MutationEvent` capability floor; real network and physical-device initialization. Module sharing was not recommended for v0.1.0 by its preregistered criteria ([evidence](../research/evidence/phase-5a/README.md)). Phase 5B addressed S-1, actual iframe and BFCache behavior, the Next.js consumer and two-path Wasm reproducibility in software |
| Phase 5B software evidence | Item 14 is PASS WITH NOTES (Phase 5B-Q-R2-C READY WITH NOTES; the independent reports and raw evidence are not archived in the repository; [R1](../research/evidence/phase-5b-r1/README.md), [R2](../research/evidence/phase-5b-r2/README.md)); WebKit reduced-motion re-read after BFCache restoration historically BLOCKED in its driver and transferred to Phase 6 (three iOS Safari functional scenarios since observed, remaining WebKit scope open); intermittent Firefox restore timeout in the reduced-motion cycle (2 of 18 runs, cause not determined); webpack, Vue, Svelte and other Next.js versions NOT VERIFIED; Phase 5B browser results are headless software observations on one VM ([evidence](../research/evidence/phase-5b/README.md)) |

Historical G5b and G5c implementation evidence applies to the existing mathematical contract; new mathematical operations require their own applicable validation. Keep earlier findings, qualified scopes and evidence intact. For an expanded architecture, explicitly map retained, amended and inapplicable requirements with Owner approval. No remaining gate is closed here.

Do not repeat an entire independent audit for each implementation increment. Use targeted tests for routine changes and independent review for consequential changes.

## Working rule

Maintain this index when a substantive phase or Owner decision changes. Link to detailed specifications and evidence instead of copying their contents. Keep proposed and adopted decisions distinct.
