# Phase 4A-R1 · Ordinary evaluator input validation

**Author readiness for independent Phase 4A-R2 review.** The ordinary Rust/Wasm binding and the experimental TypeScript evaluator now return `invalid-input` for the two independent findings. The original audit probe and the expanded browser regression pass on the revised candidate. Independent dispositions for LM-4AQ-F01 and LM-4AQ-F02 are pending. [Browser transcript](browser.log) · [Handover](handover.md)

## Fixed inputs

| Item | Verified identity |
| --- | --- |
| Repository and Draft | `YT-TechDev/loadometry` · GitHub ID `1485638285` · PR #4 |
| Fixed main and tree | `70bb81e0f57e221966ea4a543c5e2c315b621a03` · `31e59d400da75af572dad0ef893b3484f9854551` |
| Previous candidate and tree | `1f477415c3dea6b53a4a22cb2c5df74ef2273cd3` · `89e7fa38a5b6e33f1c24519ab8b0b168084e6f27` |
| `Loadometry-Phase-4A-Q.zip` SHA-256 | `7eb60001a586832e9c2be69bed153f63c240c2895a39973186c19552aa95f7ed` |
| Archive `SHA256SUMS.txt` SHA-256 | `09de940714a1132ec35328b27be55bb09fdc8a4b23a5ac7b0291b9a4f3f1c964` |

All 21 archive entries passed their manifest. The Phase 3A-R1, Phase 3B and Phase 4A manifests also passed. The original attachment and its extracted probe retained their audit bytes. The Draft PR records the revised commit, tree and actual CI results. [Preflight](preflight.log)

## Findings and original reproduction

The verified archive script `scripts/browser-boundaries.mjs` exited 1 before remediation with the same nine discrepancies as the independent audit. Its timed cases default to `h=0.5, g=0.75, D=3, curve="Linear"`. Where the audit supplies a different duration, it supplies that value in both `Motion.duration` and the timed sample. [Original replay](audit-before.json) · [Revised replay](audit-after.json)

| Audit case | Input | Previous Rust/Wasm | Previous TypeScript | Revised both |
| --- | --- | --- | --- | --- |
| `negativeTick` | `t=-1` | `invalid-input` | `invalid-input` | `invalid-input` |
| `firstOutOfRangeTick` | `t=Number.MAX_SAFE_INTEGER+1` | `invalid-input` | `invalid-input` | `invalid-input` |
| `fractionalTick` | `t=0.5` | `RangeError` | `RangeError` | `invalid-input` |
| `fractionalDuration` | `t=0, D=2.5` | `RangeError` | `RangeError` | `invalid-input` |
| `nonFiniteTick` | `t=Infinity` | `RangeError` | `RangeError` | `invalid-input` |
| `wideInvalidTick` | `t=2 ** 64` | Success, common magnitude 0.5 | `invalid-input` | `invalid-input` |
| `wideInvalidDuration` | `t=0, D=2 ** 64 + 4096` | Success, common magnitude 0.5 | `invalid-input` | `invalid-input` |
| `unknownCurve` | `t=1, D=3, curve="Unknown"` | Success, common magnitude 0.6875 | `invalid-input` | `invalid-input` |

**LM-4AQ-F01.** The previous binding called `BigInt` before numeric validation. Fractions and infinity threw, while the Wasm boundary narrowed large integers to the low 64 bits. The two wide cases reached Rust as `t=0` and `D=4096`, respectively. The previous curve mapping sent every value other than `Linear` to sine. The revised binding checks numeric time, geometry, phase and easing before conversion or dispatch. Its ordinary `run` path shares those checks with `evaluate`. Recognized curves use their existing codes. The instrumented binding confirmed that all 39 invalid inputs stop before either Wasm export, and that a runtime trap still propagates.

**LM-4AQ-F02.** The previous wrapper reached `BigInt` before the existing TypeScript mathematical validation. The wrapper translated `MathError`, so a JavaScript conversion exception escaped. The revised wrapper checks the same numeric time domain before `BigInt`. Existing TypeScript phase, geometry and easing validation remains authoritative for those inputs. Its exact BigInt ping-pong reduction and typed mathematical error handling are preserved. A probe verified that an unrelated runtime exception still propagates.

