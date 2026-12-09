# Host requirement and qualification evidence

The scope below is author evidence for LM-HOST-0.1-proposal.2. Deterministic tests operate through the private Host with injected clocks, wakeups and resources. Chromium evidence uses a test-only decorative marker. Each Q row names the coverage exercised and the disposition of the complete case. [Deterministic transcript](host.log) · [Browser transcript](browser.log) · [Adopted plan](../../host-rendering-qualification-plan.md)

## H requirement coverage

| Requirement | Phase 4A evidence | Remaining |
| --- | --- | --- |
| H-01 | Q10/Q11/R4 and browser withdrawal prove immediate removal and caller-owned result/status. | Full app-control and assistive-technology integration. |
| H-02 | Frozen verifier on both browser paths. Q07/Q16/Q19 exercise safe ticks, owned immutable snapshots, exact identity and error propagation at the Host boundary. | Review the private boundary and qualify any future public format separately. |
| H-03 | Browser slot is HTML and local. Vertical writing mode, fractional content box, padding, border, outer transform, unchanged rect and focus were checked. Q13 exercises removal. | Complete placement/browser matrix and production surface. |
| H-04 | Q13/Q17/Q19 and browser resize and display:none exercise positive, zero and invalid sizes and coalesced static redraw. | Production fit, clip and allocation. DPR-only changes do not affect this marker. |
| H-05 | Deferred renderer view and tones. | Complete orthographic projection and visual qualification. |
| H-06 | Deferred renderer fit. | Check the outward extent, projected error and ink containment. |
| H-07 | Evaluators preserve hard pose identities and exact logical contact. | Actual Unified/separated topology, depth order, seams and pixels. |
| H-08 | Private detached initialization, preparation and primitive commit through the stub. Q20 injects capability and partial write failures. | Production renderer and its attached write boundary. |
| H-09 | T1–T8, Q06/Q07, regression of static origin and precommit invalidation. | Browser and device clock characterization at the supported configurations. |
| H-10 | Q06/Q09, R2/R6/R8 exercise exact owned tokens, late sampling, duplicate times, one coalesced wake and local fault isolation. | Full application responsiveness trial. |
| H-11 | Q08/T1–T8 and Q17 exercise pause, suppression and restoration. Chromium verifies browser listener integration. | Cross-browser tab and display-state behavior. |
| H-12 | Q10/Q11/Q14 cover delay, bounded long timers, eligibility, idempotence and explicit replacement. | Full production integration. |
| H-13 | R1/R2/R5/R6/R8 and Q20 check freshness, private staging, one open attempt, refusal of callback staging, and detachment on partial write. | Inspect and qualify native SVG publication in Phases 4B and 4C. |
| H-14 | R3–R7 and Q11/Q13/Q14/Q16 exercise exact cancel/detach/unsubscribe order, late acquisition, synchronous use fences and continued cleanup after one failure. | Full resource counts and dependencies of the eventual renderer. |
| H-15 | Q17 and Chromium check initial preference, reduce/restore and decorative marker attributes, app focus, name and status. | Forced colors, meaningful small-size shape, speech, pointer and keyboard matrix. |
| H-16 | Q19/Q20 and R7 exercise host, binding, math, initialization, presentation and cleanup categories. Explicit replacement is required to retry live failed intent. | Production resize/render failures and recovery evidence if that policy is adopted. |
| H-17 | Q09/Q14/Q15 keep registrations local at 1/8/32 slots. Static/inactive work stops and settled resource counts return to baseline. | Product memory, GC, input responsiveness and physical performance. |

## Q01–Q22

