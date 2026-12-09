# Phase 4D-C1 · Shared renderer PoC

Archived from [PR #10 at its final head](https://github.com/YT-TechDev/loadometry/tree/9e5e79f9d1cc4590aa258f92e09f2492918cb91c/tools/shared-renderer-poc). Only relocation-related paths in this README and the runner's Playwright resolution path have been updated. The measurements and conclusions below are historical observations; the relocated runner has not been remeasured. This is research-only, not an adopted production backend.

The baseline is `283562b8cd580ec0b2d5258cb7b41a1e99233ee1`. The experiment lives under `research/experiments/shared-renderer` and uses a standalone page. The Block geometry follows the eight-piece motif with a simplified experimental pose generator and contact box. Orbit uses two rings of solids and Particle uses 32 opaque solids on a moving sphere. The demo separates object motion and Euler camera controls. None of the fixture geometry or timing is a qualification candidate for the accepted evaluator and fixed-view SVG path.

## Run the experiment

From the repository root with Node 24.22.3:

```sh
npm --prefix packages/web ci
npm --prefix packages/web exec -- playwright install --with-deps --only-shell chromium
node research/experiments/shared-renderer/measure.mjs > shared-renderer.jsonl
```

For interactive use, run `node research/experiments/shared-renderer/measure.mjs --serve` and open the printed loopback URL. Install full Chromium with `npm --prefix packages/web exec -- playwright install --with-deps chromium` before a headed automation run. The app button increments an application-owned counter. Select an individual slot to vary camera or object motion and pause it. `--hardware` leaves the Chromium adapter selection to the browser and `--headed` uses a visible browser with a display. Save separate logs and actual adapter names for those conditions. Run with a foreground page, fixed CPU/power mode and an idle machine.

The automated script uses one Chromium browser, a 1440 × 1100 viewport, DPR 2 and SwiftShader by default. It first checks the three motifs, reversed-order and depth-disabled overlap probes with three camera rotations, independent motion, pause, non-square resize, scroll, zero and oversize slots, stale frames on same-slot remount, DPR 2 → 1 → 2 and reduced-motion transitions. It then runs the nine count × size combinations (1, 8 and 32 slots at 24, 48 and 160 CSS px) once each. Each window follows 20 warmup rAFs and includes ten Playwright clicks spaced by at least 75 ms. Zero slots provide an application-only control. The 1-slot workload is Block, and 8 and 32 slots cycle Block, Orbit and Particle. Scrolling is verified separately and offscreen slots continue drawing. The last probes check terminal context loss via `WEBGL_lose_context` where available and normal explicit disposal on a fresh document.

One sample describes one batch. Render time includes viewport/scissor clear, uniform updates, procedural motif generation and draw-call return. Transfer time includes backing resize when needed and synchronous `drawImage` return. Rotation math outside the render timer, dispatch and accounting contribute to total callback time. Context/size checks and stage timers add overhead. Synchronization deferred from drawing may be charged to transfer or later browser work. These measurements give CPU wall time at API boundaries with no GPU timer, compositor completion or physical presentation. The rAF callback start intervals measure scheduling. Click event timestamp to DOM update and driver click round trip are different observations. The latter includes Playwright overhead and neither measures hardware input-to-photon latency. The log records sample counts, medians, p95 and maxima. Treat the 10-click quantiles as descriptive.

## Completed-frame transfer

| Method | Practical costs and ownership |
| --- | --- |
| Detached WebGL2 canvas → Canvas 2D `drawImage` | Selected. A same-task cropped draw immediately publishes one independent slot from the reusable scratch surface. No intermediate bitmap lifetime or queue. The browser can copy, synchronize or defer work internally. |
| OffscreenCanvas `transferToImageBitmap` → `bitmaprenderer` | Useful if drawImage proves costly or inadequate on target devices. Transfers bitmap ownership to the receiver and needs explicit closure of unconsumed frames. A frame-sized bitmap is needed per transfer, or cropping requires another step. Platform support and backing allocation need measurement. |
| `createImageBitmap` → Canvas 2D or bitmaprenderer | Async capture adds completion order, obsolete bitmap closure and backpressure concerns. Limit in-flight work before testing it. The single scratch surface would need a clear snapshot boundary before reuse. |
| `readPixels` → `putImageData` | Explicit CPU readback can wait for drawing and stages pixel data in JS. It also needs row orientation handling and separate alpha conventions. Keep it for diagnostic probes and explicit compatibility experiments. |

The runner counts distinct WebGL2 context objects returned by the fixture document's canvas calls. The fixture uses one document-owned context and one reusable 320 × 320 scratch surface. It clears color and depth for each slot, then copies only that slot's rectangle. Each child has its own Canvas 2D backing, sized by its content box and DPR. It checks mount identity, observed size revision, DPR and render eligibility immediately before copy. The forced stale-frame test retires the old registration between draw and copy. Pause holds motion and a size/view change can request a single redraw. Destroy synchronously removes the child and resets its backing. Disposing disconnects listeners and observers, releases owned GL handles and requests context loss when the extension exists. An unexpected context loss retires all slots for the document. Recovery requires reloading the test page. Handle counts and removal show logical ownership and say nothing about driver memory retention.

## Observations

[Completed run 48224030327](https://github.com/YT-TechDev/loadometry/actions/runs/48224030327) tested commit `5dc5cc61a5234a8efcc6cf39d9478d333e6dc1c1` before the temporary measurement workflow was removed. It used GitHub-hosted Ubuntu 24.04 with four available CPUs, Node 24.22.3 and headless Chromium 145.0.7632.6 via ANGLE/Vulkan SwiftShader. The first attempt stopped before timings because clearing the CDP override did not return DPR to 2. The completed run explicitly set both DPR values.

The functional checks passed, including the depth-disabled control, DPR-only invalidation on paused slots and the reduced-motion transition. The runner observed one distinct WebGL2 context throughout remounts and all loads. The injected old-generation frame was rejected once. Simulated context loss and normal disposal both left zero mounted canvases, owned GPU handles or pending renderer frames. After the last slot was removed but before disposal, the idle document kept its one context and five owned GL handles for reuse.

Times are p50 / p95 in ms, using one window per row. Zero-duration samples can fall below timer resolution. The app-only control has no renderer batches and retains the document context.

| Slots | CSS edge | Batches | Render | Transfer | Total callback | rAF interval | Click event → DOM | Driver click |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 0 | 48 | 0 | — | — | — | — | 0.4 / 0.8 | 23.73 / 30.384 |
| 1 | 24 | 64 | 0 / 0.1 | 0 / 0.1 | 0.1 / 0.2 | 16.7 / 16.9 | 0.4 / 0.5 | 24.853 / 41.315 |
| 1 | 48 | 61 | 0 / 0.1 | 0 / 0.1 | 0.1 / 0.2 | 16.6 / 16.9 | 0.4 / 0.5 | 25.252 / 28.727 |
| 1 | 160 | 67 | 0 / 0.1 | 0 / 0.1 | 0.1 / 0.2 | 16.6 / 16.9 | 0.5 / 0.8 | 41.32 / 42.267 |
| 8 | 24 | 69 | 0.1 / 0.2 | 0.2 / 0.6 | 0.3 / 0.7 | 16.7 / 17 | 0.4 / 0.5 | 40.859 / 43.21 |
| 8 | 48 | 69 | 0.1 / 0.3 | 0.2 / 0.5 | 0.3 / 0.7 | 16.7 / 17 | 0.5 / 1.3 | 40.619 / 43.532 |
| 8 | 160 | 54 | 0.1 / 0.3 | 0.2 / 0.4 | 0.3 / 0.6 | 26.7 / 29.7 | 0.6 / 1.4 | 58.018 / 68.915 |
| 32 | 24 | 41 | 0.4 / 0.6 | 0.6 / 1 | 1 / 1.3 | 35.4 / 38.6 | 1 / 1.7 | 64.57 / 74.885 |
| 32 | 48 | 40 | 0.4 / 0.7 | 0.7 / 2.8 | 1.1 / 3.6 | 40.2 / 44.2 | 0.5 / 1.3 | 84.35 / 95.191 |
| 32 | 160 | 30 | 0.4 / 0.8 | 0.7 / 2.7 | 1.2 / 3.2 | 79.7 / 82.7 | 0.5 / 1 | 162.172 / 168.548 |

At eight 48 px slots, the rAF interval p95 was 17.0 ms and the transfer call p95 was 0.5 ms. Eight 160 px slots reached a 26.7 ms median interval. At 32 slots, the median was 35.4–79.7 ms across sizes. For 32 × 160 px, the callback and rAF p95 values were 3.2 and 82.7 ms, respectively. CPU call timings leave most of that interval outside the measured callback. This run cannot attribute the remainder among rasterization, compositor and virtual machine scheduling. The driver click round trip had a 162.2 ms median in that row alongside a 0.5 ms median from click event timestamp to synchronous DOM update. The DOM interval omits delays before browser dispatch. Observations at the same nominal pixel count also differed (8 × 48 and 32 × 24), so a pixel cap alone misses per-slot work.

Conditions without WebGL2 with depth, Canvas 2D, ResizeObserver and media query listeners are outside the fixture's support. A drawable slot over 320 backing pixels on either axis is blank, including a 160 CSS px slot above DPR 2. Physical GPUs, native Safari, Firefox and mobile were not run. Neither native display presentation nor long-duration resource behavior was observed.

## Existing SVG evidence

The Phase 4C-B integrated Block SVG study found that geometry/serialization, SVG staging/publish and browser style/layout grew with the number of slots. Its Chromium full-callback median across instrumented trials was 0.27 / 1.00 / 2.95 ms per tick at 1 / 8 / 32 slots. Its workloads used the accepted Block path and a different environment, timing boundary and procedure. The shared renderer observes mixed solid geometry, a different amount of pixel work and a single batch callback. The observations cannot establish a relative speedup. [Phase 4C-B report](../../architecture/evidence/phase-4c-b/report.md#c-実-svg-のフレーム処理)

## Recommendation

Keep the existing SVG path for v0.1.0 Block. Reserve the shared WebGL2 plus Canvas 2D strategy for opt-in experiments with arbitrary cameras. Treat context loss as a document-wide failure domain. The experimental safety ceiling is 32 slots and 320 × 320 physical pixels per slot, at most 3,276,800 destination pixels (12.5 MiB of nominal RGBA8 alone). Browser copy, compositor, driver and depth storage are additional. The ceiling bounds the stress fixture and does not certify that workload for use.

Use one WebGL2 context, at most eight moving slots, at most 320 physical pixels per backing axis and an aggregate moving pixel budget of 102,400 per document as provisional admission limits for the next decision. That permits eight 48 CSS px slots at DPR 2 or one 160 CSS px slot at DPR 2. Keep the same aggregate ceiling for retained backings in any follow-up or separately bound retained/paused surfaces. The 8 × 48 and 1 × 160 observations support trying these conservative guardrails on this software configuration. The 32 × 24 row has the same nominal pixel count as 8 × 48 and a substantially longer frame interval, which motivates the separate slot cap. Hardware performance, accessibility presentation, native Safari, Firefox, mobile GPUs, high-DPR 160px slots, native zoom/display migration, and long-running resource retention require separate observations. No production adoption or fallback implementation is proposed by this PR.
