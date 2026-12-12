# ADR-0011 — v0.2.0 camera transition, appearance and capability contracts

Status: **Accepted** (Owner decision, 2026-12-13 JST; Phase 8E-6). Effective as a repository contract upon integration of PR #35. Design adoption only; not implementation, qualification or release authorization.

## Context and candidate

[ADR-0010](ADR-0010-v020-motion-and-customization.md) accepted the direction, not individual contracts. Reuse the bounded campaign integrated in PR #34 and choose explicit, activation-local finite spatial camera transitions with shortest-path interpolation, C0 retarget/hold and existing world-axis composition; add one opaque base color, retain exact omitted-path appearance, and generate offline capability metadata. Preserve application ownership and the six-preset SVG/CSS runtime. Do not add opacity/gestures/damping/effects, geometry or renderer scope.

## Accepted amendments (v0.2.0 scope)

| Existing authority | To extend | Unchanged boundary |
| --- | --- | --- |
| D2 camera, clock & replacement | Optional base-pose interpolation independent of playback, configure value comparison for transition preservation, segment clearing on lifecycle events, reduced/unknown snap and scheduling | D2 cursor/phase semantics, world-axis orientation, fit, orthographic projection, fixed Block camera |
| D3 preset capability/default surfaces and Block owned palette | Admit one color key; derive existing opaque role slots, no-op legacy renderer for omitted key | Preset geometry, role indexing, topology, depth, default palettes and pose |
| Public API 5A, ADR-0008/P-8 | Additive createCameraLoader returns a command subtype; original factory and handle remain. Config v1 optional appearance; explicit command priority and synchronous fault/retirement rules | Existing API behaviors/codes, realm admission and revocation, ownership, failure and cleanup, no changed legacy value exports |
| ADR-0009/S-1 and package | Private ABI/binding updates; only existing captured CSSOM/attributes for feature paint; static validated package docs | Embedded Wasm, zero runtime deps, no runtime discovery, safe import/CSP/trust and no module sharing change |

Alternatives, provisional budgets, accepted Owner decisions and implementation qualification gates are in the [8E design package](../specifications/v020-design/README.md). The strongest residual uncertainties are numerical cut treatment under actual binding, not restarting under equal-value declarative updates, idle-frame behavior and visual/performance evidence. Wave data does not authorize a production refinement. This ADR itself authorizes no integration, implementation, production change or release.

See the [R1 crosswalk](../specifications/v020-design/r1-resolution.md) for the six historical design remediations.

## Owner adoption and evidence

The Owner accepts O1–O5 as recorded in the design package, including the conditional visual and performance gates. Independently qualified commit: `01c05be1602c1dbf16c022aad4c75cd3deeba94a`, tree `dbe15c55198e45ee02fb6b9167c61b1712ab6ebd`, based on `d4f254e5d40c31e52bc2045014f2dba4d105af4e`. [Candidate CI](https://github.com/YT-TechDev/loadometry/actions/runs/48999727615) passed core, web and package. Independent 8E-5-Q-R1: READY FOR OWNER DECISION; F01–F06 RESOLVED; G0–G9 PASS. The earlier REVISE verdict remains historical.

Owner-held independent evidence (SHA-256; archive CRC, all 14 inventory entries and report byte equality verified):
- `LOADOMETRY-8E-5-Q-R1-JA.md`: `88c4af1cdd3be748d80801c7ed300b386a01241c767784b2e04fee634c2f75ba`
- `LOADOMETRY-8E-5-Q-R1.zip`: `05e530642b0fa6d83d162a846741e02698354d1d6492a363ff5ee08db1400aa5`

R1-01 is a documented representation boundary: external re-admission can change a half-turn branch; use holdCamera for exact internal pose retention. R1-02 is addressed by preregistered experiment order and immutable pair indexing. Neither is implementation qualification. This adoption update does not change the audited arithmetic, API semantics or statistical estimand. Existing authorities remain binding except for the scoped amendments above. Phase 8F requires separate Owner authorization after integration; production qualification and release remain separate gates.
