# Phase 8E: v0.2.0 contract and architecture

**Accepted design** by Owner on 2026-12-13 JST under ADR-0011; effective upon integration. Independent design qualification completed. Production implementation and qualification are not complete. This directory is the compact design progress record.

| Receipt | Fixed evidence |
| --- | --- |
| Repository | YT-TechDev/loadometry, ID 1485638285 |
| Integrated research | PR #34, merged as `d4f254e5d40c31e52bc2045014f2dba4d105af4e`, tree `d2aa3e96bffa8d90dc3e5c32037603dd797eb726` |
| Baseline CI | [48981172392](https://github.com/YT-TechDev/loadometry/actions/runs/48981172392), push for fixed main; core, web and package passed |
| Evidence reused | [Campaign selection matrix](../../../research/evidence/v020-campaign/README.md), including the corrected Wave oracle; [camera](../../../research/experiments/v020-campaign/camera/README.md), [appearance](../../../research/experiments/v020-campaign/appearance/README.md), [DX](../../../research/experiments/v020-campaign/dx/README.md) |
| Applicable authority | [ADR-0010](../../decisions/ADR-0010-v020-motion-and-customization.md), [D2](../motion-d2.md), [D3](../preset-catalog-d3.md), [public API 5A](../public-api-5a.md) and [public reference](../../reference/public-api.md); directional scope in [roadmap](../../roadmap.md). Accepted contracts govern until explicitly amended. |

## Selection

| Class | Scope | Why this boundary |
| --- | --- | --- |
| Inherited | Six presets, analytic fixed-view Block, D2 world-axis periodic camera and independent object/camera anchors, shared easing, orthographic fit, SVG/CSS, zero runtime dependencies | Preserve the known contract; no new geometry, projection, renderer or delivery profile |
| Selected candidate | Explicit finite camera transitions on spatial presets, shortest-path SLERP and eased zoom, C0 retarget/hold, application-owned immediate camera interaction | Bounded 8B comparisons support the simpler path. No gesture ownership or velocity continuity |
| Selected candidate | One opaque base color, preset-owned derived roles, unchanged path when omitted | The 8C mirror was not pixel-exact across all cases. Exact default equivalence must be established against the real production path, not copied from the mirror |
| Selected candidate | Offline static capability index, targeted consistency checks, executable vanilla TS and framework examples, fix guide/version drift | Reuse current authorities rather than create runtime discovery or a second validator |
| Conditional; omit in first slice | Owned-group opacity | An application can already apply opacity to a dedicated wrapper. Library ownership would isolate a loader from sibling content within a shared wrapper but there is no demonstrated case requiring that trade-off. Reopen only with a concrete use case and strict-CSP/compositing evidence. Never use primitive alpha for this purpose |
| Deferred | C1/C2 retarget, damping, library gestures, custom ramps, scalar shading/lighting, Helix and Wave refinements, public structured diagnostics, runtime discovery, new geometries, renderer migration, Native/Mobile | No claim against potential value; each expands validation or maintenance scope |

**Wave:** PASS FOR TESTED SAMPLES only. 965,120 samples evaluated, 59,688 admitted overlaps, zero disagreements; excluding all 29 edge-affected overlaps leaves zero in 59,659. The 9,398 result is superseded, not evidence against Wave. Fixed perspective sample results give no arbitrary-view, continuous-phase, physical-raster or shipping-orthographic guarantee. No campaign rerun.

## Owner decisions (8E-6)

| ID | Accepted direction | Remaining implementation or qualification condition |
| --- | --- | --- |
| O1 | Share the Host logical tick but not playback rate/direction; command pose is activation-local; snap to the endpoint under reduced/unknown motion | Do not persist command state across show; persistence is deferred. Qualify pending/hidden/suspended and first-submission distinctions. |
| O2 | Opt-in createCameraLoader, full-pose commands, quaternion snapshot and atomic hold; preserve equal-base configure updates | Preserve legacy factory and immediate configure behavior; qualify type compatibility, command ergonomics and React equal-value regression. Document R1-01. |
| O3 | Opt-in six-digit sRGB, six preset role tables, application CSS opacity | Role coefficients accepted by Owner on 2026-12-13 JST (PR #38), following review of production-rendered 24/48 px samples. One immutable configuration-owned role table may survive activation retirement; retired drawing state may not. See [appearance contract](appearance.md). No contrast certification is inferred. |
| O4 | Pack an offline capability document generated/checked against existing authorities; no runtime export | Use the provisional 8 KiB minified uncompressed limit; verify actual footprint, version identity and exception ownership. |
| O5 | Keep Core interpolation and projection; select ABI expansion only with bounded cost evidence | Accept M1 numerical tolerances and the qualification method. Runtime time/size budgets remain provisional pending representative pilot and explicit Owner approval; retain the no-feature fast path or defer the slice. **O5-R1** (PR #37): camera-slice-only size allowance revised to 10,240 B; see [performance protocol](performance-protocol.md). **O5-R2** (PR #38): total provisional v0.2.0 entry increment of 11,264 B accepted; timing and release qualification remain outstanding. |

## Review order

1. [Camera, clock and lifecycle](camera-lifecycle.md) (8E-2).
2. [Appearance](appearance.md) (8E-2), [API/configuration & DX](api-dx.md), [illustrative declarations](public-shape.d.ts) and [schema overlay](config-overlay.proposed.json) (8E-3).
3. [Architecture and sequencing](architecture.md) (8E-4), [qualification matrix](qualification.md), and [accepted ADR](../../decisions/ADR-0011-v020-contract-architecture.md).

Progress: 8E-1–4 design completed; independent 8E-5-Q-R1 passed G0–G9 and resolved F01–F06; 8E-6 Owner adoption recorded. Integration, separately authorized 8F, production qualification and release remain outstanding.

R1: [finding crosswalk and independent evidence identities](r1-resolution.md). Historical remediation record; the independent differential verdict and artifact identities are recorded in ADR-0011.
