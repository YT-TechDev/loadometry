# Mathematical requirement coverage

The frozen verifier checks hard predicates before distance and history comparisons. The table identifies direct Rust tests by exact name or shared prefix. The adapter's additional wire tests exercise representations and classifications at the frozen protocol boundary.

| Requirement | Author disposition | Direct Rust evidence | External evidence |
| --- | --- | --- | --- |
| M-SPACE | Implemented | `phase_pose_has_all_identities_and_one_exact_center_magnitude`, `point_scales_then_translates_and_preserves_exact_identities` | Signed XYZ geometry and worked examples |
| M-DOM | Implemented | `input_domains_are_closed_and_finite`, `phase_pose_rejects_invalid_arguments_even_at_rest`, `point_validates_entire_triples_and_scale` | Boundary and adjacent-value grids, wrong shapes and types |
| M-NUM | Implemented | `zeros_are_canonical_and_subnormals_are_preserved`, `lerp_preserves_endpoints_and_handles_cancellation_within_hull` | Binary64, subnormal, conversion and signed-zero fixtures |
| M-POINT | Implemented | Both `point_` tests, `invalid_outputs_are_invariant_failures` | Transform order, exact identities, output range |
| M-POSE | Implemented | `pose_admission_checks_the_exact_geometry`, all `phase_pose_` tests | Regular and injected poses, RN bounds and contact |
| M-TIME | Implemented | `play_validates_closed_integer_domains` | Integer, fractional, over-limit and wide decimal ticks |
| M-PLAY | Implemented | All `play_` tests | Exact boundaries, wide quotient, schedules and shared probe |
| M-PHASE | Implemented | All `phase_pose_` tests | Direct phases independent of playback |
| M-EASE | Implemented | Both `ease_` tests | Unit limits, sine anchors and interior comparisons |
| M-LERP | Implemented | Both `lerp_` tests and the `vlerp_` test | Cancellation, hull, exact endpoints and equal coordinates |
| M-EVAL | Implemented | Both `timed_pose_` tests | Direct and timed composition, repeated and reordered evaluations |
| M-FAIL | Implemented | `invalid_outputs_are_invariant_failures`, `pose_admission_checks_the_exact_geometry`, `timed_pose_is_atomic_on_error_and_validates_unused_arguments` | Invalid and injected failure categories. The specification makes unrepresentable-result unreachable. |
| M-CMP | Author-verified | `pose_admission_checks_the_exact_geometry` and the end-to-end assertion in `timed_pose_matches_folded_direct_phase_through_reorders_and_seeks` | Hard predicates, one end-to-end budget and history comparisons in both profiles |

See [RED/GREEN](tdd.log), [Rust validation](validation.log), [debug candidate](candidate-debug.log) and [release candidate](candidate-release.log).
