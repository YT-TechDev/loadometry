# Phase 3A-R1 targeted verifier remediation

**Author readiness · READY for Phase 3A-R2 independent differential review.** Both findings reproduced on the previous candidate and passed their revised author regressions. The Phase 3A-Q verdict remains FAIL / OPEN. PR integration and Phase 3B remain unauthorized.

| Pin | Value |
| --- | --- |
| Repository and Draft PR | `YT-TechDev/loadometry` (ID `1485638285`), PR #2 |
| Main SHA and tree | `bca3260ce2fb36367c05ae9c359d6f708681baa5` · `d7a838fee57f84dcf52d68bbefa09a5a3b7324c6` |
| Previous candidate SHA and tree | `38f995ac53d19d226691f9e03aa01bafe81541b9` · `e1f966d898812e0de22662cf9284db1f5e47fbee` |
| Revised candidate | Current HEAD and tree pinned in the Draft PR description |
| Protocol and specification | `loadometry-math/1` · `LM-MATH-0.1-proposal.2` |
| Installed specification SHA-256 | `c9a9d6d505a2413c1b604e34c34524d85cf1435bec4e08b78f8803f9dc33e89f` |
| Independent audit archive SHA-256 | `f4628130238542b16ec265453beaf5c23b5cb1506f76ed9061546ea7057a082c` |
| Independent archive manifest SHA-256 | `08a4fb41b5ab059b13e5fdc1af6e324995fd977ce68c970c3fd7413e9203351a` |

The ZIP had 18 safe regular members, valid CRCs and 17 matching manifest entries. The original adversarial script ran in a detached checkout under the supplied offline launcher before remediation. Its output matched the archive log byte-for-byte, including the script's expected defect records. [Draft PR #2](https://github.com/YT-TechDev/loadometry/pull/2) · [Previous replay](baseline-replay.log)

## Findings and observed external outcomes

### LM-3AQ-F01 · MEDIUM · History dependence

The previous external verifier checked each candidate value against the oracle independently. Reference-only equality checks detected variation only when exercising the bundled implementation. The revised external CLI groups actual conforming observations by operation and normalized semantic inputs. It compares extrema per component using one M-CMP budget, with the pairwise equivalence proved in the protocol documentation. Each exact identity is already fixed by the preceding individual validation. Pose magnitudes use the `+++` sign identity. Playback observations from `samples` and `play` share their exact tick and duration keys.

The corpus remains byte-identical. The qualification batch adds one standalone `play(t=13.0,D=7.0)` probe to connect the existing sample schedules to the ordinary playback operation. There are 522 corpus evaluations plus that probe, with 191 repeated-input groups on the reference run.

| Control | Original CLI | Revised CLI |
| --- | --- | --- |
| R1-H01 audited pose drift, `0x1.383c499904923p-1` to `0x1.383c499904a03p-1` | Exit 0, both accepted | Exit 1, `history/coordinate`. Difference `112·2^-52`. |
| R1-H02 audited sample drift, `0x1.2492492492462p-3` to `0x1.24924924924c2p-3` | Exit 0, both accepted | Exit 1, `history/unit`. Difference `12·2^-52`. |
| R1-H03 three observations | New control | Exit 1, `history/unit`. Each extreme is within budget of the first observation. The extreme pair exceeds that budget. |
| R1-H04 standalone play versus samples | New control | Exit 1, `history/unit`. Each operation's own observations are consistent. The shared tick exposes the discrepancy. |
| Reference, audited stable alternative, and in-budget repeated variation | Reference and stable alternative accepted in Phase 3A-Q | All three exit 0. The controls exercise a stable one-ULP radius, cube enumeration changes, repeated timed and direct poses, dense and sparse samples, and the inclusive unit limit on a shared tick. |

