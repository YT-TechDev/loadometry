# ADR-0005 — Host and Rendering Boundaries

Status: Accepted

YT-TechDev accepted this design for v0.1.0. [R2-qualified source](evidence/README.md#accepted-design-digests) SHA-256 `17e30ea7efd01e2a7739c3d7b3069ab4010667adfbc8998a550abaf0eb79ee72`.

Decision owner: YT-TechDev · Target: v0.1.0 · Geometry in Motion.

## Context

The same loading motif should fit a button and a dialog even when both are active, their dimensions differ and either operation can finish mid-frame. The initial motion consists of eight opaque axis-aligned cubes whose centers move in signed octants. This gives the renderer a much smaller problem than arbitrary 3D scene visibility. ADR-0001–0004 and LM-MATH-0.1-proposal.2 supply the working premises. The Owner commissioned the design and retains authority over subsequent architectural decisions.

## Decision

The normative companion is [LM-HOST-0.1-proposal.2](host-rendering-semantics.md).

Recommend one private SVG presentation path for the first Web renderer. Use a fixed orthographic view, a centered fit to the entire configured motion envelope and three face tones. At exact contact, recommend a unified exterior. Expose the consumer's visibility intent independently of the application's operation. Use a TypeScript Web host with one cancellable animation-frame chain per eligible moving instance. Create work on demand and tear it down at the boundary that acquired it.

| Logical role | Owns and may depend on | Boundary |
| --- | --- | --- |
| Application | Work, progress, results, cancellation, layout, controls, focus and accessible meaning | Supplies a dimensioned slot and visual intent. Can immediately replace the visual with its result. |
| Consumer-facing integration | Framework-independent TypeScript entry to the Web host | Accepts visual configuration and intent. Keeps timers, DOM children, graphics and binding handles private. |
| Platform host | Browser clock, scheduling, subscriptions, delay, eligibility and generation | Sends supplied time or direct phase to evaluation. Commits a current success to the renderer with a presentation context. |
| Computational binding, where needed | Value/error translation and lifetime of borrowed or copied data | Preserves binary64 semantics, identities and failure category. Any use beyond a borrow requires an owned snapshot or suitable lifetime. |
| Rust Core | Geometry, elapsed-time mapping, easing, interpolation and validation | Stateless for this motif. Only explicit mathematical inputs. A conforming Web execution path is a later distribution decision. |
| Renderer | Projection, visibility, face color, raster/device conversions, local graphics resources | Consumes a successful pose. May use platform graphics. Has no clock, operation or reverse dependency on Core. |
| Presentation surface | One local decorative child and its descendants | Host owns attachment and removal. Renderer owns drawing inside it. Caller owns the slot and sibling content. |
| Scheduling resources | Instance owns its pending frame, wakeups and cancellation | A later private host-scoped pool may share scheduling. An empty pool owns no pending frame. |

These roles may be functions within one module. Future Tauri/WebView hosts must qualify their browser environment. Native Rust and C#/.NET can preserve pose semantics with their own host and renderer. A native interop contract requires a separate decision.

## Rationale

**Projection and fit.** A fixed orthographic view keeps equal-sized cubes equally sized and parallel edges parallel. A perspective view adds camera distance, near-plane handling and changing apparent size during diagonal travel. No current loading requirement pays for this. The selected eye direction (3,2,4) gives the two side faces different widths and leaves the top visible. A symmetric body-diagonal view makes opposite centers coincide in projection. The PoC's (0.48,0.60,0.64) unit eye is workable but gives more weight to the top face. The selected orientation is a design preference. The fixed maximum envelope is derived from the allowed rounded center magnitude, with outward allowance for vertex construction and checked numerical presentation fit. It keeps the center and apparent cube size stable through both legs. Fitting each pose would enlarge the assembled cube and appear to zoom while the pieces separate. An application can size its slot or supply a bounded inset without changing the motion.

**Contact and visibility.** At rest, drawing a single exterior eliminates internal tile boundaries and coincident faces. Outlines can communicate the eight-piece construction on larger surfaces. At 24 px they consume a substantial fraction of each visible face. Keep the geometric rest gap zero under both treatments. The initial Unified treatment is selected by exact logical contact, including rounded contact. For separated pieces, the sort key is the integer sign weight for the fixed eye direction. The proof uses the Core’s exact octant and disjoint-interior predicates before presentation rounding. It has no general-purpose depth-sorting guarantee. See the [presentation contract](host-rendering-semantics.md).

**Scheduling.** One rAF chain per eligible instance has simple cancellation, a local failure boundary and no shared registry retaining disposed slots. Browser callbacks still share a main thread. At higher counts each callback adds dispatch and clock-read overhead. A host-scoped shared chain could sample once, snapshot eligible registrations, give each entry one turn, isolate each failure and defer new registrations to the next frame. Adopt it only after matched 1/8/32 trials show a useful gain without delaying input. A renderer-native CSS, SMIL or Web Animations timeline would need to reproduce integer reduction, easing, direct phase, pauses and failures. A timer loop adds competing cadence. Neither is necessary. A timer is appropriate for a one-shot display delay. The first committed eligible sample establishes the logical timeline even when static. Explicit pause freezes it. Restoration to full motion samples the existing timeline if one exists.

## Alternatives Considered

The comparisons below are engineering judgments unless an observed record is identified. Package size and cold cost for the planned product are unmeasured.

| Web path | Visual range, scaling and small sizes | Startup, bytes, instance cost and recovery | Integration and maintenance |
| --- | --- | --- | --- |
| SVG, preferred | Vector fit in CSS pixels, browser rasterization at display density. Opaque ordered paths suit this fixed view. Touching polygons need deliberate seam treatment. | Creates a small local subtree and updates geometry/attributes. Prior fixture retained 32/32. No explicit GPU context or backing buffer. Local setup or paint failure can retire the surface. | Inspectable paths. Decorative root works with app-owned status. Verify native engines, zoom, high contrast and actual-size antialiasing. Add loading motifs only if order remains correct. |
| Canvas 2D | Same projected polygons and order. Repaint on resize or DPR change. Small edges depend on raster resolution. | One canvas per slot, explicit device-pixel backing memory and full redraw. Prior fixture retained 32/32. Context acquisition or allocation can fail. Recreate privately only under an explicit policy. | Compact DOM, more imperative sizing and paint state. Accessibility comes from integration. Strong alternative if SVG's node/update cost dominates or visual qualification favors raster drawing. |
| WebGL2 | Depth testing supports intersecting opaque geometry and changing views. Shaders and multisampling need separate qualification at 24 px. | Setup, shader code, buffers and per-surface contexts add startup paths and bytes. Prior independent contexts retained 16/32 in both tested configurations. Local context loss invalidates GPU resources. | More lifecycle and compatibility work. High DPR raises buffer cost. DOM still supplies accessibility. Justified by required dynamic occlusion, custom materials or a measured dense single-surface workload. |
| CSS 3D transforms | Locally positioned DOM faces could express this one motif. Perspective/flattening, edge seams and stacking depend on the surrounding style context. | Can avoid a graphics context but adds per-face elements and styles. Cold bytes, layer creation and 32-instance cost unmeasured. Detached nodes and animation handles need cleanup. | Browser CSS behavior and isolation would need qualification. A second timing authority is costly. A credible static/preset baseline. Weak primary fit for pose-driven rendering. |

All four can be placed in a supplied slot. None alone supplies the application's accessible status. Prototype graphs and DOM counts describe their fixtures only. A WebGL context shared across unrelated slots would require a shared surface or a copy/compositing route, plus ownership of clipping, transforms, scrolling, stacking, DPR and loss across instances. Batching fits one common surface more naturally. Offscreen drawing does not solve final placement or eliminate copies. A future WebGL profile would release owned programs, buffers and targets and rebuild from current valid state after a justified restoration. WebGPU stays deferred.

## Architectural Invariants

1. App operation state, visibility intent, resource readiness, submitted presentation and playback phase have separate authorities.
2. Core semantics never depend on surface, frame count, document state or presentation precision. The renderer cannot turn its rounded pose back into evaluator input.
3. Only the supplied slot receives a locally owned child. No implicit overlay, focus change, scroll lock, global stylesheet or mutation of app-owned positioning.
4. Presentation requires both activation ownership and a fresh context and sample. Reentrant preparation stages private state. Only a bounded non-reentrant publication may change the attached visual after final checks. Destroy is terminal and idempotent. Delay, failure or disposal can never resolve an application operation.
5. Suppressed or static visuals perform no continuous animation work. Every acquisition has a release owner, including initialization that completes late. Revocation and detachment are synchronous. Final release remains attributable to its retired activation and follows the last permitted resource use.

## Consequences

A short operation can consume zero renderer initializations. A paused or reduced-motion instance can update once for resize and return to idle. Independent chains simplify correctness at a potential cost in dispatch at 32 instances. A consumer that silently removes an already dormant slot must still call destroy for prompt, deterministic cleanup. This avoids a document-wide mutation observer per instance. Small faces can alias under extreme valid h/g ratios. Fitting exactly cannot guarantee recognizable pieces for every configuration or display.

## Validation and Evidence

**Verified fact.** Recounting the original cloud and supplied physical host rows gives ten 32-instance trials per renderer per configuration. SVG and Canvas retained 32 and independent WebGL2 retained 16 in each. **Reported evidence.** The physical warm Wasm computation was faster than TS. Paired Canvas compute-plus-submission observations did not establish a clear physical Wasm advantage. Physical cold cost and executed binary provenance remain open. Submission precedes proof of actual presentation.

**Prototype evidence.** The historical Phase 2C contact sheet (`evidence/comparison.png` in the Phase 2C ZIP) uses the Phase 2B example dimensions and compares both treatments over three direct phases and four sizes. The reproduction script is `evidence/compare.py` in that ZIP. It uses Inkscape's SVG rasterizer. Static geometry and sizing can be inspected. Browser compositing, motion continuity, accessible use and production performance require the [qualification plan](host-rendering-qualification-plan.md).

## Deferred Decisions

Wasm requirement, distribution, ABI, transfer format, memory layout, concrete Rust crates, full TypeScript API, framework adapters, native C/PInvoke, Tauri and native rendering, package publication and numerical performance budgets. No second production backend, scene graph, camera service, plugin registry, compositor or application operation manager is required.

## Reconsideration Conditions

Revisit SVG if the unified rest cube, the near-contact transition or button-size recognition fails physical visual review, or the measured node/update cost harms application input. Try a local SVG correction, then compare Canvas on the same pose and slot. Reopen the math proposal separately if only a real rest gap meets the design need. Reassess scheduling or graphics technology when a concrete workload exposes a limitation. Require Owner approval for each adoption.

## References

- ADR-0001 *Product Scope and Engine Principles*, ADR-0002 *Platform-Independent Rust Core*, ADR-0003 *Numerical Precision and Mathematical Conventions*, ADR-0004 *Time, Playback and Easing Semantics*. LM-MATH-0.1-proposal.2 §§3–13. Exact inputs in historical Phase 2C report (`summary.md` in the Phase 2C ZIP).
- Phase 1 comparative report, archived host.json, visual-oracle.json, src/math.ts and src/mesh.ts. Phase 1-R1 physical-device JSON and Phase 2A/2B reports.
- [Browser animation frames](https://developer.mozilla.org/en-US/docs/Web/API/Window/requestAnimationFrame) · [Performance clock](https://developer.mozilla.org/en-US/docs/Web/API/Performance/now) · [Resize Observer](https://www.w3.org/TR/resize-observer/) · [Reduced motion](https://www.w3.org/TR/mediaqueries-5/#prefers-reduced-motion) · [ARIA status](https://www.w3.org/TR/wai-aria-1.2/#status).
