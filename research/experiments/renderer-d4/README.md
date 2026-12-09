# Phase 4D-D4 renderer and runtime harness

This research harness measures the integrated D3 runtime and bounded candidates against it. It is not a production renderer, a package entry or an adopted integration profile. Results and interpretation are in [phase-4d-d4 evidence](../../evidence/phase-4d-d4/README.md). The decision proposal is [ADR-0007](../../../docs/decisions/ADR-0007-renderer-runtime-direction.md).

## Files

| File | Role |
| --- | --- |
| `bootstrap.ts` | Inlined parser-blocking entry with the same shape as `packages/web/test/browser/runtime-bootstrap.ts`. It performs early R3 enrollment and creates the private factory. Only `createLoader` is passed to the application. |
| `probe.ts`, `bootstrap-probe.ts` | Measurement-only timestamps with bounded sample arrays. Results are exposed read-only to the runner. |
| `build.mjs` | esbuild bundles. Variants are produced by exact single-occurrence anchor replacements in memory (the pattern of `packages/web/test/browser/performance/instrument.mjs`). Tracked sources are never modified. |
| `canvas-surface.ts` | Research Canvas 2D surface for Helix, Crystal, Wave and Particle. It uses the same staged frame, fit, order and palettes as SVG. |
| `server.mjs`, `index.html`, `app.js` | Loopback cross-origin-isolated page. The application owns layout, a 200-row list and a click target. |
| `measure.mjs` | Footprint, initialization and frame-window runner. Emits JSON Lines. |
| `run-baseline.sh`, `run-candidates.sh`, `run-cpu.sh` | Sequential campaigns. Candidate runs alternate AB/BA order. |
| `visual.mjs` | Actual-runtime captures and the SVG/Canvas pixel comparison. |
| `summarize.py` | Deterministic Markdown tables from the raw results. Workloads are classified as empty control, single-preset, four-preset catalog-only or six-preset mixed by replaying the `app.js` mount rule. |
| `test_summarize.py` | Regression check for that classification: `python3 -B research/experiments/renderer-d4/test_summarize.py` |

## Variants

| Variant | Change against the fixed baseline |
| --- | --- |
| `plain` | None |
| `probe` | Timestamps around Host evaluate, admit, prepare, stage, publish and callback; the Wasm evaluator call; track reduction; compilation and instantiation |
| `canvas` | `loader.ts` imports `canvas-surface.ts` instead of `catalog-surface.ts`. `prepareCatalog` also stages the content width and height. |
| `attrcache` | `catalog-surface.ts` skips an attribute write when its string equals the last value written to that node |
| `modshare` | `browser-loader.ts` keeps one in-flight or completed compiled module per factory. Each activation still creates its own Instance and checks its own abort signal. A failed compilation is not cached. |

The Canvas surface captures `createElement`, `getContext`, the 2D drawing methods and the `devicePixelRatio` getter when the bootstrap bundle evaluates. A production backend would need these in the enrolled realm under an approved R3 amendment. It sizes its backing store from the staged CSS content box times the current DPR, capped at 4096 device pixels per axis. It clears and redraws on each publication. On withdrawal it detaches synchronously, and on release it zeroes the backing store. It does **not** observe DPR-only changes, browser zoom or context loss. Its commit sequence and lifecycle are not qualified.

## Run

Use the commands in the [evidence reproduction section](../../evidence/phase-4d-d4/README.md#reproduce). The harness resolves esbuild and Playwright from `packages/web/node_modules` and reads `target/web-wasm-orbit`. Bundles are written to the ignored `target/renderer-d4/`. Run from the repository root, because esbuild records relative paths in the unminified bundle. `measure.mjs` reads `/proc` for CPU time of processes whose command line contains `pw-browsers`, so that metric is Linux-only. It does not verify process ownership; see [CPU accounting](../../evidence/phase-4d-d4/README.md#cpu-accounting).