All 523 individual evaluations in each history-negative run passed the per-response checks. The failures arose from the subsequent repeatability comparison. [Protocol and proof](../../../../tools/conformance/math/README.md#repeatability) · [R1 raw controls](r1-controls.log)

### LM-3AQ-F02 · LOW · Wide-exponent decimal zero

The codec passed the full exponent to the host Decimal constructor, whose exponent range can reject a syntactically valid zero. It now recognizes a zero coefficient before constructing the full decimal and retains its sign. The existing JSON lexer and the 2,048-character limit govern the wire syntax.

For nonzero coefficients the codec removes exponent padding and bounds the exponent magnitude at 10,000. Even a 2,048-character coefficient has magnitude between `10^-2048` and `10^2048` when nonzero. Beyond this exponent bound the values remain either below binary64's nonzero rounding range or above its finite range, and outside the exact admitted tick set. The bounded Decimal retains nonzeroness for exact tick validation and retains its sign for binary64 conversion.

On the previous candidate, `0e9999999999999999999` failed as `protocol/json` in both the tick request and the q response. The supplied full-batch adapter exited 2. The revised tick and q succeed, and the supplied adapter exits 0. Negative-zero q is rejected as `hard/negative-zero`. Fractional and nonzero underflowing ticks remain `invalid-input`. Overflowing real results produce `hard/nonfinite`. Malformed number syntax and the over-limit token retain their framing categories. [R1 raw controls](r1-controls.log)

## Regression counts and limits

| Scope | Actual result |
| --- | --- |
| Original corpus | 261 unique fixtures, 522 ordered and reversed evaluations. The original 392 successes, 120 invalid-input and ten internal-invariant results passed. The added history probe gives 393 successes over 523 total evaluations. Zero false rejections, category errors or unresolved oracle outcomes. |
| Original mapping and archive | 103 mappings, 84 applicable and 19 revised. All eight historical files matched. Legacy evaluator replay remains NOT RUN. |
| Original negative and admissible controls | 45/45 expected rejection stages and categories, including K01–K04. Four admissible variants accepted, zero surviving declared mutants. |
| Original numerical, wire and transport controls | All nine R2 RN/RU cases and all original numerical, protocol and transport checks passed. |
| Added R1 checks | 47 checks. Four history negatives, three positive history CLI runs, one pairwise witness, one positive wide-output CLI run, 18 wire input, eight wire output and 12 framing checks. Zero false rejections or surviving R1 history mutants. |

The original Phase 3A evidence is pinned at the previous candidate and the independent ZIP retains its original identities. This revision's manifest binds the revised files and transcripts. Author execution used CPython 3.12.14 on Linux x86_64. Python 3.10 syntax parsed successfully. Other Python runtimes remain unverified. Batch observations exercise the supplied schedules and declared mutations. [Revised self-check](verification.log) · [Validation transcript](validation.log) · [R1 manifest](SHA256SUMS)

## Phase 3A-R2 handover

Verify the main baseline and the revised commit and tree in the Draft PR. Review the delta from the previous candidate before replaying the fixed suite. The R1 follow-up concerns external repeatability and bounded decimal decoding. The independent mathematical oracle, frozen corpus, legacy mapping and archived Phase 3A evidence are preserved at their original hashes.

From the revised repository root with `PHASE3AQ_AUDIT_DIR` set to the verified extracted archive:

```sh
audit_dir=$(cd "$PHASE3AQ_AUDIT_DIR" && pwd)
(cd "$audit_dir" && sha256sum -c SHA256SUMS.txt)
git rev-parse HEAD 'HEAD^{tree}'
git ls-remote origin refs/heads/main refs/heads/test/mathematical-conformance-foundation refs/pull/2/head
sha256sum -c docs/architecture/evidence/phase-3a-r1/SHA256SUMS
git diff --check 38f995ac53d19d226691f9e03aa01bafe81541b9 HEAD
git diff --name-status 38f995ac53d19d226691f9e03aa01bafe81541b9 HEAD
python3 -B "$audit_dir/scripts/offline.py" python3 -B tools/conformance/math/corpus.py
python3 -B "$audit_dir/scripts/offline.py" python3 -B tools/conformance/math/run.py selfcheck
python3 -B "$audit_dir/scripts/offline.py" python3 -B tools/conformance/math/run.py candidate -- python3 -B tools/conformance/math/reference_candidate.py
python3 -B "$audit_dir/scripts/offline.py" python3 -B tools/conformance/math/r1_regression.py --audit-dir "$audit_dir"
```

For the original defect reproduction, run the supplied `scripts/adversarial.py` on the previous pinned tree using `scripts/offline.py`. Use `r1_regression.py` for revised expectations. Review the extrema proof, normalized input grouping, bounded exponent argument, and the distinct CLI failure stages. Record independent findings against the revised SHA and tree.

G5a remains **historical PASS**, G5b **FAIL / OPEN**, G5c **NOT RUN**, and LM-2B-F02 **OPEN**. Production and release remain **NOT QUALIFIED**. [Accepted gates](../../adoption-and-development-gates.md)
