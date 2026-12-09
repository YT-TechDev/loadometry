# Loadometry architecture

YT-TechDev accepted the R2-qualified architecture for v0.1.0. Phase 2E records that decision and proposes its integration into `main`. Production and release qualification remain open. [Adoption and development gates](adoption-and-development-gates.md)

## Decisions and specifications

| Decision | Record |
| --- | --- |
| Product scope and engine principles | [ADR-0001](ADR-0001-product-scope-and-engine-principles.md) |
| Platform-independent Rust Core | [ADR-0002](ADR-0002-platform-independent-rust-core.md) |
| Numerical precision and mathematical conventions | [ADR-0003](ADR-0003-numerical-precision-and-mathematical-conventions.md) |
| Time, playback and easing | [ADR-0004](ADR-0004-time-playback-and-easing-semantics.md) |
| Host and rendering boundaries | [ADR-0005](ADR-0005-host-and-rendering-boundaries.md) |

- [Mathematical motion semantics](mathematical-motion-semantics.md) (`LM-MATH-0.1-proposal.2`)
- [Host and rendering semantics](host-rendering-semantics.md) (`LM-HOST-0.1-proposal.2`)
- [Host and renderer qualification plan](host-rendering-qualification-plan.md) (Q01–Q22, all NOT RUN)

The Owner approved B-min. The independent proposal.2 verifier must pass G5b before the first mathematical TDD cycle. [B-min development gates](adoption-and-development-gates.md#b-min-development-gates) · [Source provenance and historical evidence](evidence/README.md)
