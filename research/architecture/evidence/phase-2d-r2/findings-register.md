# Loadometry Phase 2D-R2 findings register

2026-12-07 JST · v0.1.0 · Independent differential qualification

| Original finding | Severity | Disposition | Independent closure evidence |
| --- | --- | --- | --- |
| LM-2D-F01 · Numerical Geometry Invariants | MEDIUM | **RESOLVED** | ADR-0003, M-POSE/M-EVAL/M-FAIL/M-CMP and H-02/H-05–07 align. Exact independent replay reproduces the overlapping, wrongly ordered proposal.1 candidate and rejects it under proposal.2. The RN/RU proofs and boundary checks establish accepted logical geometry, contact, fit and painter preconditions. Q02/Q03/Q21 observe separate logical and presentation properties. |
| LM-2D-F02 · Reentrant Presentation and Resource Lifetime | MEDIUM | **RESOLVED** | ADR-0005 invariants 4–5 and H-08/H-10/H-12–16 separate freshness and activation ownership, enforce staging and final write checks, detach before cleanup and protect uses through unwind. Independent specification traces R1–R8 and both sides of commit agree with Q12/Q17/Q20. Runtime enforcement remains a qualification obligation. |
| LM-2D-F03 · Static-to-Motion Time Origin | MEDIUM | **RESOLVED** | H-09/H-11/H-13/H-15 and Q08/Q17 make successful eligible commit establish the timeline. Independent T1–T8 and boundary traces reproduce the original conflict and yield t=10,000, return, q=0, p=1 in the revised case. Core playback sections are byte-identical. |

No new material issue qualifies for an LM-2D-R2-Fxx identifier. Q07's time-arithmetic example can use seeded state. The independent clock model additionally supplies a reachable absolute-clock trace through pause and resume. This distinction leaves the timeline contract and plan sufficient.

## Existing deferred findings

| Finding | Status and adoption effect | Closure obligation |
| --- | --- | --- |
| LM-2A-F01 · Wasm provenance and physical cold-start cost | **OPEN · MEDIUM**. No effect on adoption of the platform-independent Core or SVG design with Web execution deferred. | Before evidence-based Wasm delivery/performance claims, collect same-run digest of bytes compiled and exact toolchain/build inputs. Match physical devices, browsers, cache state and candidate; record transfer, compilation, binding, cold first usable visual, warm remount and startup failures. |
| LM-2A-F02 · README distribution wording | **OPEN · LOW**. No architecture block. Required by Phase 2E closeout. | Reconcile the public README with the adopted Core and deferred Web execution/distribution policy, or use an Owner-approved equivalent clarification. |
| LM-2B-F01 · Zero-gap visual delta | **OPEN · LOW**. The Owner can accept zero logical gap during adoption. Historical Phase 1 rest artwork depicts gap 0.08. | Confirm production geometry and compare actual-size static and near-contact rendering before visual closure. Record Owner acceptance of the rest treatment. |
| LM-2B-F02 · Conformance verifier coverage gaps | **OPEN · MEDIUM. G5 FAIL**. Prior disposition permits deferral beyond architecture adoption to implementation-conformance qualification. Blocks conformance sign-off and sole reliance on the old fixture verifier. | Independent candidate oracle must reject all four known escapes below and exercise hard proposal.2 predicates, category validation and agreed positive fixtures. Preserve the 103 historical vectors and replay as fixture evidence. |
| LM-2C-F01 · Physical-browser near-contact quality | **OPEN · MEDIUM**. No block for adopting the proposed SVG path. Blocks production SVG visual sign-off and supported small-size claims. | Native browser captures/animation at actual 24/48 px and card sizes, CSS sizes/DPR and backgrounds recorded, independent visibility oracle with qualified edge band, contact/approach/departure/contrast/AA/recognition review, and Owner acceptance of supported range. |

The four known escapes are drift of an exact-zero playback endpoint, drift of an equal-endpoint vector component, an in-range corrupted center passing the old guard, and a point one ULP outside its output domain. Exact identities, common h and ρ, signs, endpoints, bounds, disjoint interiors/contact/extent and error categories must be verified under proposal.2 before distance on an independent production candidate. Neither the historical verifier nor this differential audit supplies that sign-off.
