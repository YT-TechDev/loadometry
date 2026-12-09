# Roadmap

Target: v0.1.0. This is the working planning index, not authorization to bypass accepted gates.

## Current position

D4 starts from main `41107a2f30254ca39e5b9dbb5e1c24e6749b1087`, tree `e8e9bb713c1f404610c6dcb87db4211698c372a9`. Its core and web jobs succeeded. [Main CI](https://github.com/YT-TechDev/loadometry/actions/runs/48331666846)

- Accepted architecture and private Block mathematical/Host/SVG foundation are integrated.
- Phase 4C-A/B functional and software performance evidence is integrated.
- Phase 4D-A/B Creative Lab experiments reportedly demonstrate six presets and independent camera/object control; not production-qualified.
- Phase 4D-C production planning remains proposed. Its original design documents have not been integrated.
- Phase 4D-C1 [shared-renderer experiment](../research/experiments/shared-renderer/README.md), originally [PR #10](https://github.com/YT-TechDev/loadometry/pull/10), is preserved as research, not a production decision or a prerequisite to API-first development.
- [PR #12](https://github.com/YT-TechDev/loadometry/pull/12) approved the scoped D1 working direction. [ADR-0006](decisions/ADR-0006-declarative-api-foundation.md) retains its Proposed status.
- D1 integrated private Block and Orbit loaders after the independent D1-Q-R2 review returned READY with G0–G6 PASS and all three findings resolved. [PR #13](https://github.com/YT-TechDev/loadometry/pull/13)
- D2 integrated independent tracks, Orbit camera composition, live configuration replacement, reset and a private playground. Independent D2-Q reported READY WITH NOTES, with G0–G6 PASS. [PR #14](https://github.com/YT-TechDev/loadometry/pull/14) · [D2 contract](specifications/motion-d2.md)
- D3 integrated Helix, Crystal, Wave and Particle and extended the playground to the six-preset catalog. Independent D3-Q reported READY WITH NOTES, with G0–G6 PASS. [PR #15](https://github.com/YT-TechDev/loadometry/pull/15) · [D3 contract and capabilities](specifications/preset-catalog-d3.md)
- D4 measured the integrated runtime and screened Canvas 2D, attribute-write elision and compiled-module sharing. It changed no runtime code. The Owner approved Option A of [ADR-0007](decisions/ADR-0007-renderer-runtime-direction.md) and integrated [PR #16](https://github.com/YT-TechDev/loadometry/pull/16): SVG/CSS for all six presets in v0.1.0 (Accepted). Independent D4-Q returned REVISE for evidence integrity and documentation; D4-R1 corrected the workload labels, CPU accounting, initialization, trial and module-sharing criterion reporting without new measurements. [D4 evidence](../research/evidence/phase-4d-d4/README.md) · Public API and Wasm delivery remain open.

## Proposed implementation order

| Increment | Outcome and completion condition |
| --- | --- |
| C2a · Documentation | Clear product, API, architecture and roadmap entry points; historical evidence separated under research |
| C2b · API and foundation design | Owner-approved configuration types, defaults, units, lifecycle semantics, renderer boundary, integration approach and necessary scoped contract amendments |
| D1 · First vertical slice | Config validation, runtime handle, Block adapter and one spatial preset working in a container; targeted regression and lifecycle tests |
| D2 · Motion composition | Independent playback and camera tracks, continuous rate changes, validated live editing and an interactive browser example |
| D3 · Preset catalog | Remaining presets, meaningful customization, small-size previews and graceful unsupported-configuration behavior |
| D4 · Renderer and runtime refinement | Select and improve the production path based on actual integrated workload and product needs |
| 5 · Developer experience | Package integration, examples, Playground and user-facing reference docs |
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

Historical G5b and G5c implementation evidence applies to the existing mathematical contract; new mathematical operations require their own applicable validation. Keep earlier findings, qualified scopes and evidence intact. For an expanded architecture, explicitly map retained, amended and inapplicable requirements with Owner approval. No remaining gate is closed here.

Do not repeat an entire independent audit for each implementation increment. Use targeted tests for routine changes and independent review for consequential changes. Production and release remain NOT QUALIFIED.

## Working rule

Maintain this index when a substantive phase or Owner decision changes. Link to detailed specifications and evidence instead of copying their contents. Keep proposed and adopted decisions distinct.
