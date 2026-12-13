# Phase 8F-2 F06 pilot (camera command path)

**Pilot only. Not qualification evidence, not a PASS/FAIL verdict and never to be pooled with a qualification attempt.** The [F06 protocol](../../../docs/specifications/v020-design/performance-protocol.md) requires a separate pilot to fix warm-up, batch boundaries, timer resolution and instrumentation overhead before a preregistered 30-pair attempt; this is that bounded pilot for the Phase 8F-2 Host integration.

## Design

[`pilot.mjs`](pilot.mjs) runs in Node with the actual release Wasm and the real runtime loader and Host over the test fixture platform (fake 160 px surface, controlled logical time):

- **A**: legacy runtime loader (the `createLoader` path), Orbit count 8.
- **B**: camera runtime loader (the `createCameraLoader` path) with an orientation-only interior transition (60 s duration, zoom kept at the configured 1 so staging work matches A).
- **Bz** (descriptive, outside the pairs): an interior transition that also changes zoom, so the zoom-dependent staging is rebuilt every frame.
- **Admission** (descriptive): synchronous `transitionCamera` retargets on a running segment (admission, one clock read, one pose sample, commit).

Each batch uses fresh loaders, discards 200 warm-up frames and times 300 whole frames at 16 ms logical steps with `process.hrtime.bigint()`. Six pairs (3 AB, 3 BA) are ordered by the protocol's Fisher–Yates shuffle with xorshift32 seed 805202 (schedule BA, AB, BA, AB, BA, AB). `--spatial` configures `yawDeg: 30` for both sides so A also takes the legacy spatial-camera evaluation.

## Recorded runs

Node v24.22.3, Linux 6.18 x64, 4-vCPU Intel Xeon 2.10 GHz cloud container, release Wasm SHA-256 `927ebdbe7e04d47bc5cbb711afd58a2dbe5e41e3052190d57d425e81ecee3655` (45,285 B). Raw per-frame nanoseconds are in [`pilot-default.json`](pilot-default.json) and [`pilot-spatial.json`](pilot-spatial.json).

| Run | Timer resolution / empty region | A p50 range | B p50 range | Mean batch p95 A → B | Admission p95 range | Bz p95 range |
| --- | --- | --- | --- | --- | --- | --- |
| default view | 42 ns / 50 ns | 12.7–18.9 µs | 29.3–39.4 µs | 22.9 → 63.4 µs (+40.5 µs) | 20.1–36.2 µs | 40.8–88.3 µs |
| `--spatial` | 54 ns / 59 ns | 14.1–19.3 µs | 28.6–37.1 µs | 23.2 → 50.6 µs (+27.4 µs) | 18.1–30.4 µs | 39.2–66.8 µs |

## Observations

- A command-path frame costs roughly 2× a legacy frame in this environment (about +15–20 µs at p50), for orientation-only and zoom-changing transitions alike, so the staging rebuild is not the main term. The extra cost sits in the 8F-1 private evaluator call (transition, composition and ABI validation); the legacy path itself is unchanged (identical frames and Wasm call logs in the actual-Wasm Host harness).
- The descriptive mean p95 differences are below the protocol's default allowance (100,000 ns) and admission p95 is below the command-path allowance (200,000 ns). These are pilot descriptions only: six pairs, one machine, Node rather than browsers, and no bootstrap.
- Batch p95 spread is large relative to the difference (the first batch of each run is the slowest), so a qualification attempt should keep fresh-session batches, add a cooldown and preregister a timing-quality limit. Node's timer resolution (≈50 ns) is far below the measured durations; browser `performance.now()` resolution will not be, and browser profiles need their own pilot.

## Not covered

Browser engines, GPU or paint cost, thermal state, cold first activation and compile, catalog presets and the 30-pair preregistered attempt. A qualification attempt needs an Owner-approved preregistration (O5).
