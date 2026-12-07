# Browser execution path comparison

Advance the **private Rust/Wasm execution path** for independent review. It reuses the qualified Core, keeps one production mathematical implementation and passed the frozen verifier on the Chromium configuration observed here. The disposable TypeScript control also passed, with fewer transferred bytes and a lower cold-start observation on this fixture. Its qualification as a separate implementation and its ongoing mathematical maintenance would be separate work. The Owner retains the delivery decision. LM-2A-F01 remains open pending matched physical-device cold trials. [Raw measurements](measurements.json) · [Physical fixture](handover.md#physical-follow-up-fixture)

## Execution and toolchain

The ordinary Rust/Wasm adapter is a separate `cdylib` crate and links the exact qualified Rust source. The build used Rust/Cargo 1.88.0 and `wasm32-unknown-unknown`, release `opt-level=s`, LTO, one codegen unit, abort on panic and stripped symbols. It passes exact Rust `i64` time via WebAssembly BigInt. The element-independent result channel uses one fixed binary64 output region. JS reads using explicit little-endian access and copies all eight sign identities, half-edges and centers before subsequent evaluation. The adapter uses safe Rust bodies. The unsafe export attributes name the private functions for Wasm linkage. Its ordinary binary exposes the direct and timed pose calls with a fixed result accessor. Separate conformance exports access a fixed input region for primitive and synthetic operations. The production Rust Core root lock and source were preserved.

TypeScript 5.9.3 emitted strict ES2022 modules with no bundler, minifier or runtime dependency. The control uses binary64 numbers, exact BigInt time reduction, canonical positive zero and explicit hard-predicate validation for injected geometry. The numeric implementations differ where the accepted comparison allows it. The prototype format, export names, memory layout and private contracts are provisional. [Source digests](integrity.log) · [Compiler flags](wasm-build.log)

| Browser-compiled Wasm | SHA-256 | Raw bytes |
| --- | --- | ---: |
| Ordinary, used for conformance pose operations, Host fixture and measurements | `867f4ada6d0375e39273066a11ab5595401684fd61043ecda621fdc8bf535683` | 11,803 |
| Conformance-only, used for the other seven operations including `samples` and `faultPose` | `fb94eaaae47e37573b871aa971922a2c8da2470224c49326b883cf97ddd1ad47` | 47,405 |

The browser SHA-256 is over the same ArrayBuffer passed to `WebAssembly.compile`. The ordinary SHA matched the on-disk binary in all five observed arms, and the ordinary browser export inventory had no injection exports. Both evaluators passed 523 frozen evaluations with 393 successes, 120 invalid inputs, 10 internal invariants and 191 history groups each. Actual browser dispatches per path were play 57, samples 6, ease 58, lerp 56, vlerp 24, point 68, phasePose 182, timedPose 22 and faultPose 14. The qualified Python codec and the existing adapter's exact typed-input checks rejected 36 additional entries before dispatch. A supplemental raw-decimal probe covered widest integral ticks, a fraction that would round away in binary64, and a signed zero with an extended exponent. Both passed. The frozen corpus, budgets and oracle are intact. [Browser transport evidence](browser.log)

## Delivered bytes

Actual HTTP body bytes are from the fixture's browser Resource Timing entries on a loopback server with `Cache-Control: no-store` and no content encoding. The gzip and Brotli columns are separately computed per-file sizes at levels 9 and 11 and summed for a graph. Raw sizes include unminified benchmark and marker JS where specified. HTML and HTTP headers are outside the table. Resource Timing's separate `transferSize` values are in the raw file.

| Artifact or graph | Raw | gzip | Brotli |
| --- | ---: | ---: | ---: |
| Common Host and test-fixture JS | 33,807 | 9,610 | 8,200 |
| Wasm JS adapter | 3,139 | 1,115 | 982 |
| Ordinary Rust/Wasm | 11,803 | 5,442 | 4,978 |
| Wasm fixture graph with 36,946 JS bytes and 11,803 Wasm bytes | 48,749 | 16,167 | 14,160 |
| TypeScript evaluator control JS | 4,148 | 1,312 | 1,186 |
| TypeScript fixture graph with JS only | 37,955 | 10,922 | 9,386 |
| Conformance-only Wasm outside the measured graph | 47,405 | 20,429 | 17,690 |

## Timing observations

Five alternating paired trials used fresh headless Chromium 156.0.8078.79 processes on Debian 13 x86-64 in Codex Cloud, with three visible Xeon Platinum 8573C logical CPUs, 1200 × 900 viewport, DPR 1, full motion and loopback HTTP. Physical device, GPU/compositor and display timing remain unverified. Each arm confirmed a first stub submission, remounted with the same loaded backend at 1, 8 and 32 slots, then ran 256 timed calls per instance in each microbatch. Workload order alternated. The render path writes a nonvisual marker. DOM observation captures submission, with no paint sample. Browser and OS scheduling, timer resolution and warmup affect these bounded samples. [Raw stages, counts, frame gaps and trials](measurements.json)

| Endpoint in milliseconds | Wasm median (range) | TypeScript median (range) |
| --- | ---: | ---: |
| Backend JavaScript import | 8.1 (3.9–31.3) | 9.2 (6.7–11.4) |
| Wasm fetch | 7.7 (4.2–9.3) | — |
| Same-byte Wasm digest | 0.4 (0.3–0.5) | — |
| Wasm compilation | 1.4 (1.0–31.5) | — |
| Wasm instantiation and binding | 0.4 (0.3–0.4) | — |
| Backend load start to first DOM marker | 46.8 (31.7–71.3) | 24.4 (16.7–41.9) |
| Cold Host show to first DOM marker, backend already loaded | 17.6 (12.4–30.2) | 11.5 (7.2–29.3) |

| Moving slots | Warm show to all markers ms, Wasm / TS median (range) | Microbatch evaluation µs/call, Wasm / TS medians | Wasm copy µs/call median | Inclusive microbatch µs/call, Wasm / TS medians |
| ---: | --- | --- | ---: | --- |
| 1 | 11.2 (1.4–14.1) / 10.8 (2.6–13.8) | 1.56 / 6.25 | 13.67 | 16.80 / 7.03 |
| 8 | 8.8 (2.5–11.6) / 6.8 (2.4–14.0) | 1.66 / 3.61 | 1.76 | 5.81 / 4.20 |
| 32 | 4.1 (3.3–40.2) / 13.1 (5.8–29.5) | 1.05 / 2.61 | 1.43 | 3.11 / 2.94 |

Wasm evaluation includes the synchronous JS-to-Wasm call and tick conversion. Copy time covers reading the binary64 buffer into logical objects. The TypeScript path already produces logical objects, and both Host paths additionally validate and snapshot the result. Inclusive microbatch time includes measurement overhead. The 1-slot copy measurements vary from 0 to 15.23 µs/call and are especially sensitive to timing granularity and startup. Stub markup preparation and observed DOM submissions are separately logged, along with eight frame gaps per warm mount. Overlap in remount and microbatch timings prevents a product speed conclusion. There was no full Q22 campaign.
