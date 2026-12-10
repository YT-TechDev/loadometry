# Roadmap

Target: v0.1.0. This is the working planning index, not authorization to bypass accepted gates.

## Current position

Phase 5B starts from main `c68301b5ef429c5b4f397cefb3283bf62af9bae6`, tree `0006bb8faacf7a3e1d359119c96e25be5337c027`, which integrated [PR #17](https://github.com/YT-TechDev/loadometry/pull/17). Its main CI succeeded. [Main CI](https://github.com/YT-TechDev/loadometry/actions/runs/48487172533)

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
- Phase 5B implements the unpublished `loadometry` package: public ESM entry and declarations, Profile B enrollment, BF-1, S-1, the release Wasm crate, a reproducible private package build, packed-tarball acceptance in Node and three headless engines, React, Vite and Next.js 16.5.1 consumers and a CI package job. The WebKit reduced-motion re-read after BFCache restoration is BLOCKED (no preference control in the only WebKit driver that restores from the BFCache) and needs an Owner decision; the independent trust and lifecycle review (item 14) is pending. Nothing is published. [Phase 5B evidence](../research/evidence/phase-5b/README.md)
- Independent Phase 5B-Q returned REVISE (item 14 performed, criteria not met). Phase 5B-R1 corrected required option admission, required media capabilities, enrollment-wide revocation on document identity loss, the BFCache restore size re-read and Orbit attached-frame verification, each reproduced before and verified after the correction; Independent Phase 5B-Q-R1 returned REVISE (F01 and F04 resolved; F02, F03 and F05 unresolved). Phase 5B-R2 made import independent of optional host capabilities, made a wake cancellation that detects identity loss revoke the enrollment, and replaced the Orbit tolerance with exact browser-canonical verification, each reproduced before and verified after the correction; item 14 awaits a renewed independent differential review. [R1 corrections](../research/evidence/phase-5b-r1/README.md); [R2 corrections](../research/evidence/phase-5b-r2/README.md)

## Proposed implementation order

| Increment | Outcome and completion condition |
| --- | --- |
| C2a · Documentation | Clear product, API, architecture and roadmap entry points; historical evidence separated under research |
| C2b · API and foundation design | Owner-approved configuration types, defaults, units, lifecycle semantics, renderer boundary, integration approach and necessary scoped contract amendments |
| D1 · First vertical slice | Config validation, runtime handle, Block adapter and one spatial preset working in a container; targeted regression and lifecycle tests |
| D2 · Motion composition | Independent playback and camera tracks, continuous rate changes, validated live editing and an interactive browser example |
| D3 · Preset catalog | Remaining presets, meaningful customization, small-size previews and graceful unsupported-configuration behavior |
| D4 · Renderer and runtime refinement | Select and improve the production path based on actual integrated workload and product needs |
| 5 · Developer experience | 5A: public API, integration profile and delivery design (Adopted). 5B: unpublished package, packed-tarball acceptance and package-content checks per the [plan](phase-5b-plan.md) (implemented; Phase 5B-Q REVISE corrected in R1; renewed independent review pending). Then examples, Playground and user-facing reference docs |
| 6 · Release qualification | Resolve applicable remaining obligations, validate delivered artifacts and supported environments, obtain Owner approval for publication |

This proposed sequencing emphasizes usable implementations over speculative optimization. Each increment must obey applicable accepted contracts and approved amendments. Renderer-specific correctness and lifecycle checks occur when that renderer is introduced, not solely at release. Do not imply that an unadopted API or renderer is a completed feature.

## Qualification backlog

The [Phase 4C-A coverage](../research/architecture/evidence/phase-4c-a/coverage.md) records 15 Q cases PASS for the historical Block candidate. [Phase 4C-B findings](../research/architecture/evidence/phase-4c-b/findings.md) add software observations but leave the following obligations:

| Items | Outstanding evidence |
| --- | --- |
| Q02, Q03 | Full integrated pose/ink and near-contact visibility cases |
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
| Phase 5B software evidence | Renewed independent differential review of the Phase 5B-R2 candidate (item 14; [R1](../research/evidence/phase-5b-r1/README.md), [R2](../research/evidence/phase-5b-r2/README.md)); WebKit reduced-motion re-read after BFCache restoration BLOCKED (Owner decision); intermittent Firefox restore timeout in the reduced-motion cycle (2 of 18 runs, cause not determined); webpack, Vue, Svelte and other Next.js versions NOT VERIFIED; all results are headless software observations on one VM ([evidence](../research/evidence/phase-5b/README.md)) |

Historical G5b and G5c implementation evidence applies to the existing mathematical contract; new mathematical operations require their own applicable validation. Keep earlier findings, qualified scopes and evidence intact. For an expanded architecture, explicitly map retained, amended and inapplicable requirements with Owner approval. No remaining gate is closed here.

Do not repeat an entire independent audit for each implementation increment. Use targeted tests for routine changes and independent review for consequential changes. Production and release remain NOT QUALIFIED.

## Working rule

Maintain this index when a substantive phase or Owner decision changes. Link to detailed specifications and evidence instead of copying their contents. Keep proposed and adopted decisions distinct.
