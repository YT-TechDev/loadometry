# Architecture decisions

This index identifies binding decisions without copying or changing their source bytes. The five original Accepted ADRs are preserved together in the immutable research archive so their relative links and recorded hashes remain intact.

| Decision | Authoritative record |
| --- | --- |
| Product scope | [ADR-0001](../../research/architecture/ADR-0001-product-scope-and-engine-principles.md) |
| Platform-independent Rust Core | [ADR-0002](../../research/architecture/ADR-0002-platform-independent-rust-core.md) |
| Numerical conventions | [ADR-0003](../../research/architecture/ADR-0003-numerical-precision-and-mathematical-conventions.md) |
| Playback and easing | [ADR-0004](../../research/architecture/ADR-0004-time-playback-and-easing-semantics.md) |
| Host and rendering | [ADR-0005](../../research/architecture/ADR-0005-host-and-rendering-boundaries.md) |

An archive path does not change an accepted decision's authority. New proposals and Owner-approved amendments belong in this directory; identify their status and affected clauses explicitly. The [current architecture](../architecture.md) is a working summary, not a superseding decision.

## Accepted decisions recorded here

- [ADR-0007 — v0.1.0 renderer and runtime direction](ADR-0007-renderer-runtime-direction.md) (Accepted, Option A: SVG/CSS for all six presets in v0.1.0; Rust Core, private Wasm computation and TypeScript Host retained; no existing decision is superseded). It adopts no public API, delivery, integration profile or module sharing.

## Proposed decisions

- [ADR-0006 — Declarative configuration and runtime foundation](ADR-0006-declarative-api-foundation.md) (Proposed; no existing decision is superseded).
- [ADR-0008 — Public API and integration profile](ADR-0008-public-api-integration-profile.md) (Proposed in Phase 5A, revised in 5A-R1; trusted-application-realm profile and trust boundary, public surface, enrollment states, iframe and BFCache lifecycles, scoped amendments P-1–P-9 and BF-1; no existing decision is superseded).
- [ADR-0009 — Package and Wasm delivery](ADR-0009-package-wasm-delivery.md) (Proposed in Phase 5A, revised in 5A-R1; embedded Wasm, no module sharing in v0.1.0, CSP and the S-1 surface amendment, capability-based browser support and artifact identity; no existing decision is superseded).
