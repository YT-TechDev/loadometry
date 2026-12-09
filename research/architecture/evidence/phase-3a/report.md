# Phase 3A mathematical conformance foundation

**Author readiness · READY for Phase 3A-Q.** The fixed candidate is identified by the Draft PR head and tree. The evidence below records bounded author self-verification.

| Gate | Disposition |
| --- | --- |
| G5a · Fixture Reproduction | Historical PASS for the 103 proposal.1 vectors. All eight historical files match their pinned bytes. Phase 3A legacy replay status is NOT RUN. |
| G5b · Verifier Qualification | FAIL / OPEN. The replacement candidate is ready for independent qualification. AC-6 acceptance and finding LM-2B-F02 remain open. |
| G5c · Implementation Conformance | NOT RUN. |
| Production and release | NOT QUALIFIED. Phase 3B requires independent G5b PASS and separate Owner authorization. |

## Provenance

Repository `YT-TechDev/loadometry`, ID `1485638285`. The verified main commit is `bca3260ce2fb36367c05ae9c359d6f708681baa5`, tree `d7a838fee57f84dcf52d68bbefa09a5a3b7324c6`. GitHub reports PR #1 merged at that commit. The branch is `test/mathematical-conformance-foundation`.

The installed `LM-MATH-0.1-proposal.2` SHA-256 is `c9a9d6d505a2413c1b604e34c34524d85cf1435bec4e08b78f8803f9dc33e89f`. The recorded audited-source identity is `efa7fa6dc422287d899d5833ddbcebf7f32117b467f30baa69a6dd259be7539b`. That source identity was checked against the installed specification, provenance and R2 records. The installed specification and legacy files were hashed directly. [Baseline commit](https://github.com/YT-TechDev/loadometry/commit/bca3260ce2fb36367c05ae9c359d6f708681baa5) · [PR #1](https://github.com/YT-TechDev/loadometry/pull/1) · [Source provenance](../README.md)

## Acceptance contract

| Contract | Author disposition |
| --- | --- |
| AC-1 | Implemented `loadometry-math/1` for all nine test operations. Strict JSON, separate protocol and transport failures, bounded invocation and an external reference passed. |
| AC-2 | Implemented integer and rational reference operations, exact dyadic RN/RU, adaptive rational sine enclosures and single-rounding timed composition. All 13 M IDs are traced to execution, proof or scope inspection. The run produced zero unresolved oracle cases. |
| AC-3 | Verified 261 distinct proposal.2 fixtures. The external reference succeeded for 196, returned `invalid-input` for 60 and `internal-invariant` for five. Zero false rejections or category errors. The reversed repeat yields 522 total evaluations. The 103 legacy entries map to 84 applicable and 19 revised cases with zero inapplicable. |
| AC-4 | Detected 45 of 45 declared non-equivalent mutations at their expected stages and categories. All four admissible output variants passed. Detection claims apply to this finite suite. |
| AC-5 | Checked hard predicates on actual candidate responses before distance. The F01 overlap and the G06 within-tolerance asymmetry were both rejected by exact common magnitude. Legitimate rounded contact and all declared separated cases passed. |
| AC-6 | Handover ready. Independent acceptance is pending Phase 3A-Q. |
| AC-7 | Pinned the specification, toolkit, corpus, mapping, controls and raw outcomes. Verified deterministic corpus and result reproduction with the recorded runtime. |
| AC-8 | Changed paths are confined to the mathematical toolkit and new Phase 3A evidence. The Draft PR is the Phase 3A delivery boundary. |

[Protocol and proof](../../../../tools/conformance/math/README.md) · [Coverage and R2 cases](coverage.md) · [Raw results](verification.log) · [Validation transcript](validation.log) · [SHA-256 manifest](SHA256SUMS)

## Historical escapes

| Escape | Mutation | Actual rejection |
| --- | --- | --- |
| Exact playback origin p=0 changed to 2^-52 | K01 | `hard/play-exact` |
| Equal vector component 4 changed to 4+2^-50 | K02 | `hard/lerp-exact` |
| In-range Y sign corruption on +++ | K03 | `hard/pose-sign` |
| Point coordinate 6 changed to nextUp(6) | K04 | `hard/point-domain` |

The success-guard control for the third escape also returned `internal-invariant` when the corrupted pose was injected. R2 RN/RU anchors matched all nine numerical pairs. The 54 Linear configurations and the exact box checks of all 28 pairs per selected pose passed. [Raw results](verification.log)

## Evidence limits

Author verification ran with CPython 3.12.14 on the recorded POSIX environment. The source parses at the Python 3.10 language level. Execution on other Python versions or platforms remains unverified. The interval oracle withholds a verdict if its precision limit cannot determine a rounding result. The tests exercise output-visible behavior, including explicit injection. Inspection of private arithmetic and implementation-specific invariants belongs to qualification of the relevant implementation. The accepted semantics required no amendment during author verification. [Qualification obligations](handover.md)
