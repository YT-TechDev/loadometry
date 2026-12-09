# Architecture adoption and development gates

## Adoption

YT-TechDev accepted the R2-qualified v0.1.0 design and approved B-min following external review. The accepted design set comprises ADR-0001 through ADR-0005, `LM-MATH-0.1-proposal.2`, `LM-HOST-0.1-proposal.2` and the future host and renderer qualification plan. The specification identities retain their historical suffixes. The design uses a portable Rust computational Core and a Web-first TypeScript host with an initial SVG direction. The Owner accepted zero-gap logical geometry at rest. Wasm delivery, public API and ABI, and release decisions remain deferred. [Design records](README.md) · [Pinned design digests](evidence/README.md#accepted-design-digests)

At Phase 2E delivery, the Owner's adoption decision has been made and repository integration awaits a separately authorized merge. The pinned `main` at preflight was `6f451c1ee857c17e548cdc93bb946bbb9af9688f` with tree `95f75bee26a8855606b9b1a2e8b9ae4235756992`. Phase 3A requires separate Owner authorization.

R2 reported 29/29 R1 replay checks and 41/41 independent checks. G0–G4 and G6–G9 passed at the architecture level. The historical G5 remains FAIL. Q01–Q22 are NOT RUN and production and release are NOT QUALIFIED. [R2 audit](evidence/phase-2d-r2/independent-differential-audit.md) · [Qualification plan](host-rendering-qualification-plan.md)

## B-min development gates

B-min changes the sequencing of verifier qualification under the adopted numerical semantics. Phase 2E documentation integration can proceed with G5b open. G5b blocks entry to Phase 3B. [Historical G5 finding](evidence/phase-2d-r2/findings-register.md)

| Gate | Current disposition | Required evidence |
| --- | --- | --- |
| G5a — Fixture Reproduction | **PASS** (historical evidence) | 103 proposal.1 vectors covering 13 requirement IDs. The historical run recorded 67 successes, 32 invalid-input cases, 4 internal-invariant cases and byte-identical regeneration. Applies to fixture reproduction. |
| G5b — Verifier Qualification | **FAIL / OPEN** (unqualified replacement harness) | A qualified independent candidate-facing proposal.2 harness must pass independent qualification before the first M-ID TDD cycle or production mathematical implementation. |
| G5c — Implementation Conformance | **NOT RUN** | The actual Rust Core must pass the qualified harness. Execution and approval are required for any implementation conformance claim. |

### G5b acceptance contract

1. **AC-1 · Interface.** Define a language-neutral JSON candidate adapter independent of `cargo`, `rustc` and the public ABI. Cover all nine historical operation kinds. Treat synthetic `faultPose` and samples as test mechanisms without requiring public Core APIs for them. Validate serialization, structure and special values strictly. Bind the new fixtures to proposal.2 and keep proposal.1 evidence isolated.
2. **AC-2 · Independent oracle.** Use evaluation code independent of the legacy generator, legacy verifier and future Rust Core. Use exact rational or integer arithmetic for rational operations and RN/RU predicates. Derive high-precision transcendental easing independently and justify error bounds and rounding. Derive exactness from validated inputs, the normative requirement and the oracle. Evaluate actual candidate outputs and reconcile all overlapping R2 boundary cases. Refer unresolved specification ambiguities to the Owner for a scoped amendment.
3. **AC-3 · Positive controls.** Build a separate proposal.2 corpus with an explicit mapping and disposition for all 103 legacy cases. Preserve the legacy originals byte-for-byte. Run an independently implemented conforming reference candidate against applicable mapped cases and boundary grids, covering closed endpoints and adjacent representable values classified as valid or invalid by the specification. Require zero false rejections and correct classification of invalid cases. Each proposal.2 fixture requires its own justification under the accepted specification.
4. **AC-4 · Negative controls.** Reject exact-zero playback drift, equal-endpoint component drift, an in-range sign-corrupt center and point `nextUp(6)`. Predefine non-equivalent mutations for strict clauses of M-NUM, M-POINT, M-POSE, M-PLAY, M-EASE, M-LERP, M-FAIL and M-CMP. Include malformed shape, duplicate or missing identities, inexact `h`, a one-ULP break in common `rho`, `rho` below `h` or above `RN(h+g)`, endpoint or hull violations, signed zero, NaN/Inf and incorrect failure classification. Track other M IDs through requirement coverage. Require 100% detection in the declared non-equivalent suite with the expected rejection reasons and categories. Document and independently review equivalent or inapplicable cases. Detection coverage is limited to the declared suite.
5. **AC-5 · Predicate precedence.** Enforce proposal.2 hard predicates on actual candidate values before approximate comparisons. Reject the original LM-2D-F01 overlap and R2 G06-type within-tolerance symmetry mutation. Accept allowed rounded contact and legitimate bounds without imposing arbitrary cross-platform bit identity.
6. **AC-6 · Independent qualification.** A separate reviewer inspects the oracle, suite and coverage and reruns bounded positive and mutation tests on fixed hashes. PASS requires resolving material findings and detecting every applicable non-equivalent mutation. Mathematical production TDD requires independently qualified G5b PASS and Owner authorization for Phase 3B.
7. **AC-7 · Evidence.** Pin the specification, corpus, oracle, adapter, control candidates, commands, environment and actual raw outcomes with SHA-256. Label fixture reproduction, verifier qualification and implementation conformance separately. Record observed test counts and reserve Rust implementation results for runs against the actual Core.
8. **AC-8 · Stop.** Stop Phase 3A and 3A-Q work once AC-1 through AC-7 are satisfied. Keep browser, host, renderer and Q01–Q22 work, unnecessary framework design and ABI design outside that scope. Escalate genuine specification ambiguities or contradictions to the Owner for a scoped amendment.

## Roadmap

After Phase 2E review, integration and each later phase require Owner authorization. The default sequence is serial.

| Phase | Entry and outcome |
| --- | --- |
| 3A | With Owner authorization, build the proposal.2 candidate-facing verifier, oracle and controls. |
| 3A-Q | Independently qualify the harness against AC-1 through AC-8 and record the G5b result. |
| 3B | After independent G5b PASS and Owner authorization, begin mathematical TDD and implement the Rust Core. |
| 3C | Qualify the actual Rust Core with the qualified harness and record G5c. |
| 4 | Web Host/SVG implementation and host and renderer qualification require separate authorization. Release qualification and publication are subsequent decisions. |

Infrastructure preparation can receive separate authorization. The G5b entry gate still applies to mathematical TDD and production implementation.

## Findings and follow-up

| Finding | Phase 2E disposition |
| --- | --- |
| LM-2D-F01 | **Resolved at design level.** R2 verified the exact geometry predicates, RN/RU bounds and fit and painter preconditions. Candidate conformance remains future work. |
| LM-2D-F02 | **Resolved at design level.** R2 verified the specification's ordering for reentrant presentation and resource lifetime. Runtime enforcement still requires qualification. |
| LM-2D-F03 | **Resolved at design level.** R2 verified successful-commit time origin and static-to-motion behavior in the design. Host execution remains unverified. |
| LM-2A-F01 | **Open, conditional on Wasm selection.** Establish same-run compilation-byte provenance and matched physical cold-start evidence before Wasm delivery or performance claims. |
| LM-2A-F02 | **Corrected in the Phase 2E candidate, pending integration.** Close after merge and verification that the public README matches the adopted architecture and deferred Wasm decision. |
| LM-2B-F01 | **Open for visual qualification.** The Owner accepted zero-gap geometry. Check the actual candidate at contact and near contact at target sizes before visual closure. |
| LM-2B-F02 | **Open.** G5b must pass before mathematical TDD. G5c later qualifies the actual Rust Core. |
| LM-2C-F01 | **Open.** Qualify physical-browser near-contact quality, contrast and small-size recognition with the actual host and obtain the Owner's acceptance of the supported visual range. |

[R2 findings and closure evidence](evidence/phase-2d-r2/findings-register.md)

### Phase 0 dispositions

Phase 2D recorded LM-F01 as open for product validation, LM-F02 and LM-F04 as mitigated by the comparative prototype and the local SVG direction, and LM-F03, LM-F05 and LM-F07 as resolved at design level for the supported app authority, status and playback scope. LM-F06 remains deferred with Q22 and Owner-approved budgets as the evidence gate. LM-F08 remains mitigated by the decisions, specifications and evidence records. Product adoption demand remains unverified, and numerical performance budgets remain deferred. [Phase 2D audit](evidence/phase-2d/independent-architecture-audit.md)
