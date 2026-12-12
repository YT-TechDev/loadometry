# Phase 8E-5-R1 finding resolution

**Proposed.** Independent 8E-5 verdict remains historical **REVISE** on `75a8a9b1846113e862e0d4d9fa5901d9a7d4b7b2` / tree `c2700a471c3e03c2bd74d8494fc7a5a00f117794`; fixed main `d4f254e5d40c31e52bc2045014f2dba4d105af4e` / tree `d2aa3e96bffa8d90dc3e5c32037603dd797eb726`. Retained audit inputs in the Owner's Library, unchanged: LOADOMETRY-8E-5-Q-JA.md SHA-256 `12445a8703ae257901156199a64e634efbc986d1d73009e4594e1ae3820d51a7`; LOADOMETRY-8E-5-Q.zip SHA-256 `0b7acc7deb6b56aec0f9aec932628c05b2c69e6274cdba466933aa0c514eaa42`. ZIP entries and internal SHA256SUMS verified, report bytes identical; only relevant data inspected, no archived scripts executed.

| Finding | Proposed response | Differential check |
| --- | --- | --- |
| F01 | [M1](camera-lifecycle.md) fixes binary64 operation order, one canonical origin, scalar reuse and admission boundary | Both audit cuts below, non-idempotent readmission, sign control, D2 configured-origin basis |
| F02 | [M3](camera-lifecycle.md#m3-transition-priority-first-applicable-row) separates scheduled-repeat, immediate, current/hold and real retarget | Later samples and deadline controls below; no periodic/object cursor changes |
| F03 | [Fault matrix](command-faults.md) distinguishes proposal, current runtime and stale outcomes | Adverse state/cleanup/retry cases below; real Host bindings remain implementation gates |
| F04 | [Additive factory](api-dx.md), common optional config leaf; original shape/type remains structurally compatible | [Positive/negative fixture](r1-types.fixture.ts) both exact-optional phases and NodeNext/Bundler |
| F05 | [Redraw cost](appearance.md#f05-redraw-cost) is incremental against equivalent normal redraw, no geometry cache | Count model by eligibility, change and restore; real evaluator counters remain pending |
| F06 | [Fixed analysis protocol](performance-protocol.md) | Audit 100-frame control, exact bound equality/inconclusive/fail controls |

## F01 fixed branch fixtures

Use a=(0.5,0.5,0.5,0.5) for both. Supply the raw b tuples below to admission. Check the branch and selected pre-normalization scalar exactly, compare the canonical representative at linear halfway within M1 tolerance, and compare the other order as a deliberately wrong implementation (sign-invariant midpoint distance approximately √2).

| Raw target XYZW | Represented d / selected sign | Expected midpoint XYZW (rounded here) | Wrong x,z,y,w result |
| --- | --- | --- | --- |
| (1,−2⁻⁵⁶,−1,0) | +0 / keep: local X positive | (0.853553390593274,0.353553390593274,−0.146446609406726,0.353553390593274) | negative scalar, opposite arc |
| (1,2⁻⁵⁶,−1,−2⁻⁵⁶) | +4.906538933386797e−18 / keep: positive scalar despite negative local X | (−0.146446609406726,0.353553390593274,0.853553390593274,0.353553390593274) | zero scalar, local negative X selects opposite arc |

For input (0.8037537107803467,−0.0697708767564984,0.45171704242802746,0.7569547494789017) changing sign gives identical C(N); repeating admission of raw bits is stable. Re-admission of the first output changes y from −0.05838788333076059 to −0.05838788333076058. Internal endpoint transfer must preserve the first bits. The detached value is still valid external input but may no longer be an exact scheduled duplicate.

## F02–F05 adverse references

- Linear scalar reference: X 0→180° and zoom .25→1 over 600 ms. At 300 ms the pose is (90°,.625). Repeating the same scheduled target/timing leaves 450 ms at (135°,.8125) and 600 at (180°,1). Instead using D=0 at the sampled pose, or a finite request whose **admitted tuple** equals that complete sample, holds (90°,.625) at both later times. Fixture uses an exact matching admitted tuple, not an assumed bit-equal rounded Euler angle. At 300 ms, retarget to old 180° orientation with zoom .75 over 600 ms: at 600 ms (135°,.6875); changing only zoom with *sampled* 90° gives (90°,.6875). If paused at 300 ms these start at the same tick and only advance after resume. Same-tick immediate edit changes the next finite origin; same-tick finite edit alone does not.
- Deadline: MAX−999 µs rejects a genuinely new 1 ms segment; identical unfinished request leaves an already representable deadline intact. An exact target hold, immediate command or reduced snap at MAX bypasses a new deadline check. A finished segment is never the unfinished-repeat case. Reduced on receipt cancels rather than defers; an equal configure during full preference keeps the original deadline. Independent tracks remain unchanged by these commands.
- F03 synthetic state observations to require: invalid proposal at regressed clock reads no clock and preserves output, wake and segment; unrepresentable new deadline preserves active state; actual sampled regression or Timeline overflow throws clock and withdraws in the same call; malformed ABI and evaluator errors throw evaluation with same failure disposition. Inject both faults during a revision or generation replacement: mutators return false/null, getter throws evaluation, no old cleanup or failure attributed to the newer work. Verify exact retry behavior, terminal overrides and post-failure configured pose. Real Host/DOM fault injection remains unrun.
- F05 one ordinary eligible redraw in each leg: absolute evaluator 1/1, incremental 0, no initialization; equivalent suspended leg gets 0/0 until drawable, then ordinarily 1/1. An extra geometry call or Wasm crossing with unchanged redraw opportunities must fail the differential gate, even if the palette write is visually correct. Compare removal and no-op separately.