Both wrappers take timed `t` and `D` from the selected sample. `Motion.duration` remains the Host configuration used to form a timed sample. The ordinary direct path consumes `p ∈ [0,1]` as specified by M-PHASE. Its private parameter type makes that existing runtime domain explicit while the Host's static sample still has literal `p=0`. These choices use M-DOM, M-NUM, M-TIME, M-EVAL, M-FAIL and H-02 without a new duration consistency policy. The frozen runner's Python codec screened unrepresentable arguments and dispatched through lower-level operations, which explains why its passes coexisted with the former callable defects. [Math specification](../../mathematical-motion-semantics.md) · [Host evaluation boundary](../../host-rendering-semantics.md#1-authority-and-data-flow)

## Observed validation

| Check | Revised outcome |
| --- | --- |
| Original Chromium probe | Exit 0 and zero findings. The exact maximum-tick and retained-pose controls and dense/sparse browser Host traces reproduced. |
| Expanded direct evaluator tests | Each backend passed 39 invalid-input cases and 15 exact eight-cube poses. Checks cover numeric and nonnumeric time, wide integers, direct phase, geometry, easing, recovery after rejection and sample duration authority. Separate controls observed positive zero and propagation of unexpected failures. |
| Host and resources | 36 deterministic tests passed, including T1–T8, R1–R8 and 1,000 controlled lifecycle cycles. All 666 acquisitions were released with zero outstanding obligations. Chromium's marker fixture passed. Its visibility test uses controlled state/event delivery. |
| Browser mathematical replay | Each backend passed 523 requests, with 393 successes, 120 invalid inputs, 10 internal invariants and 191 repeated-input groups. There were zero success rejections, category errors or unresolved oracle decisions. Each replay dispatched 487 typed requests in Chromium and screened 36 before dispatch. Both supplemental decimal-tick tests passed. |
| Native Rust | Formatting, Clippy, default/conformance test suites in debug and release, the frozen self-check, and both native wire/candidate replays passed. Both Phase 4A Rust regressions passed with conformance in both profiles. LM-3C-F01 also passed in both default profiles. |
| Web toolchain | Locked npm installation, TypeScript checking, Biome lint/format check and ES2022 emission passed. |

Local runs used Node.js 24.22.3, npm 11.19.1, TypeScript 5.9.3, Biome 2.4.9, Playwright 1.58.2, Rust/Cargo 1.88.0, CPython 3.12.14 and headless Chromium 156.0.8078.79 on Debian 13 x86-64. CI runs the direct regression with its existing browser job. [Host log](host.log) · [Browser log](browser.log) · [Native log](native.log)

## Artifact changes

JavaScript sizes below are raw TypeScript-emitted module bytes. The shared guard is one additional module in either execution graph. [Artifact sizes and full SHA-256 values](artifacts.log)

| Artifact | Previous bytes | Revised bytes |
| --- | ---: | ---: |
| `wasm.js` | 3,139 | 3,890 |
| `typescript.js` | 4,148 | 4,491 |
| `pose-input.js` | — | 208 |
| Ordinary Wasm | 11,803 | 11,803 |
| Conformance-only Wasm on this checkout | 47,405 | 47,405 |

The ordinary ArrayBuffer passed to Chromium compilation retained SHA-256 `867f4ada6d0375e39273066a11ab5595401684fd61043ecda621fdc8bf535683` and exports `memory`, `output_ptr`, `phase`, `timed`, `__data_end` and `__heap_base`. The local conformance-only compilation digest was `fb94eaaae47e37573b871aa971922a2c8da2470224c49326b883cf97ddd1ad47`. Its checkout-path sensitivity was independently explained in the verified audit. Phase 4A performance measurements remain historical. R1 records sizes and digests only.

## Dispositions

G5a remains historical PASS. G5b and native Rust Core G5c remain independent PASS for their qualified identities. LM-3C-F01 and LM-3C-F02 remain RESOLVED. The previous Host foundation GO covers the audited Host and marker. The revised ordinary evaluator results are author evidence for Phase 4A-R2. LM-2A-F01 remains OPEN for physical-device cold-start evidence. Final Wasm distribution is DEFERRED. Experimental TypeScript remains a comparison path. PR #4 integration and Phase 4B entry require independent qualification and Owner approval. Production and release remain NOT QUALIFIED.
