# ADR-0011 — v0.2.0 camera transition, appearance and capability contracts

Status: **Proposed** (Phase 8E-1–4 working candidate). Independent Phase 8E-5 and explicit Owner adoption required. Nothing is superseded by this draft.

## Context and candidate

[ADR-0010](ADR-0010-v020-motion-and-customization.md) accepted the direction, not individual contracts. Reuse the bounded campaign integrated in PR #34 and choose explicit, activation-local finite spatial camera transitions with shortest-path interpolation, C0 retarget/hold and existing world-axis composition; add one opaque base color, retain exact omitted-path appearance, and generate offline capability metadata. Preserve application ownership and the six-preset SVG/CSS runtime. Do not add opacity/gestures/damping/effects, geometry or renderer scope.

## Proposed amendments if separately accepted

| Existing authority | To extend | Unchanged boundary |
| --- | --- | --- |
| D2 camera, clock & replacement | Optional base-pose interpolation independent of playback, configure value comparison for transition preservation, segment clearing on lifecycle events, reduced/unknown snap and scheduling | D2 cursor/phase semantics, world-axis orientation, fit, orthographic projection, fixed Block camera |
| D3 preset capability/default surfaces and Block owned palette | Admit one color key; derive existing opaque role slots, no-op legacy renderer for omitted key | Preset geometry, role indexing, topology, depth, default palettes and pose |
| Public API 5A, ADR-0008/P-8 | Additive Loader subtype methods, config v1 optional appearance, command state separate from exported configuration, explicit admission and terminal rules | Existing API behaviors/codes, realm admission and revocation, ownership, failure and cleanup, no new value export |
| ADR-0009/S-1 and package | Private ABI/binding updates; only existing captured CSSOM/attributes for feature paint; static validated package docs | Embedded Wasm, zero runtime deps, no runtime discovery, safe import/CSP/trust and no module sharing change |

Alternatives, proposed budgets, open Owner decisions and exact review gates are in the [8E design package](../specifications/v020-design/README.md). The strongest residual uncertainties are numerical cut treatment under actual binding, not restarting under equal-value declarative updates, idle-frame behavior and visual/performance evidence. Wave data does not authorize a production refinement. This ADR itself authorizes no integration, implementation, production change or release.