| Case | Evidence exercised | Complete case |
| --- | --- | --- |
| Q01 | Chromium marker in a button and sibling box. Fractional content size and vertical axes observed. | NOT RUN · full placement, visual fit and clip |
| Q02 | Both browser evaluators passed the frozen logical verifier. Binding rejects invalid logical input before preparation. | NOT RUN · projected coordinates, fit, ink and pixel coverage |
| Q03 | Frozen logical contact and hard-predicate cases exercised in both browser paths. | NOT RUN · topology and device-pixel ray oracle |
| Q04 | Deterministic zero/restore and static redraw. Chromium ResizeObserver and display:none round trip. | NOT RUN · remaining dimensions, DPR/zoom and clip/profile behavior |
| Q05 | No visual treatment experiment. | NOT RUN |
| Q06 | Dense/sparse and late injected wakes check exact sample ticks. Frozen browser verifier separately observes playback and pose. | Partial · full integrated trace remains for review |
| Q07 | Exact quantization and overflow boundaries, nonfinite and backward readings. Both browser transports exercise maximum tick and `D=3`. | Partial · integrated fallible browser clock qualification pending |
| Q08 | Exact T1–T8 tick/direct-sample sequence, gates before first commit and explicit pause versus suppression. | Partial · injected Host traces and separate evaluator evidence |
| Q09 | Independent durations and exact per-instance dispatch in deterministic tests. | Partial · full interactive browser scheduling |
| Q10 | Early and overdue delay, manual stale timer, staged long delay and active-state retirement. | Partial · deterministic Host evidence |
| Q11 | Replacement publishes before late acquisition settles. Old handle and rejection preserve current ownership. | Partial · deterministic Host evidence |
| Q12 | R1/R3–R6/R8 and exact token tests. | Partial · production commit path pending |
| Q13 | Deterministic removal in each checked state. Actual Chromium removal and immediate detach. | Partial · remaining browser cases and configurations |
| Q14 | 1,000 controlled cycles. 666 exact acquisitions/releases. Zero outstanding owned obligations after settlement. | Partial · GC and real renderer allocations remain unobserved |
| Q15 | Deterministic isolation and workload fixtures at 1/8/32. Browser sibling detach and caller status observation. | Partial · interactive input, scrolling and text-only baseline |
| Q16 | Nested evaluation overwrites a borrowed buffer without affecting the already-owned pose. Late acquisition remains separately attributable. | Partial · deterministic transport and ownership evidence |
| Q17 | R2 and T1/T4/T7/T8. Unknown preference is static. Chromium exercises media-query changes. | Partial · wider browser and accessibility coverage |
| Q18 | Chromium checks marker attributes, focus, caller name and status preservation. | NOT RUN · actual AT, keyboard/pointer and forced-color matrix |
| Q19 | Invalid config and dimensions, binding and typed math failures, with no implicit retry. | Partial · deterministic integration evidence |
| Q20 | Partial init, injected write failure, retired use and deferred release faults. | Partial · actual SVG write boundary, graphics resources and failure tests |
| Q21 | Exact logical centers in browser conformance. | NOT RUN · actual display conversion, contact and occlusion negative controls |
| Q22 | Five bounded paired trials with a nonvisual marker, three instance counts and same-run Wasm provenance. | NOT RUN · full campaign, physical inputs/rendering and budgets pending |

## Reentry and resource ownership

| Trace | Checked result |
| --- | --- |
| R1 | Preparing 160 px then observing different size invalidated staging, including when signals changed away and back. Earlier complete submission remained while drawable. |
| R2 | Reduced motion revoked the pending moving attempt. The next wake submitted direct p=0. The static commit established origin only in the run without a prior commit. |
| R3 | Destroy detached synchronously. Idle X released before resize unwound. Protected A released at its last use, once. |
| R4 | Withdrawal inside preparation removed the earlier attached root before the call returned. No extra commit or wake. |
| R5 | Replacement acquired its own session during old preparation and committed on a later wake. Old resources remained separately attributed. |
| R6 | A deliberately delivered obsolete callback could neither consume nor replace the current exact token. |
| R7 | The old release failure on A was recorded against the old receipt. X released after its own last permitted use. B kept its root and independent release obligations. |
| R8 | Nested size and theme changes produced one latest redraw at 96 × 96 with the new theme. No intermediate submission. |

Ledger entries reserve an acquisition before creation. A lease protects synchronous use through unwind. Pending async acquisitions retain just their settlement obligation. The final release is claimed before invoking cleanup, and failures leave native release uncertain while independent obligations still settle. Acquisitions with coupled finalization can use a single lease and a release function that orders their cleanup. The test-only browser surface has no renderer-held DOM references or additional graphics resources. [Order and count observations](host.log) · [R1–R8 contract](../phase-2d-r1/evidence/reentry-traces.md)
