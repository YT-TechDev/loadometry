# Phase 6A software record

Baseline `43c9f518d02ce4f343bc6155cc9824203face6d4` and tree `8da2eae4e996cc2bd82b4b87a0634b7b4c1459af`. [PR #21](https://github.com/YT-TechDev/loadometry/pull/21) is integrated and its [main CI](https://github.com/YT-TechDev/loadometry/actions/runs/48604385640) succeeded.

## Package boundary

The [Playground build](../../../examples/playground/build.mjs) reproduced the [four fixed SHA-256 values](../../../examples/playground/artifact.json) on Linux x86-64 with Node 24.22.3, npm 11.19.1, esbuild 0.27.2 and Rust 1.88.0. The checkout's original copied sources were mode 0600. The first archive differed despite the matching Wasm, ESM and declarations. Restoring the eight copied inputs to 0644 and rebuilding with `umask 022` produced the required tarball. The build verified all ten allowed files, three public exports, and the absence of runtime dependencies and test probes. The smoke runner hashed the served runtime and matched it to the packed public entry.

## Targeted validation

- Packed Node checks passed 10 of 10. Web typecheck, lint and deterministic tests passed (10 test suites, three existing informational lint diagnostics).
- The Playground smoke exercises all six gallery presets, geometry and camera fields, both configure paths, JSON round-trips and rejected edits, delayed recreation, explicit lifecycle controls, repeated same-container cleanup, actual slot sizes, responsive layout, theme/background changes, reduced-motion pixels, a 32-instance workload, Stop, Resource Timing and downloaded evidence.
- Fixture coverage includes strict CSP, zero and non-square resize, container removal, repeated activation/destruction, same-origin iframe mount/removal and Back navigation. Chromium 145.0.7632.6 restored via `pageshow.persisted=true`, reported the emulated reduced-motion change made while away, and had stable post-restore slot pixels. Firefox 146.0.1 and WebKit 26.0 passed the smoke and reported `pageshow.persisted=false` with the regular Playwright drivers. WebKit ran with missing shared libraries supplied from workspace-local Debian packages. The Playwright system library-cache preflight was skipped for that local run after resolving the libraries. No browser scenario or assertion was skipped.
- The PR's Rust Core workflow runs the Playground smoke in its existing package job. Candidate CI status is recorded on the Draft PR.

## Representative captures

- [Desktop Explore, all six thumbnails and the Block preview](explore-desktop.png)
- [390 CSS px mobile layout, light interface and dark Crystal preview](explore-mobile.png)
- [Measure, completed 32-instance Helix software smoke](measurement.png)

The captures are from pinned headless Chromium on Linux. The numeric readout is a smoke observation. It does not establish physical cadence, throughput, supported workload limits, hardware performance or release criteria. Use the [Phase 6B physical qualification proposal](../../../docs/phase-6b-qualification.md) for native and physical follow-up. The historical Firefox restoration timeout remains undetermined. WebKit's BFCache reduced-motion re-read remains **BLOCKED / NOT VERIFIED**. Production and release remain **NOT QUALIFIED**.
