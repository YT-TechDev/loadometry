# Phase 4D-D4 renderer and runtime measurements

D4 measured the integrated D3 runtime before changing it. It then screened bounded renderer and runtime candidates against that baseline. The decision proposal is [ADR-0007](../../../docs/decisions/ADR-0007-renderer-runtime-direction.md). All results are headless software-browser observations in one cloud virtual machine. They are not physical-device, display-presentation or release qualification evidence.

## Baseline and scope

- Fixed main `41107a2f30254ca39e5b9dbb5e1c24e6749b1087`, tree `e8e9bb713c1f404610c6dcb87db4211698c372a9`. [Main CI run 48331666846](https://github.com/YT-TechDev/loadometry/actions/runs/48331666846) succeeded for the core and web jobs.
- The D3 six-preset catalog was integrated by [PR #15](https://github.com/YT-TechDev/loadometry/pull/15). The independent D3-Q disposition was READY WITH NOTES, with G0–G6 PASS.
- Every measurement used the unmodified Rust/Wasm evaluators, Host, configurations, tracks and SVG surfaces from that tree. The `orbit-d1` Wasm artifact was built with the locked toolchain. The measured artifact was 36,589 B with SHA-256 `74eec1b7c44426943227b6d49734cde1de5659bc93d5245190b12a40a9489ef1` (see [Wasm artifact provenance](#wasm-artifact-provenance)). Candidate variants were produced in memory by the [D4 harness](../../experiments/renderer-d4/README.md). The tracked runtime sources are unchanged.
- The local reproduction of every CI core and web step passed at the baseline before any measurement. That run covered 126 exact Block comparisons, 112 exact Orbit samples, and the runtime and realm browser suites in Chromium, Firefox and WebKit.

## Environment

| Item | Observation |
| --- | --- |
| Host | Linux 6.18.44 x86_64 cloud VM, 4 logical CPUs (Intel Xeon @ 2.10 GHz), 15 GiB RAM, shared virtualized scheduling |
| Tooling | Node.js 24.22.3, npm 11.19.1, Playwright 1.58.2, Rust 1.88.0 |
| Browsers | Headless Chromium 145.0.7632.6 (WebGL adapter: ANGLE/SwiftShader, software); Firefox 146.0.1; WebKit 26.0 (reports a masked "Apple GPU" string; software headless rendering) |
| Page | 1280 × 900 CSS viewport, DPR 1 unless stated, `prefers-reduced-motion: no-preference` unless stated. The fixture is cross-origin isolated (COOP/COEP) so timers keep their isolated resolution. Distinct sub-millisecond `performance.now()` fractions in 2,000 reads: Chromium 94–115, WebKit 24–25, Firefox 17–21. WebKit rAF timestamps are whole milliseconds. |
| Wasm response | `Cache-Control: no-store` like the existing fixture, plus one Chromium control with `max-age=3600` |

## Method

- The D4 page inlines a trusted bootstrap with the same shape as the private runtime fixture: `bootstrap(window)`, enrollment and `browserLoaderFactory`. Only `createLoader` reaches the measurement application. Instances use default configurations at 48 CSS px unless stated. Mixed workloads cycle Block, Orbit, Helix, Crystal, Wave and Particle. Catalog workloads cycle the four D3 presets.
- **plain** builds have no instrumentation. **probe** builds insert timestamps at exact source anchors around Host evaluate, admit, prepare, stage and publish, the Wasm evaluator call, track reduction, compilation and instantiation. Probe numbers attribute work; plain numbers are used for comparisons.
- Frame windows: mount, wait for every first submission, settle 1 s, then observe for 3 s. The application runs its own rAF loop and receives a click every 200 ms. Clicks are dispatched through Playwright's input path. Metrics: rAF intervals; input delay (event timestamp → handler); input → next frame (event timestamp → message task after the following rAF); Long Tasks and Event Timing where supported. In Chromium the page also reads CDP main-thread totals and DOM counters. CDP totals and the CPU metric below are divided by the number of observed application rAF intervals in the window.
- **Matching-process CPU per rAF interval** is described in [CPU accounting](#cpu-accounting). It is not main-thread, GPU or presentation time.
- Initialization: **cold** is the first `createLoader` round in a new browser context and page. **Warm** is a further round in the same page. Details are in [Initialization](#initialization). The reported value is request → the last instance's first successful submission, observed by a `MutationObserver` on the slot. The configured delay is 0, so the value covers fetch, compilation, instantiation, evaluation and the first commit, which were not separated in plain builds.
- Acceptance criteria were recorded before each candidate was evaluated. Frame comparisons alternated AB/BA order in fresh contexts. The module-sharing initialization comparison did not; see [Trials, ordering and exclusions](#trials-ordering-and-exclusions).
- Workload classes: an **empty control** mounts nothing; a **single-preset** workload sets `only`; a **catalog-only** workload sets `catalog` and cycles Helix, Crystal, Wave and Particle; a **mixed** workload cycles all six presets. Size, DPR, camera motion, particle count, static amplitude, reduced motion and control actions are reported separately.
- The raw JSON Lines are in [raw/](raw/). [tables.md](tables.md) is generated from them and holds every row.

## Delivery footprint

The bootstrap bundle is the private fixture's IIFE: every runtime module plus a 15-line enrollment entry. The minified bundle is an esbuild estimate only; no published package or minified artifact exists. The Web package has no runtime npm dependencies.

| Artifact | Raw | gzip -9 | Brotli q11 |
| --- | ---: | ---: | ---: |
| `orbit-d1` Wasm (all six presets) | 36,589 B | 16,380 B | 14,219 B |
| Bootstrap bundle, unminified (as served) | 101,637 B | 24,475 B | 20,212 B |
| Bootstrap bundle, minified estimate | 46,885 B | 17,748 B | 15,480 B |
| Minified research Canvas 2D variant | 47,226 B | — | — |

The largest minified contributors are `host.ts` (8.0 KB), `config.ts` (6.3 KB), `loader.ts` (5.3 KB), `runtime-wasm.ts` (4.3 KB) and `browser-native.ts` (4.3 KB). Each activation instantiates its own module with 17 pages (1,114,112 B) of linear memory. That is the logical size; resident memory was not measured.

### Wasm artifact provenance

The D4 measurements used one locally built `orbit-d1` artifact: 36,589 B, SHA-256 `74eec1b7c44426943227b6d49734cde1de5659bc93d5245190b12a40a9489ef1` ([footprint.jsonl](raw/footprint.jsonl)). The independent D4-Q review built the same fixed source with Rust 1.88.0 and obtained 36,637 B. It also observed SHA-256 differences that depended on the build path. Source and toolchain were equivalent, but binary identity was not reproduced: D4 does not claim a bit-for-bit reproduction of its measured artifact. The cause of the 48 B size difference was not determined. All D4 sizes and timings refer to the measured artifact. Reproducible builds, artifact identity and delivery remain Phase 5 questions.

## Initialization

**Definitions.** Each campaign invocation launches one browser. A **cold** run opens a new browser context and page, so the context's HTTP cache is empty. The browser processes and any process-wide state are not restarted between runs. The page then mounts the workload once. After that round is destroyed, three **warm** rounds follow in the same page, 100 ms apart. With `no-store`, every round fetches and compiles again.

**Trials.** Each engine ran 5 cold runs per variant (`plain` and `probe`, in that fixed order within each repeat), each with 3 warm rounds. The single-instance runs each used a different preset in repeat order: Block, Orbit, Helix, Crystal and Wave. Particle was not covered by single-instance initialization. The Chromium cacheable control ran later as a separate campaign of 3 runs: Block, Orbit and Helix for the single-instance condition.

Plain medians in milliseconds, with [min–max] over runs. Warm values pool the 3 rounds of each run.

| Engine | 1 instance cold / warm | 6 mixed cold / warm | 32 mixed cold / warm | Compile+fetch span per activation p50, 32 cold (probe) |
| --- | --- | --- | --- | --- |
| Chromium | 22.6 [17.9–29.2] / 17.9 [6.8–22.7] | 41.3 [32.8–49.1] / 19.9 [16.1–34.3] | 109.9 [100.7–123.2] / 94.3 [72.8–118.2] | 61 ms |
| Firefox | 24.3 [15.6–26.7] / 16.2 [12.0–69.9] | 60.8 [40.7–69.0] / 43.8 [30.4–56.7] | 207.2 [146.6–219.2] / 168.0 [121.8–211.2] | 134 ms |
| WebKit | 110.8 [94.3–158.2] / 29.3 [21.0–82.2] | 168.8 [162.3–180.5] / 60.6 [36.6–80.0] | 275.1 [215.5–345.5] / 203.8 [171.3–286.9] | 97 ms |

- **Requests.** With `no-store`, each activation fetched once per round: 4, 24 and 128 requests per run (cold plus 3 warm) for 1, 6 and 32 instances. Initialization latency grew with concurrent instances. Warm rounds were faster than cold in every condition, but the 32-instance warm medians remained 74–86% of cold.
- **Compile+fetch span.** The probe span wraps `compileStreaming` over the fetch response. It therefore includes transfer and compilation, and possibly queueing; isolated compile time was not measured.
- **Instantiation** (probe builds; per-run maximum over activations). Chromium and Firefox medians of per-run maxima were 0.12–0.30 ms, but individual maxima reached 1.43 ms cold and 1.41 ms warm in Chromium, and 2.68 ms cold and 6.82 ms warm in Firefox. WebKit was higher: per-run maxima were 0.20–1.52 ms for one instance, 1.06–3.42 ms for six, and 8.0–27.6 ms for 32 (median 12.3 ms, warm maximum 13.0 ms).
- **Cacheable control** (Chromium, `Cache-Control: max-age=3600`). Each run issued 1 request instead of 4–128. Plain 32-instance cold was 98.0 [93.9–130.4] ms over 3 runs, against 109.9 [100.7–123.2] ms over 5 `no-store` runs; warm was 80.6 [59.4–98.7] against 94.3 [72.8–118.2]. The distributions overlap. The sample sizes are unequal, and the campaigns ran sequentially rather than interleaved. The probe compile+fetch span was unchanged (61.3 against 61.0 ms p50). Removing repeated loopback transfers therefore produced no clear change here. This does not show that compilation alone explains the delay, and remote network latency was not measured.
- WebKit's single cold value includes a large first-use cost that warm rounds do not repeat. Its cause was not isolated.

## Frame processing baseline

Mixed workloads with plain builds at 48 CSS px, DPR 1, defaults and a fixed camera. Each row is a single 3 s run from the baseline campaign. Values are p50 / p95 ms; ">20 ms" counts rAF intervals over 20 ms. The CPU column is the mean of the two plain runs of the separate [compare-canvas-cpu](raw/) campaign. It uses [matching-process accounting](#cpu-accounting), not wall time.

| Engine | Instances | rAF interval | >20 ms | CDP main-thread task time per rAF interval (Chromium) | Matching-process CPU per rAF interval | Input delay | Input → next frame |
| --- | ---: | --- | ---: | ---: | ---: | --- | --- |
| Chromium | 0 | 16.7 / 16.7 | 0 of 181 | 0.79 | 2.1 | 0.9 / 1.5 | 10.4 / 17.5 |
| Chromium | 8 | 16.7 / 16.7 | 0 of 180 | 5.57 | 9.5 | 1.0 / 7.7 | 13.1 / 21.0 |
| Chromium | 32 | 16.7 / 16.7 | 0 of 180 | 11.11 | 17.5 | 5.4 / 14.1 | 23.6 / 46.1 |
| Firefox | 0 | 16.4 / 17.3 | 1 of 193 | — | 3.7 | 1.3 / 1.5 | 6.1 / 8.6 |
| Firefox | 8 | 16.5 / 17.3 | 5 of 180 | — | 16.5 | 1.4 / 16.8 | 16.7 / 46.0 |
| Firefox | 32 | 17.2 / 33.6 | 41 of 136 | — | 40.0 | 19.6 / 20.8 | 44.5 / 56.7 |
| WebKit | 0 | 16 / 19 | 4 of 182 | — | 5.2 | 2.7 / 4.9 | 19.3 / 29.0 |
| WebKit | 8 | 16 / 24 | 17 of 173 | — | 33.5 | 5.5 / 14.3 | 29.2 / 52.3 |
| WebKit | 32 | 23 / 38 | 83 of 120 | — | 54.9 | 5.9 / 15.0 | 40.0 / 54.7 |

- Chromium kept a 60 Hz rAF cadence in every tested workload, including 32 instances at 24 and 160 px, DPR 2, non-square boxes, a moving camera and eight 64-particle instances at 160 px. Its main-thread time per frame depended on instance and primitive count, not CSS size or DPR. With 8 instances it was 5.4–6.7 ms across sizes, DPR and aspect. With 32 it was 10.9–13.9 ms. Across all Chromium windows, two showed one 50 ms Long Task each: 32 instances at DPR 2, and one 32-catalog attribute comparison row. None was seen in the other windows.
- Firefox at eight mixed instances matched its control's p50/p95 (16.5/17.3 against 16.4/17.3 ms), with 5 of 180 intervals over 20 ms against 1 of 193. WebKit at eight kept a 16 ms median, but p95 rose from 19 to 24 ms and intervals over 20 ms from 4 of 182 to 17 of 173. Its timestamps are whole milliseconds. Both engines missed frames with 32 instances, and application input delay grew in Firefox. These are single 3 s runs; they do not establish stable 60 Hz behavior or a supported instance count.
- Per Host callback (Chromium, 32 mixed, µs): publish 78, prepare 17, stage 18, admit 10, Wasm 10, track 4 and other evaluation/decode 19. The callback mean was 163. Publish (SVG attribute writes) was the largest JavaScript stage in every multi-instance probe row in all three engines. In six-preset mixed rows it took 41–52% of the callback, and Wasm evaluation 6–17%. In catalog-only rows the shares were 43–51% and 6–23%; the 23% is Firefox at 32 instances. For eight 64-grain Particle instances they were 55% and 5%. Single-instance callbacks ranged from Crystal (289 µs) to Particle (533 µs) in Chromium. Block (418 µs) spends more of its time in prepare and stage. Style, layout and paint added work outside the callbacks: Chromium style recalculation was 1.6 ms per frame at 32 instances.
- Paused, reduced-motion, zero-size, hidden and static (amplitude-zero Wave, fixed camera) conditions registered no Host frame callbacks after settling. Their main-thread time (0.82–0.97 ms per frame) matched the empty control. Destroying every handle left no cleanup diagnostics or residual entries in any of the 269 frame windows. No page errors were recorded.
- Chromium's DOM counter rose by about 20 nodes per mounted mixed instance. Because it counts live node objects, detached but retained surfaces are included.

## Candidates

### Canvas 2D for the four catalog presets (research only)

The [prototype](../../experiments/renderer-d4/canvas-surface.ts) replaces only the catalog SVG surface. It consumes the same evaluated, admitted and serialized frame with the same fit, order, palette and opaque fills. It also adds the content size to the staging. Block and Orbit stay SVG.

CPU values are means of the two AB/BA runs of each variant in the CPU campaign; pacing ranges cover the catalog campaign (3 runs) and the CPU campaign. Recorded criteria: a Chromium main-thread reduction of at least 25% at 8 and 32 catalog instances; no Firefox or WebKit pacing regression; and matched-pose output that differs only at antialiased edges.

| Engine | Catalog-only workload | SVG matching-process CPU per rAF interval | Canvas matching-process CPU per rAF interval | Pacing change |
| --- | --- | ---: | ---: | --- |
| Chromium | 8 × 48 px | 7.9 ms | 4.9 ms | 60 Hz both; main thread 4.5–5.6 → 2.5–3.1 ms |
| Chromium | 32 × 48 px | 16.5 | 9.8 | 60 Hz both; main thread 10.8–11.5 → 5.7–7.1 ms |
| Chromium | 8 × 160 px DPR 2 | 9.8 | 9.5 | 60 Hz both |
| Firefox | 8 × 48 px | 17.1 | 9.4 | unchanged |
| Firefox | 32 × 48 px | 38.3 | 17.1 | rAF p95 33.4–33.7 → 17.3–17.4 ms; input delay p50 15.5–17.8 → 1.2–1.8 ms |
| Firefox | 8 × 160 px DPR 2 | 16.6 | 9.5 | unchanged |
| WebKit | 8 × 48 px | 31.8 | 28.8 | similar |
| WebKit | 32 × 48 px | 52.2 | 36.0 | rAF p50 18–27 → 16–17 ms; >20 ms intervals 39–92 → 15–29 |
| WebKit | 8 × 160 px DPR 2 | 103.6 | 113.8 | worse; both ~30 Hz |

In mixed workloads where Block and Orbit remained SVG, the benefit mostly disappeared: Chromium 8 mixed 9.5 → 9.3 ms and 32 mixed 17.5 → 16.1 ms; Firefox 16.5 → 15.4 and 40.0 → 31.4 ms; WebKit 33.5 → 33.0 and 54.9 → 47.1 ms, a 1–21% reduction. Catalog-only reductions were 37–41% in Chromium and 45–55% in Firefox at 48 px. The empty controls of the two variants differed by up to 8% (Firefox), which indicates the run-to-run variability of this metric. At matched paused poses, 943 of 18,715 inked pixels differed at DPR 1 (maximum channel difference 34) and 2,277 of 70,373 at DPR 2 (maximum 67, nine pixels above 32), all at edges. The criteria were met for catalog-only pages in Chromium and Firefox. They were not met for WebKit at large DPR 2 slots, nor in mixed pages.

The prototype is not production-capable. It omits DPR-only invalidation (H-04), browser zoom handling, backing-store accounting, context-loss handling and R3 capture of the canvas methods. It also lacks lifecycle tests and qualification of its commit sequence.

### Elide unchanged SVG attribute writes

Each catalog surface remembers the last string written to each attribute and skips equal writes. Criteria: publish time down at least 20% and Chromium main-thread time down at least 5% at 32 instances, consistent across three matched repeats. Publish time fell 6% at 32 mixed instances and 14% for eight 64-particle instances. Main-thread time per frame did not separate from repeat noise (32 mixed: 10.7–11.6 vs 10.6–11.7 ms; 32 catalog: 10.1–10.9 vs 10.0–11.1 ms). Single Firefox/WebKit runs were mixed. **Rejected.** It is not retained in production code.

### One compiled Wasm module per factory

The research variant shares one in-flight or completed compilation per loader factory. Each activation keeps its own Instance, memory and abort check, and failures are not cached. Criteria: the 32-instance cold median down at least 30% in every engine, with the single-instance cold time no worse by more than 10% or 3 ms.

| Engine | 1 cold baseline → shared | 6 cold | 32 cold | 32 warm |
| --- | --- | --- | --- | --- |
| Chromium | 22.6 → 28.3 | 41.3 → 32.9 | 109.9 → 36.4 | 94.3 → 19.9 |
| Firefox | 24.3 → 23.8 | 60.8 → 30.5 | 207.2 → 39.8 | 168.0 → 24.2 |
| WebKit | 110.8 → 116.0 | 168.8 → 154.4 | 275.1 → 179.3 | 203.8 → 132.1 |

Values are plain cold medians of 5 runs (32 warm: pooled rounds). The baseline is the earlier initialization campaign; the candidate ran later and was not interleaved with it.

The multi-instance criterion was met in all three engines, with one request per run: the 32-instance cold median fell 66.9% in Chromium, 80.8% in Firefox and 34.8% in WebKit.

The single-instance guard, "no worse by more than 10% or 3 ms", admits two readings. The original wording did not choose one, and none is chosen now.

| Engine | Change | 10% of baseline | Reading 1: fail only beyond the larger limit | Reading 2: fail beyond either limit |
| --- | --- | ---: | --- | --- |
| Chromium | 22.6 → 28.3 ms: +5.7 ms, +25.2% | 2.26 ms | limit 3.0 ms: **not met** | limit 2.26 ms: **not met** |
| Firefox | 24.3 → 23.8 ms: −0.5 ms, −2.1% | 2.43 ms | met | met |
| WebKit | 110.8 → 116.0 ms: +5.2 ms, +4.7% | 11.08 ms | limit 11.08 ms: met | limit 3.0 ms: **not met** |

The relative limit is tighter for Chromium and Firefox, where 10% is below 3 ms. The relative limit is looser for WebKit, where 10% is 11.08 ms. Under either reading, Chromium does not meet the guard. WebKit's outcome depends on the reading. The evidence is weak in both directions. Each median comes from five runs, and each run used a different preset. The ranges overlap: Chromium 17.9–29.2 against 26.4–29.9 ms, and WebKit 94.3–158.2 against 106.6–207.9 ms. The campaigns were sequential. The probe builds moved the other way in Chromium (25.9 → 19.3 ms). The single-instance effect is therefore unresolved. A Phase 5 evaluation needs an unambiguous prospective criterion and an interleaved design. Sharing also changes resource lifetime and abort behavior: a module outlives activations, and superseding one activation can no longer abort a shared fetch. It also removes the per-activation fetch that the existing D3 stale-initialization test uses to delay one replacement. **Not integrated.** See ADR-0007 for the scoped amendment it would need.

One WebKit run of this variant hit a 30 s Playwright navigation timeout after 22 of 30 rows. That partial output was excluded and is not in `raw/`. A complete replacement run succeeded and is the recorded result; the timeout was not reproduced.

### Shared WebGL2

Not prototyped. The measured per-frame JavaScript and Wasm work is small. A per-slot Canvas 2D surface already captures the available presentation savings without a document-wide context failure domain, readback or transfer path. No v0.1.0 lighting, material or arbitrary-geometry requirement exists. The archived [C1 experiment](../../experiments/shared-renderer/README.md) remains the relevant historical evidence.

## CPU accounting

`measure.mjs` reads Linux `/proc` immediately before and after each 3 s frame window.

- **PID selection.** It takes every numeric `/proc/<pid>` whose `cmdline` contains the string `pw-browsers`, which is the Playwright browser install directory. It does not walk the process tree or check that a process belongs to the browser launched by the current run. Any other matching process alive at the time would be included. The campaigns ran sequentially, one browser at a time, but exclusive ownership was not verified.
- **Ticks.** It sums `utime` and `stime` (fields 14 and 15 of `/proc/<pid>/stat`). Child-wait time (`cutime`, `cstime`) is excluded. Ticks are multiplied by 10 ms, assuming `CLK_TCK` = 100. The value was not recorded per run; `getconf CLK_TCK` returned 100 when D4-R1 checked the session environment. Each process is therefore counted at 10 ms granularity.
- **Process churn.** A process that starts after the first scan counts all its CPU time up to the second scan, including time before the window. A process that exits before the second scan loses everything it accumulated, which lowers the sum. A process that exits during a scan is skipped.
- **Window and divisor.** The two scans enclose the 3 s rAF window plus the Playwright round trips and the end of the click loop. The difference is divided by the number of observed application rAF intervals. When cadence drops, fewer intervals inflate the per-interval value. The raw `browserCpuCores` field divides by rAF window time instead.

The recorded metric is therefore **CPU time attributed to matching processes per observed application rAF interval**. It sums threads and processes on four vCPUs, so it can exceed the interval itself; WebKit 8 × 160 px DPR 2 shows about 100–116 ms. It is not main-thread time, frame wall time, GPU execution time or presentation time. It does not indicate how much of a frame remains available to the application. It is useful only to compare matched rows from the same campaign and engine.

## Trials, ordering and exclusions

| Campaign | Runs and ordering | Retained |
| --- | --- | --- |
| Footprint | One build and measurement | [footprint.jsonl](raw/footprint.jsonl) |
| Initialization, `no-store` | 5 cold runs × 3 warm rounds per engine. In each repeat, `plain` then `probe`, single → mixed6 → mixed32. Single-instance presets: Block, Orbit, Helix, Crystal, Wave | `init-{chromium,firefox,webkit}` |
| Initialization, cacheable | Chromium only, 3 cold runs × 3 warm rounds, after the `no-store` campaign | `init-chromium-cacheable` |
| Frame baseline screening | **One** 3 s run per workload, engine and variant. The `probe` campaign ran after the `plain` campaign; plain values are used for comparisons and probe values for stage attribution | `frame-core-*`, `frame-expand-chromium-*`, `frame-conditions-chromium-probe` (probe only) |
| Canvas 2D, catalog | 3 repeats per engine, ordered AB, BA, AB | `compare-canvas-{engine}` |
| Canvas 2D, Chromium expanded | 2 repeats, AB then BA | `compare-canvas-expand-chromium` |
| Canvas 2D, probe | 1 repeat per engine | `compare-canvas-{engine}-probe` |
| Canvas 2D, CPU | 2 repeats per engine, AB then BA | `compare-canvas-cpu-{engine}` |
| Attribute elision | Chromium plain: 3 repeats (AB, BA, AB). Chromium probe: 1. Firefox and WebKit plain: 1 | `compare-attrcache-*` |
| Module sharing | 5 cold runs × 3 warm rounds per engine, `modshare` then `modshare-probe` in each repeat. It ran after, and is compared with, the baseline initialization campaign; it was not AB/BA interleaved | `init-modshare-{engine}` |

Exclusions and caveats:

- **Interrupted WebKit module-sharing run.** It stopped after 22 of 30 rows with a navigation timeout. Its partial output was excluded and not retained. The complete replacement run is the only `init-modshare-webkit` record.
- **Chromium rows overlapping short builds.** While the Chromium baseline campaign ran, two short esbuild rebuilds of the harness bundles ran on the same machine. They overlapped some single-instance rows. The raw data did not tag which rows overlapped, so they cannot be identified or excluded now; all were retained. The rebuilt `plain` and `probe` bundles were byte-identical to those measured.
- No other runs were discarded. Missing combinations were not measured and are not reconstructed. Examples: Particle single-instance initialization, Firefox and WebKit expanded matrices, and repeated baseline frame runs.

## Visual observations

[Representative captures](visual/) of the actual runtime in headless Chromium are retained: [visual.json](visual/visual.json) lists every capture, its conditions and the pixel comparison.

- **Defaults** ([light](visual/defaults-light-dpr2.png), [dark](visual/defaults-dark-dpr2.png), [light at DPR 1](visual/defaults-light-dpr1.png)) at 24/48/96/160 px. The six silhouettes and palettes remain distinct at 24 px. Individual beads, facets and overlaps resolve from 48 px. On the dark background, the darkest Crystal facet, the darkest Particle grains and the darkest Helix beads have low contrast, but silhouettes remain recognizable.
- **[Object phases](visual/object-phases-96.png)** 0, 0.25, 0.5, 0.75 and 0.999. Helix, Crystal, Wave and Particle at 0.999 are visually continuous with phase 0. Orbit's eight equal spheres look the same at quarter phases because of rotational symmetry. Block at phase 0 uses the unified contact topology, while 0.999 shows separated pieces with thin interior seams. That topology change follows the exact contact predicate (H-07) and relates to the open D2Q-N01 and LM-2B-F01 visual acceptance.
- **[Camera views](visual/camera-views-96.png)**: default, front, side, top, a rolled oblique view, and zoom 0.25. Edge-on Orbit views overlap discs in a line, top views show rings and a hexagonal Crystal outline, and the 0.25 zoom fit is small but complete. Marks stay vertically aligned under roll, as specified.
- **[D3Q-N01](visual/d3q-n01-24-48.png)**: amplitude-zero Wave viewed along its axis collapses to one visible mark at 24 and 48 px, and nearly so at a 10° pitch. 32-bead Helix and 64-grain Particle are dense at 24 px. These outcomes are permitted by the D3 view-space mark contract. No domain restriction is proposed.
- **[SVG](visual/renderer-svg-dpr2.png) vs [Canvas](visual/renderer-canvas-dpr2.png)**: equivalent at matched poses apart from edge antialiasing (above). Shared Crystal edges show comparable seams in both.

Headless screenshots are software evidence, not physical-device or Owner visual acceptance.

## Limitations

- One virtual machine with four vCPUs and software rendering in all engines. Absolute times are not portable to physical devices or hardware GPUs. Neither display presentation nor input-to-photon latency was observed. WebKit headless does not establish Safari behavior.
- Callback, submission and canvas API return are CPU-side boundaries. GPU work on real hardware is not represented.
- Windows are 3 s. Baseline frame rows are single runs. Candidate comparisons have 1–3 repeats, depending on the campaign (see [Trials, ordering and exclusions](#trials-ordering-and-exclusions)). Some Chromium baseline rows overlapped short builds and were retained.
- The CPU metric attributes ticks of matching processes without verified ownership (see [CPU accounting](#cpu-accounting)).
- Resident memory, long-duration behavior, native zoom/display migration and assistive technology were not observed.

## D4-R1 corrections

The independent D4-Q review returned REVISE (G0 PASS, G1 REVISE, G2 PASS, G3 PASS WITH NOTES, G4 REVISE, G5 REVISE). D4-R1 corrected the reporting without new measurements and without changing any file in `raw/`.

| D4-Q finding | Disposition |
| --- | --- |
| Catalog-only workloads labeled as mixed in `tables.md` | Fixed. `summarize.py` classifies workloads by replaying the `app.js` mount rule. [tables.md](tables.md) was regenerated from the unchanged raw files, and `test_summarize.py` checks catalog-only, mixed, single-preset and empty cases. The README tables were already drawn from the correct rows. |
| CPU accounting overstated as complete browser-process CPU | Fixed. See [CPU accounting](#cpu-accounting). The metric is renamed and qualified, and the misleading `measure.mjs` comment is corrected. |
| Initialization claims beyond the evidence | Fixed. Definitions, trial and request counts, distributions and the unequal cacheable comparison are now reported. The compilation-dominance claim was withdrawn. The instantiation bound is replaced by engine-specific per-run maxima. |
| Ambiguous module-sharing guard | Fixed. Both readings are reported. The conclusion (not adopted in D4) is unchanged. |
| Wasm artifact provenance | Recorded. See [Wasm artifact provenance](#wasm-artifact-provenance). |
| Trial counts and exclusions | Fixed. See [Trials, ordering and exclusions](#trials-ordering-and-exclusions). |
| ADR-0007 cadence and frame-budget inference | Corrected in [ADR-0007](../../../docs/decisions/ADR-0007-renderer-runtime-direction.md). Option A and Proposed status are retained. |

Two further discrepancies found while rechecking the raw data were corrected. The Chromium catalog-only CPU reduction at 48 px is 37–41% (previously 38–41%). The mixed-page reduction is 1–21% (previously 1–22%). Two pacing ranges in the Canvas table were also widened to match the raw rows. The stage shares are now separated by workload class: publish was 41–52% in mixed rows (previously 41–51% for all multi-instance rows), and Wasm reached 23% in a catalog-only Firefox row.

## Reproduce

From the repository root, after the locked setup in the [development guide](../../../docs/development.md#private-motion-playground) (orbit-d1 Wasm build, `npm --prefix packages/web ci`, Playwright engines):

```sh
node research/experiments/renderer-d4/build.mjs
bash research/experiments/renderer-d4/run-baseline.sh
bash research/experiments/renderer-d4/run-candidates.sh
bash research/experiments/renderer-d4/run-cpu.sh
node research/experiments/renderer-d4/visual.mjs research/evidence/phase-4d-d4/visual
python3 -B research/experiments/renderer-d4/summarize.py research/evidence/phase-4d-d4/raw > research/evidence/phase-4d-d4/tables.md
python3 -B research/experiments/renderer-d4/test_summarize.py
```

The full sequence takes about 35 minutes on the environment above. Run it on an otherwise idle machine; the scripts run sequentially by design.
