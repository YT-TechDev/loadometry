# Findings disposition

## New architecture findings

| Finding | Severity | R1 disposition | Independent check |
| --- | --- | --- | --- |
| LM-2D-F01 | MEDIUM | REMEDIATED — PENDING INDEPENDENT QUALIFICATION | Verify exact pose predicates, maximum RN/RU, signed painter and separate presentation boundary. |
| LM-2D-F02 | MEDIUM | REMEDIATED — PENDING INDEPENDENT QUALIFICATION | Verify R1–R8, commit-side boundaries, stale tokens, detachment-before-cleanup and release-after-last-use. |
| LM-2D-F03 | MEDIUM | REMEDIATED — PENDING INDEPENDENT QUALIFICATION | Reproduce T1 contradiction and verify exact T1–T8 outcomes and integer range checks. |

## Previous findings

| Finding | Severity | Disposition and required evidence |
| --- | --- | --- |
| LM-2A-F01 | MEDIUM | OPEN. Require same-run Wasm byte provenance and physical cold-start measurements before evidence-based Wasm delivery/performance claims. |
| LM-2A-F02 | LOW | OPEN. Reconcile public README distribution wording with the adopted policy before any authorized integration closeout. |
| LM-2B-F01 | LOW | OPEN. Phase 1 uses a 0.08 rest gap. Zero-gap intent awaits Owner adoption and the visual delta awaits physical comparison at actual sizes. |
| LM-2B-F02 | MEDIUM | OPEN. G5 FAIL remains deferred to implementation-conformance qualification under the Phase 2D disposition. |
| LM-2C-F01 | MEDIUM | OPEN. Require physical native-browser near-contact review, image/visibility oracle, size/DPR records and supported-size decision. |

The candidate conformance gate must reject four known escapes independently of the supplementary calculations:

1. Approximate acceptance of an incorrect exact-zero playback endpoint.
2. Approximate acceptance of drift in an equal-endpoint vector component.
3. Acceptance of an in-range corrupted center by the candidate guard.
4. Acceptance of a point exceeding its output domain by one ULP.

It must also enforce the proposal.2 M-POSE spatial predicates, retain positive fixtures and check failure categories. The original corpus (103 vectors, LM-MATH-0.1-proposal.1) and verifier retain fixture-reproduction status and original identity. Their historical replay does not change G5 or qualify production Core.

Formal adoption is pending independent Phase 2D-R2 qualification and Human Owner approval. Phase 2E and Phase 3 are unauthorized. Production and release are NOT QUALIFIED. Q01–Q22 remain NOT RUN.
