# Phase 3B implementation and author verification

The Rust Core implements the accepted v0.1.0 mathematical motion profile. Local Rust tests and the frozen verifier passed against the prebuilt debug and release workers. This evidence supports entry to Phase 3C independent review. G5c qualification is pending Phase 3C.

## Provenance

| Item | Verified identity |
| --- | --- |
| Repository | `YT-TechDev/loadometry`, GitHub ID `1485638285` |
| Main baseline and PR #2 integration | `408f6eb20acb3ad70009cd92675dc39bf705fe04`, GitHub signature verified, reason `valid` |
| Baseline tree and independently qualified candidate tree | `b1ff27abeed588aae4adf75817e022fffda5dd22` |
| Qualified Phase 3A candidate | `885c728ff346175a5b61fce04c0ca0551272f84f` |
| Installed specification | `LM-MATH-0.1-proposal.2`, SHA-256 `c9a9d6d505a2413c1b604e34c34524d85cf1435bec4e08b78f8803f9dc33e89f` |
| Candidate protocol | `loadometry-math/1` |

The signed integration records independent G5b PASS, AC-1–AC-8 PASS, and resolution of LM-3AQ-F01, LM-3AQ-F02 and LM-2B-F02. G5a remains historical PASS. The integration records the owner-supplied independent archive SHA-256 `3326c6acfc1e2486a800e721f2a1750889f2798255f0cc8bd5c9a1339fdd43e6`. Phase 3B verified the integration record. Independent inspection and reproduction of that archive were outside this run. The Phase 3A-R1 manifest matched all 21 entries. Q01–Q22 remain NOT RUN. Production and release remain NOT QUALIFIED. [Preflight](identity.log) · [Frozen baseline replay](verifier-baseline.log)

## Core and test transport

One Rust 2024 library crate uses the standard library and forbids unsafe code. Its provisional Rust interface operates on values and fixed-size arrays. It owns neither time acquisition nor platform resources. Both dependency-tree commands showed one package, `loadometry-core`. Cargo has no third-party dependencies in either configuration.

Playback validates signed integer arguments and performs modulo `2D` before binary64 division. Sine easing uses a reflected sine square with exact anchors. Lerp preserves endpoints and equal components, then uses a weighted fused multiply-add and enforces the hull after checking finiteness. Point transformation uses a fused scale and translation. Pose evaluation uses a fused affine evaluation of the common magnitude. For a unit easing result, monotonic rounding puts that single result within `[h, RN(h+g)]`. Exact admission checks the returned sign set, half-edges, signed centers, bounds and endpoints. The common magnitude and distinct octants imply disjoint logical interiors, including when rounded contact occurs.

The `conformance` Cargo feature enables one test-only example and an opt-in injection module. The Python bridge uses CPython's standard library and the frozen JSON codec for framing and decimal decoding. It screens values that cannot be represented as typed Rust arguments, including nonintegral exact ticks and ticks outside `i64`. Rust checks the semantic time and real domains for representable values, including tagged NaN and infinity. The private worker channel transports binary64 bit patterns in both directions and times as signed integers. The bridge preserves order, IDs, output sign bits and Rust failures. Its empty-slice representation of an untyped malformed injection lets Core input validation retain precedence over admission. Structurally representable corrupt cubes go to the same admission function as production poses. The worker calls Core playback separately for each tick in `samples` and emits one atomic response. The adapter has no oracle, fallback or mathematical repair step.

## Executed evidence

| Validation | Observed outcome |
| --- | --- |
| TDD | A–G failed on the intended mathematical assertions before each implementation slice. H rejected or misclassified typed cases with the initial worker. Each GREEN run replayed the accumulated Rust suite. |
| Rust tests | 4 unit and 15 integration tests passed in each profile. |
| Wire tests | 4 passed against each compiled profile. |
| Frozen reference baseline | 261 unique fixtures, 522 corpus evaluations and one shared playback probe. All 523 evaluations passed. |
| Frozen verifier controls | 45/45 expected mutations detected including K01–K04, four admissible variants accepted. These counts describe the verifier controls. |
| Rust external candidate | Each of debug and release produced 393 successes, 120 invalid-input and 10 internal-invariant results over 523 evaluations. All 191 repeated-input groups passed. Each run had zero success rejections, failure-category errors, unresolved oracle decisions and history violations. |
| Remaining local checks | Formatting, both Clippy configurations, rustdoc, dependency inventory and diff checks passed. |
| Rebuild | Independent Cargo target directory on the same host reproduced both executable SHA-256 values and byte-identical verifier output. |

Rust and Cargo 1.88.0 were recorded on `x86_64-unknown-linux-gnu`, with LLVM 20.1.5, glibc 2.41 and CPython 3.12.14. The development profile had debug info and no optimization flag. Cargo passed `-C opt-level=3` and `-C strip=debuginfo` in release. The verbose build transcript includes the complete compiler arguments and SHA-256 values.

| Worker | SHA-256 |
| --- | --- |
| debug | `ccea3dfa3ff86a345c7d981dd1d0af91cf6ddd02183f203df41414e0ded6b43c` |
| release | `49255d28fb7e8a665270b1b580345fd84f641e364d7dce3bc445b85299d5b13f` |

The pull-request workflow uses Ubuntu 24.04, the pinned Rust toolchain, locked Cargo commands and a full-SHA checkout action with read-only contents permission. The Draft PR records the GitHub Actions outcome for the delivered commit. Local evidence covers one Linux target. No minimum Rust version, cross-platform numerical compatibility or performance claim was qualified.

[Coverage](coverage.md) · [RED/GREEN](tdd.log) · [Rust validation](validation.log) · [Verbose builds](build.log) · [Rebuild](rebuild.log) · [Debug conformance](candidate-debug.log) · [Release conformance](candidate-release.log) · [Phase 3C handover](handover.md)
