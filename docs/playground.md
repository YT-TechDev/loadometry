# Loadometry Playground

The Playground uses the exact [published loadometry@0.1.0 tarball](../examples/playground/published-artifact.json) from the [v0.1.0 publication record](publication-checklist.md#v010-publication-record). It serves the packed ESM entry byte for byte and uses the packed configuration schema to populate the editor. The Explore, Measure, fixture and shared modules pass strict TypeScript checking against the packed declarations. The app uses the repository's locked TypeScript, esbuild and Playwright development tools.

The [private Phase 5E manifest](../examples/playground/artifact.json) identifies the original artifact for the [Phase 6A software record](../research/evidence/phase-6a/README.md) and [Phase 6B device evidence](phase-6b-evidence.md). New Playground downloads identify the published release using the existing version 1 record fields.

## Build and run

From the repository root, use Node 24.22.3 (npm 11.19.1), `tar` and the checked-in Web lockfile.

```sh
npm --prefix packages/web ci --ignore-scripts
node examples/playground/build.mjs
node examples/playground/serve.mjs
```

On the first build, the builder downloads the pinned registry URL and caches the verified archive at `target/playground-package/loadometry-0.1.0.tgz`. Later builds verify and reuse that cache. To build offline using an archive you already have, install the locked development tools in advance and set `PLAYGROUND_ARCHIVE` to the local archive path. A missing explicit archive or an identity mismatch fails the build. The archive size, SHA-256 and npm integrity are checked before extraction. The build also checks the package allowlist, public exports and the qualified Wasm, ESM and declaration hashes.

```sh
PLAYGROUND_ARCHIVE=/path/to/loadometry-0.1.0.tgz node examples/playground/build.mjs
node examples/playground/build.mjs --typecheck
```

`--typecheck` verifies the artifact and checks the Playground with `strict` and `noEmit`. Both commands resolve declarations and the editor schema from the verified archive.

Open `http://127.0.0.1:3000/`. Set `PLAYGROUND_PORT` to use a different port. For an authorized local-network device test, bind to the device-accessible interface with `PLAYGROUND_HOST`. A remote, controlled network test requires a separately approved environment. All routes use a CSP with same-origin external scripts and styles and `'wasm-unsafe-eval'`. The static output is generated in `target/playground/`, with only the packed runtime entry under `vendor/`.

### Explore

Open **Explore** for the six preset previews. Closing the gallery or scrolling cards out of view releases their loaders. Select a preset to apply its defaults. Edit geometry, object motion, playback and any supported camera fields, then choose **Configure**. `normalizeConfig` is authoritative, including the Orbit spacing rule and paths that require ping-pong. A rejected draft leaves the applied configuration intact. Use **Reset to defaults** to restore the selected preset. **Import / export JSON** accepts pasted configuration and exports the normalized applied configuration to the editor or a file.

The preview uses CSS pixel sizes without scaling down oversized containers. Scroll the preview canvas to inspect custom sizes that exceed it. The background and interface controls affect the Playground only. The package follows the system reduced-motion preference. The lifecycle controls invoke the public methods and display public state and cleanup diagnostics. Structural edits (preset or eligible count) withdraw the current presentation and restart activation. Non-structural edits preserve the timeline. **Reset motion** returns to the configured starting phases. Set delay under **Creation options**, then use **Recreate & show** to create a new handle with that delay. See the [public API reference](reference/public-api.md#loader).

### Measure and export

Open **Measure** to run one isolated workload of 1, 2, 4, 8, 16 or 32 instances. Pick a slot size and delay, set warm-up and measurement durations, then start. The same normalized configuration is used for every instance. Paste a custom configuration to override the preset selector. Each run has a submission deadline of configured delay plus ten seconds. Warm-up starts after every instance has been observed as submitted. The first rAF callback at or after the warm-up boundary starts the sampling window. The first callback at or after the requested end closes it. **Stop**, leaving the page, or losing page visibility destroys the workload and retains a partial result in the current page when available.

**Download evidence** saves the latest run as local JSON. It includes artifact identity, clock origin, environment snapshots, workload parameters, per-instance creation and show call times, first observed submission, callback timestamps and raw intervals, observed long tasks and package Resource Timing, teardown observations, and the result and limitations. The median uses the middle pair for an even count. p95 and p99 use nearest rank. Time from `show()` to observed `submitted` includes configured delay, asynchronous startup and observer scheduling. Long-task entries can overlap either boundary, and unavailable APIs or observations are marked in the record. Browser-supplied hardware fields are hints, and null indicates information the browser did not supply. Entries with zero bytes or timing fields can reflect caching, privacy or browser restrictions. The Wasm is embedded in the ESM.

A callback interval is a browser scheduling observation. The Playground cannot verify displayed or rendered frames, exact hardware, physical refresh, CPU or GPU utilization, or memory use. The observer adds work of its own. Off-screen slots, focus, viewport, power and system preferences can affect runs. Clean teardown observations cover public state, diagnostics and the vacated container. Records remain local.

### Browser fixtures

| Route | Procedure |
| --- | --- |
| `/fixtures` | Start a loader and toggle zero or non-square size, remove its container, or destroy it explicitly. Repeat exercises ten immediate show/destroy cycles on one container. Use delay and manual timing to cover other activation stages. |
| `/fixtures` → `/fixtures/away` | Navigate away, change system reduced motion if required, then go Back. A `pageshow` with `persisted: true` and the same load ID establishes cache restoration. A fresh load ID with `persisted: false` is a reload or new document. Switch tabs separately to exercise visibility. |
| `/fixtures/frame` | Mount or remove a same-origin child using the parent fixture controls. Set the parent's delay input before mounting to remove it while delayed. The child enrolls its own realm and reports observed states to the parent. |
| `/fixtures/csp` | Start and destroy all six presets under the response CSP. Check actual pixels, submission status, observed policy violations and the console as applicable. |

Use **Download fixture log** to retain the recent event history. A fresh document starts a new log. Save a separate before record or screen recording if a reload is possible. The log captures event state and preference. To establish whether the loader respected the restored setting, compare the visible pose and motion across frames.

## Software smoke

```sh
npm --prefix packages/web exec -- playwright install chromium firefox webkit
node --test examples/playground/build.test.mjs
node examples/playground/smoke.mjs
```

The build tests exercise deterministic output, offline archive reuse and rejection of missing or altered archives. The browser smoke checks version 1 downloads, configuration editing, lifecycle actions and controlled-host CSP. Set `PLAYGROUND_ENGINES` to a comma-separated subset when an engine is unavailable. On CI the browser install includes OS dependencies. Set `PLAYGROUND_SCREENSHOTS` to a capture directory for the representative Chromium images. Playwright's regular Firefox and WebKit modes may report a normal reload during the Back sequence. The [existing package BFCache harness](../packages/loadometry/test/bfcache.mjs) documents dedicated restoration drivers. See the [Phase 6A software record](../research/evidence/phase-6a/README.md) and [Phase 6B procedure](phase-6b-qualification.md).
