# Synchronous camera fault and lifecycle rules (F03)

**Accepted design under ADR-0011; implementation not yet qualified.** Applies only to the three new operations; all legacy public API 5A methods, exceptions and failure vocabulary remain unchanged. The following rows are checked in order where applicable. Each result denotes the synchronous public result of that call. A proposal commits only in the applicable M3 row or a successful hold. True/null/false never certify presentation.

| Condition | transitionCamera | holdCamera | getCameraPose | Postcondition class |
| --- | --- | --- | --- | --- |
| Terminal at entry (destroyed/revoked) | throw destroyed | throw destroyed | throw destroyed | T |
| Live Block | throw unsupported-config | throw unsupported-config | throw unsupported-config | P |
| Invalid command admitted before activation check or clock read | throw invalid-config | n/a | n/a | P |
| Hidden or failed, spatial | false | null | detached configured pose; no clock or Wasm | P |
| Generation/revision superseded before decision, including during observed failure | false | null | throw evaluation (stale read) | S |
| Current generation: monotonic sample regresses, is nonfinite, or sampling throws | throw clock | throw clock | throw clock | R |
| Current generation: Timeline.tick overflow | throw clock | throw clock | throw clock | R |
| Current generation: actual pose evaluator rejects/throws | throw evaluation | throw evaluation | throw evaluation | R |
| Current generation: invalid private ABI reply (layout/size/tag/nonfinite/domain) | throw evaluation | throw evaluation | throw evaluation | R |
| New segment deadline unrepresentable, with valid clock/sample | throw clock | n/a | n/a | P |
| Successful active/pending/suspended transaction | M3; true | exact sampled pose, detached; clear segment | detached sample; no new wake/invalidation | A |

- **T:** terminal already withdrew and canceled through Host. No commit, no rescheduling, no new diagnostic, no command or retry eligibility. Legacy terminal reads, hide and destroy remain legal.
- **P:** rejection or inactive result does not change lifecycle, withdraw existing visual, cancel pending frames, replace a segment, add diagnostics, or call cleanup. Deadline rejection may have sampled the clock but has no intent/revision effect. A live generation can accept the next valid operation; a hidden/failed one needs explicit show to start/retry from configuration. No hidden command is queued.
- **S:** discard old computed result, prepared intent or fault. No commit, no retirement, no cleanup or diagnostics attributable to this operation; do not cancel or change newer work. It is legal to make a new call against the latest state; no implicit replay. Supersession is assessed before interpreting the old sample/fault; destruction at call entry keeps precedence, while destruction mid-operation counts as supersession.
- **R:** no proposal commits. If current at the decision point, enter the existing Host failed path for that generation, mark old wake/staging identities stale, withdraw owned visual synchronously and retire old segment, timers, frame, observer, session and ledger with existing cleanup/error attribution. Map reader/tick to Host clock and pose/ABI to evaluation/binding; publish only sanitized existing error codes. Host failure/cleanup diagnostic belongs to that activation, never the next. Withdraw and drain using existing best-effort cleanup, including its residual-resource diagnostics if the platform itself fails. If cleanup reenters and starts a newer generation, that intent wins; synchronous throw still describes the old fault. A still-failed handle uses the hidden/failed row and explicit show starts a fresh generation; do not retry automatically. Retain declarative config.
- **A:** active mutations retain generation and cursor anchors. Invalidate obsolete staging only on a committed effective change; normal eligible redraw only. A successful pose read may regulate the existing clock guard but does not mutate intent, schedule or publish. The read-only promise has the explicit **R** exception. A future async frame fault uses existing Host failure behavior; it is not retroactively thrown to an earlier caller.

For all guarded operations: capture generation/revision, validate ownership before committing or failing current intent, and recheck after each clock/evaluator call and before acting on its result or exception. Pending at tick zero, held and completed poses need no helper evaluation (and before first submission no elapsed clock read); after establishment take the guarded tick as needed for M3/hold/read. This matrix does not mandate evaluating an interior sample for an immediate or identical scheduled request. New synchronous clock/evaluation exceptions and return values are a scoped accepted design addition to Public API 5A Handle operations/Errors, not a new interpretation of legacy calls.
