# ADR-0007 — v0.1.0 renderer and runtime direction

Status: **Accepted** (Option A). Scope: v0.1.0 renderer direction, proposed in Phase 4D-D4. No existing decision is superseded.

## Adoption record

The Owner approved Option A and the integration of [PR #16](https://github.com/YT-TechDev/loadometry/pull/16). The merge commit `d94b65c73fc9ccc9663215aa7b6bed607f09ddfa` (tree `4a557b17b6b3844ba47ea2e9b4572c8d83b4a1ed`, 2026-12-10 JST) records: "Owner-approved Option A: retain SVG/CSS for all six presets in v0.1.0." The reviewed tree kept the Proposed status, and its merge message deferred the status change to the next authorized increment. Phase 5A synchronizes that status only. The decision text below is the reviewed D4-R1 text, with the heading and the Owner-decision list updated to record the adoption.

| Item | Status |
| --- | --- |
| Renderer for all six presets in v0.1.0 | SVG/CSS, as integrated (adopted) |
| Rust Core, private Wasm computation, TypeScript Host | Retained (adopted) |
| Per-slot Canvas 2D for the catalog presets | Deferred research candidate (not a v0.1.0 fallback) |
| Shared WebGL2 | Not adopted |
| Factory-scoped compiled-module sharing | Undecided; not adopted by this ADR |

This adoption covers only the renderer direction. It does not adopt a public API, package entry, integration profile, Wasm delivery, module sharing, performance budget or supported instance count. D4 evidence and its qualification limitations are unchanged.

## Decision

**Option A: retain the existing SVG/CSS presentation for all six presets in v0.1.0.** Keep Block's fixed-view SVG, Orbit's opaque discs, the ordered marks for Helix, Wave and Particle, and Crystal's convex facets. Retain the Rust Core, private Wasm boundary, TypeScript Host and R3 bootstrap unchanged. D4 adopts no production code change.

Record per-slot Canvas 2D for the four catalog presets as the first candidate to revisit, not as a fallback in v0.1.0. Revisit it if physical-device evidence shows SVG cost problems at supported instance counts. Shared WebGL2 stays unadopted.

## Evidence

Measured facts come from headless software browsers on one four-vCPU VM. See the [D4 evidence](../../research/evidence/phase-4d-d4/README.md).

- **Initialization and footprint.** Wasm is 36.6 KB raw, or 14.2 KB with Brotli. The private bootstrap bundle is 101.6 KB, or 20.2 KB with Brotli; a minified estimate is 15.5 KB with Brotli. There are no runtime npm dependencies. The measured Wasm artifact was 36,589 B. An independent D4-Q build of the same source with Rust 1.88.0 was 36,637 B, so binary identity is not established. One cold instance reached its first submission in a median of 22.6–24.3 ms in Chromium and Firefox and 110.8 ms in WebKit (5 runs each). Each activation fetches and compiles the module separately. With 32 concurrent instances the cold median was 110–275 ms. The share of that delay due to compilation alone was not isolated.
- **Frame processing.** In the Host callback, Wasm evaluation was 6–17% in mixed workloads and up to 23% in catalog-only rows. SVG attribute publication was the largest JavaScript stage (41–55%). Browser style and paint add more work outside the callback.
- **Cadence** (single 3 s runs of mixed workloads). Chromium kept rAF p50 and p95 at 16.7 ms with 32 instances at every tested size, DPR and aspect. Firefox at eight instances matched its control's p50/p95 (16.5/17.3 against 16.4/17.3 ms), with 5 of 180 intervals over 20 ms against 1 of 193. WebKit at eight instances kept a 16 ms median, but its p95 was 24 ms and 17 of 173 intervals exceeded 20 ms; its empty control had p95 19 ms and 4 of 182. Firefox and WebKit missed frames at 32.
- **Inactive work.** Paused, reduced-motion, zero-size, hidden and static instances registered no recurring callbacks.
- **CPU accounting.** The CPU figures below are user+system ticks of processes whose command line matched the Playwright browser directory, divided by observed application rAF intervals. Process ownership was not verified. They are not frame wall time, main-thread time or GPU time.
- **Canvas 2D research surface.** On catalog-only pages it reduced that CPU at 48 px by 37–41% in Chromium and 45–55% in Firefox. At 8 × 160 px with DPR 2 the Chromium reduction was 3%, Firefox's 43%, and WebKit was 10% worse. It also restored Firefox's 32-instance cadence and improved WebKit at 32 × 48 px. In mixed pages, where Block and Orbit remain SVG, the reduction was 1–21%. Matched-pose pixels differed only at antialiased edges.
- **Rejected tuning.** Eliding unchanged SVG attribute writes did not meet its predefined criterion.
- **Module sharing.** Sharing one compiled module per factory cut the 32-instance cold median by 35–81%. The single-instance guard ("no worse by more than 10% or 3 ms") was ambiguous as written. Chromium (+5.7 ms, +25%) failed it under both readings. WebKit (+5.2 ms, +4.7%) passed only if the larger limit applies. With five runs per engine, each on a different preset, and campaigns that were not interleaved, the single-instance effect is unresolved.

Reasonable inference: for one to eight moving instances in this software environment, Chromium and Firefox stayed close to their empty-control cadence. WebKit kept its median but showed more long intervals. In Chromium, the host's main-thread cost scaled with instance and primitive count rather than CSS size. This supports keeping the simpler current renderer as the initial-release direction. It does not establish stable 60 Hz behavior, a frame budget available to applications, or a qualified eight-instance support limit. Aggregate process CPU time cannot be read as frame wall time or as remaining application budget.

Unverified hypothesis: Canvas savings may differ on hardware-accelerated physical devices, native Safari, high-DPR mobile screens and battery-constrained power modes. Absolute times are not portable.

## Alternatives

| Option | Disposition |
| --- | --- |
| B. Block/Orbit SVG + Canvas 2D for catalog presets | Deferred research candidate. Benefits concentrate in catalog-only stress pages in software rendering. Mixed pages gain little, and WebKit regressed on large DPR 2 slots. Adoption needs Host DPR-only invalidation and browser-zoom handling (H-04, Q04), R3 capture of canvas capabilities, backing-store limits, context-loss behavior, a qualified non-reentrant commit argument (H-13), forced-colors and print behavior, and physical-device evidence. |
| C. Narrow alternative renderer for all presets (Canvas 2D or WebGL2) | Rejected for v0.1.0. Shared WebGL2 was not prototyped in D4. It would replace Block's qualified SVG contact/painter path, which ADR-0005 and H-07 retain. WebGL2 also adds a document-wide context failure domain, readback/transfer and pixel budgets without a v0.1.0 lighting or material requirement. |
| D. Defer the renderer decision | Not needed for v0.1.0. The existing path is functional and passed the scoped D1–D3 reviews. The open items are physical-device observations, which Phase 6 already carries. |
| Module sharing per factory | Not adopted in D4. Proposed for the Phase 5 Wasm delivery decision, with an unambiguous prospective acceptance criterion and an interleaved evaluation. It needs a scoped amendment. H-14/H-17 would recognize a factory-owned, immutable, bounded (one per URL) compiled module that may outlive activations. H-13 would allow a shared fetch that superseded activations cannot abort, while they still settle privately. The D3 stale-initialization test would also need a delay mechanism that does not depend on per-activation fetch. Then add tests for peer abort isolation, failure non-caching and single-request behavior. |
| Unchanged-attribute elision | Rejected: no measurable main-thread benefit. |

## Retained boundaries

Rust Core keeps motion semantics, geometry, tracks, projection and visibility decisions. The private Wasm binding keeps its bounded outputs and per-activation evaluator ownership. The Host keeps clock, scheduling, validation, generations, revisions, ledger and diagnostics. String staging, freshness checks, synchronous withdrawal and the R3 trust assumptions are unchanged. D2Q-N01 and D3Q-N01 remain open as recorded: no epsilon contact and no domain restriction. The dark-background contrast observations, the Wasm artifact's binary reproducibility, physical-device performance and supported instance counts are also unresolved.

## Owner decisions

1. **Decided:** Option A is adopted for v0.1.0.
2. Open: whether Phase 6 physical-device qualification should also measure the catalog-only Canvas 2D research surface as a contingency.
3. Open: adoption of the factory-scoped compiled-module amendment. The Phase 5A task authorized its evaluation for the Wasm delivery decision; evaluation is not adoption.
4. Open: whether v0.1.0 documentation should state a recommended moving-instance count once physical-device evidence exists. D4 does not establish a supported limit.

Production and release remain NOT QUALIFIED.
