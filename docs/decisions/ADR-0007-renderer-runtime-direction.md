# ADR-0007 — v0.1.0 renderer and runtime direction

Status: Proposed. Owner approval required. Scope: Phase 4D-D4 / v0.1.0. No existing decision is superseded.

## Decision proposal

**Option A: retain the existing SVG/CSS presentation for all six presets in v0.1.0.** Keep Block's fixed-view SVG, Orbit's opaque discs, the ordered marks for Helix, Wave and Particle, and Crystal's convex facets. Retain the Rust Core, private Wasm boundary, TypeScript Host and R3 bootstrap unchanged. D4 adopts no production code change.

Record per-slot Canvas 2D for the four catalog presets as the first candidate to revisit, not as a fallback in v0.1.0. Revisit it if physical-device evidence shows SVG cost problems at supported instance counts. Shared WebGL2 stays unadopted.

## Evidence

Measured facts come from headless software browsers on one four-vCPU VM. See the [D4 evidence](../../research/evidence/phase-4d-d4/README.md).

- **Initialization and footprint.** Wasm is 36.6 KB raw, or 14.2 KB with Brotli. The private bootstrap bundle is 101.6 KB, or 20.2 KB with Brotli; a minified estimate is 15.5 KB with Brotli. There are no runtime npm dependencies. One cold instance reaches its first submission in 23–24 ms in Chromium and Firefox and 111 ms in WebKit. Each activation fetches and compiles the module separately, so 32 concurrent instances take 110–275 ms.
- **Frame processing.** In the Host callback, Wasm evaluation is 6–17%. SVG attribute publication is the largest JavaScript stage. Browser style and paint add more work outside the callback.
- **Cadence.** Chromium kept 60 Hz with 32 instances at every tested size, DPR and aspect. Firefox kept its empty-control cadence through eight instances. WebKit kept a 16 ms median at eight instances, but 17 of 173 intervals exceeded 20 ms, against 4 in the control. Both missed frames at 32.
- **Inactive work.** Paused, reduced-motion, zero-size, hidden and static instances registered no recurring callbacks.
- **Canvas 2D research surface.** On catalog-only pages it reduced total browser CPU at 48 px by 38–41% in Chromium and 45–55% in Firefox. At 8 × 160 px with DPR 2 the Chromium reduction was 3%, Firefox's 43%, and WebKit was 10% worse. It also restored Firefox's 32-instance cadence and improved WebKit at 32 × 48 px. In mixed pages, where Block and Orbit remain SVG, the reduction was 1–22%. Matched-pose pixels differed only at antialiased edges.
- **Rejected tuning.** Eliding unchanged SVG attribute writes did not meet its predefined criterion.
- **Module sharing.** Sharing one compiled module per factory cut 32-instance cold initialization by 35–81%. Its single-instance result was inconclusive.

Reasonable inference: for expected loader usage of one to eight moving instances, the current path already meets cadence in all three engines and leaves most of the frame budget to the application. Its remaining cost scales with instances and primitives, not CSS size, so pixel caps do not govern it.

Unverified hypothesis: Canvas savings may differ on hardware-accelerated physical devices, native Safari, high-DPR mobile screens and battery-constrained power modes. Absolute times are not portable.

## Alternatives

| Option | Disposition |
| --- | --- |
| B. Block/Orbit SVG + Canvas 2D for catalog presets | Deferred. Benefits concentrate in catalog-only stress pages in software rendering. Mixed pages gain little, and WebKit regressed on large DPR 2 slots. Adoption needs Host DPR-only invalidation and browser-zoom handling (H-04, Q04), R3 capture of canvas capabilities, backing-store limits, context-loss behavior, a qualified non-reentrant commit argument (H-13), forced-colors and print behavior, and physical-device evidence. |
| C. Narrow alternative renderer for all presets (Canvas 2D or WebGL2) | Rejected for v0.1.0. It would replace Block's qualified SVG contact/painter path, which ADR-0005 and H-07 retain. WebGL2 also adds a document-wide context failure domain, readback/transfer and pixel budgets without a v0.1.0 lighting or material requirement. |
| D. Defer the renderer decision | Not needed for v0.1.0. The existing path is functional and passed the scoped D1–D3 reviews. The open items are physical-device observations, which Phase 6 already carries. |
| Module sharing per factory | Proposed for the Phase 5 Wasm delivery decision, not D4. It needs a scoped amendment. H-14/H-17 would recognize a factory-owned, immutable, bounded (one per URL) compiled module that may outlive activations. H-13 would allow a shared fetch that superseded activations cannot abort, while they still settle privately. The D3 stale-initialization test would also need a delay mechanism that does not depend on per-activation fetch. Then add tests for peer abort isolation, failure non-caching and single-request behavior. |
| Unchanged-attribute elision | Rejected: no measurable main-thread benefit. |

## Retained boundaries

Rust Core keeps motion semantics, geometry, tracks, projection and visibility decisions. The private Wasm binding keeps its bounded outputs and per-activation evaluator ownership. The Host keeps clock, scheduling, validation, generations, revisions, ledger and diagnostics. String staging, freshness checks, synchronous withdrawal and the R3 trust assumptions are unchanged. D2Q-N01 and D3Q-N01 remain open as recorded: no epsilon contact and no domain restriction.

## Owner decisions requested

1. Adopt Option A for v0.1.0, or select another option.
2. Whether Phase 6 physical-device qualification should also measure the catalog-only Canvas 2D research surface as a contingency.
3. Whether the Phase 5 Wasm delivery decision should consider the factory-scoped compiled-module amendment.
4. Whether v0.1.0 documentation should state a recommended moving-instance count, such as eight per document, pending physical-device evidence.

Production and release remain NOT QUALIFIED.
