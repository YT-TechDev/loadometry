# Roadmap

Target: v0.1.0. This is the working planning index, not authorization to bypass accepted gates.

## Current position

D2 starts from main `8fbf943ae4624eb08d143fd4dfedea5b10f0a1ef`, tree `16a86a3aec30c85a64865bafe43b35eab32e8116`. Its core and web jobs succeeded. [Main CI](https://github.com/YT-TechDev/loadometry/actions/runs/48290555651)

- Accepted architecture and private Block mathematical/Host/SVG foundation are integrated.
- Phase 4C-A/B functional and software performance evidence is integrated.
- Phase 4D-A/B Creative Lab experiments reportedly demonstrate six presets and independent camera/object control; not production-qualified.
- Phase 4D-C production planning remains proposed. Its original design documents have not been integrated.
- Phase 4D-C1 [shared-renderer experiment](../research/experiments/shared-renderer/README.md), originally [PR #10](https://github.com/YT-TechDev/loadometry/pull/10), is preserved as research, not a production decision or a prerequisite to API-first development.
- [PR #12](https://github.com/YT-TechDev/loadometry/pull/12) approved the scoped D1 working direction. [ADR-0006](decisions/ADR-0006-declarative-api-foundation.md) retains its Proposed status.
- D1 integrated private Block and Orbit loaders after the independent D1-Q-R2 review returned READY with G0–G6 PASS and all three findings resolved. [PR #13](https://github.com/YT-TechDev/loadometry/pull/13)
- The private D2 candidate adds independent tracks, Orbit camera composition, live configuration replacement, reset and a motion playground. D2 is submitted for Owner review. Public API, Wasm delivery and production renderer selection remain open. [D2 contract and capabilities](specifications/motion-d2.md)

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

Historical G5b and G5c implementation evidence applies to the existing mathematical contract; new mathematical operations require their own applicable validation. Keep earlier findings, qualified scopes and evidence intact. For an expanded architecture, explicitly map retained, amended and inapplicable requirements with Owner approval. No remaining gate is closed here.

Do not repeat an entire independent audit for each implementation increment. Use targeted tests for routine changes and independent review for consequential changes. Production and release remain NOT QUALIFIED.

## Working rule

Maintain this index when a substantive phase or Owner decision changes. Link to detailed specifications and evidence instead of copying their contents. Keep proposed and adopted decisions distinct.
