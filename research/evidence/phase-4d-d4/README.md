# Phase 4D-D4 renderer and runtime measurements

D4 measured the integrated D3 runtime before changing it. It then screened bounded renderer and runtime candidates against that baseline. The decision proposal is [ADR-0007](../../../docs/decisions/ADR-0007-renderer-runtime-direction.md). All results are headless software-browser observations in one cloud virtual machine. They are not physical-device, display-presentation or release qualification evidence.

## Baseline and scope

- Fixed main `41107a2f30254ca39e5b9dbb5e1c24e6749b1087`, tree `e8e9bb713c1f404610c6dcb87db4211698c372a9`. [Main CI run 48331666846](https://github.com/YT-TechDev/loadometry/actions/runs/48331666846) succeeded for the core and web jobs.
- The D3 six-preset catalog was integrated by [PR #15](https://github.com/YT-TechDev/loadometry/pull/15). The independent D3-Q disposition was READY WITH NOTES, with G0–G6 PASS.
- Every measurement used the unmodified Rust/Wasm evaluators, Host, configurations, tracks and SVG surfaces from that tree. The `orbit-d1` Wasm artifact was built with the locked toolchain. Its SHA-256 was `74eec1b7c44426943227b6d49734cde1de5659bc93d5245190b12a40a9489ef1`. Candidate variants were produced in memory by the [D4 harness](../../experiments/renderer-d4/README.md). The tracked runtime sources are unchanged.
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
- Frame windows: mount, wait for every first submission, settle 1 s, then observe for 3 s. The application runs its own rAF loop and receives a click every 200 ms. Clicks are dispatched through Playwright's input path. Metrics: rAF intervals; input delay (event timestamp → handler); input → next frame (event timestamp → message task after the following rAF); Long Tasks and Event Timing where supported. In Chromium the page also reads CDP main-thread totals and DOM counters. **Browser CPU** is user+system time of every Playwright browser process (`/proc`, 10 ms ticks) divided by frames. It includes GPU, raster and compositor processes.
- Initialization: **cold** is a fresh browser context, so the HTTP cache and code cache are empty and the page is new. **Warm** is a further `createLoader` round in the same document after the previous loaders were destroyed. The reported value is request → the last instance's first successful submission, observed by a `MutationObserver` on the slot. The configured delay is 0, so all of it is computational, network or compilation overhead.
- Candidate comparisons ran in fresh contexts with alternating AB/BA order over 2–3 repeats. Acceptance criteria were recorded before each candidate was evaluated.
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

## Initialization

Medians of 5 cold runs (3 warm rounds each) in milliseconds.

| Engine | 1 instance cold / warm | 6 mixed cold / warm | 32 mixed cold / warm | Compile+fetch per activation, 32 cold |
| --- | --- | --- | --- | --- |
| Chromium | 22.6 / 17.9 | 41.3 / 19.9 | 109.9 / 94.3 | 61 ms p50 |
| Firefox | 24.3 / 16.2 | 60.8 / 43.8 | 207.2 / 168.0 | 134 ms p50 |
| WebKit | 110.8 / 29.3 | 168.8 / 60.6 | 275.1 / 203.8 | 97 ms p50 |

- Each activation fetches and compiles the module independently. One page with 32 loaders issued 32 requests and 32 compilations. Latency grows with concurrent instances and is not reduced by warm state. Instantiation itself took at most 0.3 ms (median of per-run maxima) in Chromium and Firefox. In WebKit the 32-instance maximum was 12 ms.
- With a cacheable Wasm response, Chromium issued one request per page, but the 32-instance cold median was unchanged (98 ms). Compilation, not transfer, dominates locally. Remote network latency was not measured.
- WebKit's single cold value includes a large first-use cost that warm rounds do not repeat. Its cause was not isolated.

## Frame processing baseline

Plain builds at 48 CSS px, DPR 1, defaults, fixed camera. Values are p50 / p95 ms; ">20 ms" counts rAF intervals over 20 ms in the 3 s window. "Browser CPU" comes from the separate matched run in [compare-canvas-cpu-*](raw/).

| Engine | Instances | rAF interval | >20 ms | Main thread per frame (Chromium) | Browser CPU per frame | Input delay | Input → next frame |
| --- | ---: | --- | ---: | ---: | ---: | --- | --- |
| Chromium | 0 | 16.7 / 16.7 | 0 | 0.79 | 2.1 | 0.9 / 1.5 | 10.4 / 17.5 |
| Chromium | 8 | 16.7 / 16.7 | 0 | 5.57 | 9.5 | 1.0 / 7.7 | 13.1 / 21.0 |
| Chromium | 32 | 16.7 / 16.7 | 0 | 11.11 | 17.5 | 5.4 / 14.1 | 23.6 / 46.1 |
| Firefox | 0 | 16.4 / 17.3 | 1 | — | 3.7 | 1.3 / 1.5 | 6.1 / 8.6 |
| Firefox | 8 | 16.5 / 17.3 | 5 | — | 16.5 | 1.4 / 16.8 | 16.7 / 46.0 |
| Firefox | 32 | 17.2 / 33.6 | 41 of 136 | — | 40.0 | 19.6 / 20.8 | 44.5 / 56.7 |
| WebKit | 0 | 16 / 19 | 4 | — | 5.2 | 2.7 / 4.9 | 19.3 / 29.0 |
| WebKit | 8 | 16 / 24 | 17 | — | 33.5 | 5.5 / 14.3 | 29.2 / 52.3 |
| WebKit | 32 | 23 / 38 | 83 of 120 | — | 54.9 | 5.9 / 15.0 | 40.0 / 54.7 |

- Chromium kept a 60 Hz rAF cadence in every tested workload, including 32 instances at 24 and 160 px, DPR 2, non-square boxes, a moving camera and eight 64-particle instances at 160 px. Its main-thread time per frame depended on instance and primitive count, not CSS size or DPR. With 8 instances it was 5.4–6.7 ms across sizes, DPR and aspect. With 32 it was 10.9–13.9 ms. Across all Chromium windows, two showed one 50 ms Long Task each: 32 instances at DPR 2, and one 32-catalog attribute comparison row. None was seen in the other windows.
- Firefox kept its control cadence through eight instances. WebKit kept a 16 ms median, but its intervals over 20 ms rose from 4 in the control to 17 at eight instances. Its control already shows coarse whole-millisecond timestamps. Both engines missed frames with 32 instances, and application input delay grew in Firefox.
- Per Host callback (Chromium, 32 mixed, µs): publish 78, prepare 17, stage 18, admit 10, Wasm 10, track 4 and other evaluation/decode 19. The callback mean was 163. In multi-instance workloads, publish (SVG attribute writes) was the largest JavaScript stage in all three engines at 41–51% of the callback. Wasm evaluation was 6–17%. Single-instance callbacks ranged from Crystal (289 µs) to Particle (533 µs) in Chromium. Block (418 µs) spends more of its time in prepare and stage. Style, layout and paint added work outside the callbacks: Chromium style recalculation was 1.6 ms per frame at 32 instances.
- Paused, reduced-motion, zero-size, hidden and static (amplitude-zero Wave, fixed camera) conditions registered no Host frame callbacks after settling. Their main-thread time (0.82–0.97 ms per frame) matched the empty control. Destroying every handle left no cleanup diagnostics or residual entries in any of the 269 frame windows. No page errors were recorded.
- Chromium's DOM counter rose by about 20 nodes per mounted mixed instance. Because it counts live node objects, detached but retained surfaces are included.

## Candidates

### Canvas 2D for the four catalog presets (research only)

The [prototype](../../experiments/renderer-d4/canvas-surface.ts) replaces only the catalog SVG surface. It consumes the same evaluated, admitted and serialized frame with the same fit, order, palette and opaque fills. It also adds the content size to the staging. Block and Orbit stay SVG.

Recorded criteria: a Chromium main-thread reduction of at least 25% at 8 and 32 catalog instances; no Firefox or WebKit pacing regression; and matched-pose output that differs only at antialiased edges.

| Engine | Catalog workload | SVG browser CPU / frame | Canvas browser CPU / frame | Pacing change |
| --- | --- | ---: | ---: | --- |
| Chromium | 8 × 48 px | 7.9 ms | 4.9 ms | 60 Hz both; main thread 4.5–5.6 → 2.5–3.1 ms |
| Chromium | 32 × 48 px | 16.5 | 9.8 | 60 Hz both; main thread 10.8–11.5 → 5.7–7.1 ms |
| Chromium | 8 × 160 px DPR 2 | 9.8 | 9.5 | 60 Hz both |
| Firefox | 8 × 48 px | 17.1 | 9.4 | unchanged |
| Firefox | 32 × 48 px | 38.3 | 17.1 | rAF p95 33.6 → 17.3 ms; input delay p50 15.5–17.8 → 1.2–1.8 ms |
| Firefox | 8 × 160 px DPR 2 | 16.6 | 9.5 | unchanged |
| WebKit | 8 × 48 px | 31.8 | 28.8 | similar |
| WebKit | 32 × 48 px | 52.2 | 36.0 | rAF p50 20–27 → 16 ms; >20 ms intervals 39–92 → 15–29 |
| WebKit | 8 × 160 px DPR 2 | 103.6 | 113.8 | worse; both ~30 Hz |

In mixed workloads where Block and Orbit remained SVG, the benefit mostly disappeared: Chromium 8 mixed 9.5 → 9.3 ms and 32 mixed 17.5 → 16.1 ms; Firefox 16.5 → 15.4 and 40.0 → 31.4 ms; WebKit 33.5 → 33.0 and 54.9 → 47.1 ms. At matched paused poses, 943 of 18,715 inked pixels differed at DPR 1 (maximum channel difference 34) and 2,277 of 70,373 at DPR 2 (maximum 67, nine pixels above 32), all at edges. The criteria were met for catalog-only pages in Chromium and Firefox. They were not met for WebKit at large DPR 2 slots, nor in mixed pages.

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

The multi-instance criterion was met in all three engines, with one request per page. The single-instance guard was not met in Chromium (+5.7 ms median; ranges 17.9–29.2 vs 26.4–29.9) or WebKit (+5.2 ms over a wide range). That result is inconclusive with five runs. Sharing also changes resource lifetime and abort behavior: a module outlives activations, and superseding one activation can no longer abort a shared fetch. It also removes the per-activation fetch that the existing D3 stale-initialization test uses to delay one replacement. **Not integrated.** See ADR-0007 for the scoped amendment it would need.

One WebKit run of this variant hit a 30 s Playwright navigation timeout after 22 of 30 rows. A complete rerun succeeded and is the recorded result; the timeout was not reproduced.

### Shared WebGL2

Not prototyped. The measured per-frame JavaScript and Wasm work is small. A per-slot Canvas 2D surface already captures the available presentation savings without a document-wide context failure domain, readback or transfer path. No v0.1.0 lighting, material or arbitrary-geometry requirement exists. The archived [C1 experiment](../../experiments/shared-renderer/README.md) remains the relevant historical evidence.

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
- Callback, submission and canvas API return are CPU-side boundaries. Browser CPU includes all processes at 10 ms granularity. GPU work on real hardware is not represented.
- Windows are 3 s. Firefox and WebKit candidate rows have 1–3 repeats. Two short esbuild rebuilds overlapped Chromium single-instance baseline rows; those rows are low-load and the rebuilt baseline bundles were byte-identical.
- Resident memory, long-duration behavior, native zoom/display migration and assistive technology were not observed.

## Reproduce

From the repository root, after the locked setup in the [development guide](../../../docs/development.md#private-motion-playground) (orbit-d1 Wasm build, `npm --prefix packages/web ci`, Playwright engines):

```sh
node research/experiments/renderer-d4/build.mjs
bash research/experiments/renderer-d4/run-baseline.sh
bash research/experiments/renderer-d4/run-candidates.sh
bash research/experiments/renderer-d4/run-cpu.sh
node research/experiments/renderer-d4/visual.mjs research/evidence/phase-4d-d4/visual
python3 -B research/experiments/renderer-d4/summarize.py research/evidence/phase-4d-d4/raw > research/evidence/phase-4d-d4/tables.md
```

The full sequence takes about 35 minutes on the environment above. Run it on an otherwise idle machine; the scripts run sequentially by design.
