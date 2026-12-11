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

### Evidence contract and analysis

The [version 1 JSON Schema](../examples/playground/measurement/evidence-v1.schema.json) describes one trial per record. Phase 5E and published v0.1.0 use the same structure and metric definitions. The validator checks the complete artifact identity against the corresponding local manifest, including the different tarball hashes. Validation reads the supplied file without migrating or rewriting it. Screenshot-only observations remain historical evidence and cannot be recomputed by this tool.

| Field | Record version 1 meaning |
| --- | --- |
| `artifact` | Source baseline commit, tree, package version and SHA-256 of the ESM entry, declarations, embedded Wasm and packed archive. |
| `parameters` | The normalized configuration, requested instance count, square slot side in CSS pixels, delay, warm-up, measurement duration and submission timeout in milliseconds. |
| `environment` and `raw.events` | Start and pre-teardown snapshots, plus environment changes observed during the run. Snapshots include wall-clock ISO time, performance time origin, browser identity and hints, viewport, device pixel ratio, visibility, focus and media preferences. |
| `timing` | Milliseconds from the document's performance time origin, sampled with `performance.now()`. `start` precedes creation. `allSubmitted`, `measurementStart` and `measurementEnd` are null when the run never reached those boundaries. `end` is the time observation stopped, before destroy calls. |
| `raw.callbackTimestampsMs` and `raw.intervalsMs` | The rAF timestamp argument from callbacks admitted to the window, and consecutive differences. Admission uses `performance.now()` read inside the callback. The document timeline and the performance clock share an origin, and their readings within a callback can differ. |
| `raw.callbackClock` | Optional v1 clock evidence. `observedAtMs` holds one `performance.now()` reading per sampled callback. Its first value equals the measurement start and, for a finished window, its last equals the measurement end. The observer stops on the first sample that reaches the requested duration. `timelineEndMs` records the document timeline at observation end and bounds the rAF timestamps on that timeline. Null indicates that the timeline reading was unavailable or no callbacks were sampled. |
| `raw.instances` and `raw.teardown` | Instance creation and show call durations, show-request timestamp, polled public states and first observed submission time, plus synchronous destruction duration, pre/post states, diagnostics and slot emptiness. `showCallMs` can be omitted when show throws. Submission latency is the observed timestamp minus the show-request timestamp. |
| `raw.longTasks` and `raw.packageResources` | Long Tasks entries overlap the interval from measurement start to end of observation. Null means the observer was unavailable. An empty array means the observer recorded no overlapping entries. Package Resource Timing preserves available browser fields for the ESM entry. An empty array means no entry was available. |
| `derived`, `outcome`, `skipped` and `limitations` | Callback and submission sample counts and summaries, observed task count, actual window durations, teardown count, terminal state and observation caveats. Empty sample sets have a count of zero and null median, p95 and p99. Missing durations and task counts remain null. |

The browser collects observations in `site/measure.ts`. The DOM-independent modules in [`measurement/`](../examples/playground/measurement/) define workloads, compute statistics from observations, validate structural and timing invariants, and compare compatible trials. The offline command uses Node.js 24 or newer and reads only local files. Build the Playground first to supply the qualified ESM. The command verifies the local ESM SHA-256 before importing those exact bytes and runs its public `normalizeConfig` against the recorded configuration. The Phase 5E and published manifests pin the same ESM hash, so the same normalizer covers both attributions. The command fails if the entry is missing or has changed.

```sh
node examples/playground/analyze.mjs validate trial-a.json trial-b.json
node examples/playground/analyze.mjs compare trial-a.json trial-b.json
```

Validation emits JSON with each trial's status, independently recomputed statistics, skips, unavailable observations and warnings. Legacy v1 records have no `raw.callbackClock`. Their window bounds cannot be verified across clocks. The validator warns when a legacy rAF timestamp exceeds `timing.end` and preserves the record as readable evidence. Firefox can legitimately report a rAF timestamp ahead of the performance clock at observation end. Well-formed interrupted, stopped, timed-out or failed trials can be valid partial results. Cleanup diagnostics also make a trial partial. Malformed input exits with status 1. Comparison additionally exits with status 1 for partial, duplicated, uncorroborated or incompatible trials. Each trial must have validated callback observation times in `raw.callbackClock` and an available document timeline boundary in `raw.callbackClock.timelineEndMs`. Legacy v1 trials remain readable with per-trial statistics and any timing warnings. Comparison reports the missing evidence or unavailable boundary for each affected trial and omits the aggregate summary. It also checks exact artifact and normalized workload equality, matched start/end and event-time environment fields other than the clock/date, stable foreground visibility and focus, and matched Long Tasks and Resource Timing availability.

Each comparison reports the per-trial sample counts and statistics. For callback intervals, observed submission, create calls and destroy calls, it reports the median of trial medians, the median of trial p95s, and the median of trial p99s. Each contributing trial has equal weight. Each summary lists its contributing trial count, uses null when there are no contributors, and keeps samples in their original trials. No samples are removed as outliers.

### Repeat a workload

The shared workload descriptor covers Block, Orbit, Helix, Crystal, Wave and Particle, each with counts 1, 2, 4, 8, 16 and 32 and square sides of 24, 32, 48, 64, 128 or 256 CSS px. These are experimental parameters. Delay is 0–60,000 ms, warm-up is 0–30,000 ms, and the measurement window is 100–60,000 ms, in integer milliseconds. Each workload uses one normalized configuration. Its repetition count is a positive integer. The manual interface runs one repetition per Start. Save each record separately. The software regression set exercises delayed Block ×1 (80 ms delay, 0 ms warm-up, 100 ms measurement, twice) and Helix ×32 (0 ms delay, 100 ms warm-up, 400 ms measurement, once), both in 64 × 64 CSS px slots.

For repeated comparisons, keep the page visible and focused, keep reduced-motion and forced-colors settings fixed, and match the viewport, device pixel ratio, artifact and full workload. Independently confirm the exact browser version and device, the power source and mode where known, and cache preparation and competing activity. Browser-identifying fields and hardware hints may be coarse, and power conditions are outside the record. Keep independently known conditions with the trial files and record unknown conditions as unknown.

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
node --test examples/playground/measurement.test.mjs
node examples/playground/smoke.mjs
```

The build tests exercise deterministic output, offline archive reuse and rejection of missing or altered archives. The measurement tests cover statistical references, malformed records, partial trials, historical v1 attribution and comparison. The browser smoke checks version 1 downloads, repeatability of workload parameters, manual stop, synthetic page-hide interruption, configuration editing, lifecycle actions and controlled-host CSP. Set `PLAYGROUND_ENGINES` to a comma-separated subset when an engine is unavailable. On CI the browser install includes OS dependencies. Set `PLAYGROUND_SCREENSHOTS` to a capture directory for the representative Chromium images. Playwright's regular Firefox and WebKit modes may report a normal reload during the Back sequence. The [existing package BFCache harness](../packages/loadometry/test/bfcache.mjs) documents dedicated restoration drivers. See the [Phase 6A software record](../research/evidence/phase-6a/README.md) and [Phase 6B procedure](phase-6b-qualification.md).
