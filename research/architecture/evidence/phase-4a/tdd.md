# Test-driven Host evidence

| Slice | Observed RED | Observed GREEN |
| --- | --- | --- |
| A/B · monotonic clock and pause | Four assertions failed on the initial clock: the committed origin stayed at zero elapsed, invalid readings and overflow did not throw, and paused held ticks stayed zero. | Implemented committed origin, monotonic readings and checked tick conversion. All four passed in the next run. |
| B–H · Host behavior | After the clock passed, seven Host tests failed on missing submissions, token/timer ownership, initialization and diagnostic results in the initial Host. The initial integration REDs mostly establish prerequisite behavior. | The first integration run passed six of those seven. T1 still failed at the exact turn because its evaluator double supplied the rest pose. The double was corrected to supply the exact cap at a turn. Host admission stayed enforced. |
| G · failed intent | After a mathematical fault, a duplicate show returned a new request and would reinitialize. The targeted test failed on request identity. | The failed receipt is retained without resource ownership until withdrawal or explicit replacement. The targeted case passed with the complete suite. |

RED runs reached runtime assertions. The final deterministic suite added the remaining T1–T8, R1–R8, late ownership, partial write and 1,000-cycle assertions. Browser conformance and actual DOM checks ran independently.

[TDD excerpts](tdd.log) · [Final deterministic transcript](host.log) · [Coverage](coverage.md)
