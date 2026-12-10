# Phase 5A public integration and Wasm delivery evidence

Bounded feasibility evidence for the Proposed [ADR-0008](../../../docs/decisions/ADR-0008-public-api-integration-profile.md) and [ADR-0009](../../../docs/decisions/ADR-0009-package-wasm-delivery.md). The prototype is disposable research code in [experiments/delivery-5a](../../experiments/delivery-5a/README.md). It wraps the unmodified private runtime from main `d94b65c`; no runtime, package manifest, lockfile, frozen artifact or CI file was changed.

These are software observations in headless browsers on one VM. They do not establish physical-device latency, remote network latency, shipping Safari behavior, supported instance counts or release qualification. Production and release remain NOT QUALIFIED.

## Environment

| Item | Value |
| --- | --- |
| Host | Session VM, 4 vCPU, Linux 6.18, software rendering |
| Toolchain | Rust 1.88.0 (locked), Node 24.22.3, Playwright 1.58.2 (locked) |
| Engines | Chromium 145.0.7632.6, Firefox 146.0.1, WebKit 26.0 (Playwright builds, headless) |
| Wasm | `orbit-d1` release build at the repository path: 36,589 B, SHA-256 `74eec1b7c44426943227b6d49734cde1de5659bc93d5245190b12a40a9489ef1` |
| Consumer tools (scratch only) | Vite 8.4.2, React 19.3.1, React DOM 19.3.1, repository-pinned esbuild 0.27.2 and TypeScript |

Pages were served from loopback with `Cache-Control: no-store` and cross-origin isolation headers for timer resolution. Real network transfer was not measured.

## Results

### Module sharing (preregistered)

The [preregistration](../../experiments/delivery-5a/PREREGISTRATION.md) was committed (`12b03b8`) before any timing run and was not edited. The harness commit `382cbb3` preceded the campaign. There were no protocol deviations: 120 runs per engine, none repeated, every round submitted, no page errors. Full tables: [tables.md](tables.md). Raw runs: `raw/init-<engine>.jsonl`.

Cold medians in ms (n = 20 per cell). E decodes and compiles embedded bytes per activation, S shares one compilation per package instance, F fetches and stream-compiles per activation.

| Engine | Single E / S / F | 32 concurrent E / S / F | C1 S/E ≤ 0.70 | C2 paired S−E: median, [d₍₆₎, d₍₁₅₎], L | C3 warm | C4 |
| --- | --- | --- | --- | --- | --- | --- |
| Chromium | 21.6 / 22.2 / 22.3 | 31.7 / 27.0 / 59.4 | 0.852 **fail** | −0.2, [−4.5, 4.6], 3.0 **inconclusive** | pass | pass |
| Firefox | 21.8 / 22.2 / 24.1 | 72.0 / 26.0 / 112.3 | 0.361 pass | 0.1, [−4.8, 9.1], 3.0 **inconclusive** | pass | pass |
| WebKit | 40.4 / 36.1 / 40.2 | 168.1 / 93.7 / 163.3 | 0.557 pass | 1.4, [−6.5, 6.4], 4.0 **inconclusive** | pass | pass |

Preregistered outcome: C1 fails in Chromium, so the rule recommends **not adopting module sharing for v0.1.0**. C2 is inconclusive in every engine: the medians show no single-instance regression, but 20 pairs cannot bound it within L. All five functional checks passed for S in every engine, including peer isolation and stale completion with a compilation held pending ([functional results](raw/functional-chromium.json)).

Observed explanation, not a criterion: embedded compilation is cheap (single-instance medians 0.6, 2.3 and 1.1 ms; decode 1.2, 0.7 and 5.5 ms in Chromium, Firefox and WebKit), so per-activation embedded initialization already removes most of the D4 concurrent cost that came from per-activation fetch. The D4 measurement compared sharing against fetch-per-activation; that is closer to F here than to E.

### Delivery comparison (descriptive)

| Measure | Chromium | Firefox | WebKit |
| --- | ---: | ---: | ---: |
| Single cold F − E (ms) | +0.7 | +2.3 | −0.2 |
| 32 concurrent cold F − E (ms) | +27.8 | +40.3 | −4.8 |
| Fetch + `compileStreaming`, single (ms) | 3.9 | 7.2 | 5.9 |
| Module import median, embedded ≈ external (ms) | ≈5 | ≈10–11 | ≈5 |

Loopback only: a real network adds its own latency to F and to nothing in E.

A separate descriptive decode comparison ([raw/decode.json](raw/decode.json)) found every strategy at or below 4 ms for the first call. `Uint8Array.fromBase64`, available in all three builds, was fastest or tied. In WebKit, an uncurried captured `charCodeAt` loop was slower on repeated calls (2 ms) than a direct loop (0 ms). Firefox and WebKit reported whole milliseconds on that page, so their values are coarse.

### Footprint

From [raw/footprint.json](raw/footprint.json), minified prototype builds:

| Artifact | Raw | gzip | Brotli |
| --- | ---: | ---: | ---: |
| Wasm | 36,589 | 16,380 | 14,219 |
| Embedded package entry (JS + base64 Wasm) | 96,992 | 40,106 | 35,671 |
| External package entry (JS only) | 48,211 | 18,192 | 15,958 |
| External entry + Wasm | 84,800 | 34,572 | 30,177 |

Embedding costs about 5.5 KB more after gzip or Brotli than fetching the separate file, and is one request instead of two. Packed tarballs: embedded 43,044 B (5 files), external 37,420 B (6 files), each containing only `LICENSE`, `README.md`, `package.json` and `dist/`.

### Artifact identity

| Build | Size (B) | SHA-256 prefix |
| --- | ---: | --- |
| Repository path, two fresh target directories | 36,589 | `74eec1b7` (identical) |
| Copied crate at another absolute path, two builds | 36,669 | `4fc62203` (identical to each other) |
| `--remap-path-prefix` only, repository path | 36,573 | `d0f542f2` |
| `--remap-path-prefix` only, other path | 36,573 | `452b6d22` |
| Copied crate as a workspace member at two different paths | 36,549 | `74fca170` (identical) |

The binary embeds absolute source paths in panic locations, and Cargo hashes path-dependency metadata. Remapping paths changes the strings but not the metadata hash. Building the crate as a workspace member made the output independent of the checkout path. This explains why the D4-Q build (36,637 B) differed from the D4 build. The existing experiment crate and its CI-pinned hashes were not changed.

### CSP

[raw/csp-&lt;engine&gt;.json](raw/csp-chromium.json): six paused loaders per page, both delivery variants, seven policies set by response header, all three engines with identical outcomes.

| Policy | Embedded | External |
| --- | --- | --- |
| None | All submitted | All submitted |
| `default-src 'self'` | `initialization` failure (Wasm compile blocked) | Same |
| + `script-src 'self' 'wasm-unsafe-eval'` | Submitted, but `style-src-attr` violations; mounts lose their inline style; Orbit draws nothing visible | Same |
| + `style-src-attr 'unsafe-inline'` | Submitted, identical to no policy | Same |
| + `style-src 'self' 'unsafe-inline'` | Submitted, identical | Same |
| + `connect-src 'none'` | Submitted, identical | `initialization` failure (fetch blocked) |
| + `require-trusted-types-for 'script'; trusted-types 'none'` | Submitted, identical | Same |

WebKit compiled no Wasm under `default-src 'self'` but dispatched no violation event; the other engines reported `script-src`.

The current surfaces write `style` attributes on the mount and, for Orbit, on each disc every frame. Under a strict `style-src` the loader still reports `submitted`, so this is a silent presentation failure. A probe of alternatives on the same pages found `element.style.setProperty`, `style.cssText` and constructed `adoptedStyleSheets` applied under every policy in every engine, while `setAttribute("style")` and a shadow `<style>` element were blocked. Whether the private surfaces can use those mechanisms without weakening H-13 is unverified.

### Packed-tarball consumers

[raw/consumers.json](raw/consumers.json), Chromium only. Each packed tarball was installed into a scratch project outside the repository.

| Check | Embedded | External |
| --- | --- | --- |
| `tsc` with `moduleResolution` bundler, node16, node10 (strict) | pass | pass |
| Node import: three exports, no fetch or timer, `normalizeConfig` works, `createLoader` throws `unsupported-environment` after config validation | pass | pass |
| Native ESM with an import map | 6/6 submitted, typed error | 6/6 submitted |
| esbuild bundle | 6/6 submitted | **6/6 `initialization` failed** (Wasm asset not emitted) |
| Vite build, vanilla and React | pass | pass (Wasm emitted as hashed asset) |
| Vite dev, default and `optimizeDeps.exclude` | pass | pass |
| React 19 StrictMode dev (create, destroy, create on the same container; hide, show, preset change, unmount, remount) | pass, one child, no errors | pass |

**Phase 5A-R1 note (coverage deficiency).** The React rows above checked child counts and lifecycle logs only. They did not check which preset was presented after a change, so they missed a defect in the Phase 5A React example: a preset change while busy left a new hidden handle, and same-preset changes were not applied. The raw data here is unchanged; the corrected pattern and its regression evidence are in [Phase 5A-R1](../phase-5a-r1/README.md#react-regression).

The expected Vite dev pre-bundling problem with `new URL(..., import.meta.url)` did not occur with Vite 8.4.2. Next.js, webpack, Rollup, Parcel, Vue, Svelte and Angular were NOT VERIFIED.

## Limitations

- Headless software engines on one 4-vCPU VM; Playwright WebKit is not shipping Safari. No physical device, GPU, mobile, battery or high-DPR evidence.
- Loopback only; no CDN, compression negotiation, HTTP cache or real network round trip.
- 20 blocks per cell; C2 was inconclusive by design of its bound, not by a measured regression.
- Consumer fixtures ran only in Chromium. BFCache, iframe documents, multiple package copies, CSP nonces/hashes and forced colors were not exercised.
- The prototype captures browser natives at the first `createLoader` call. Late-capture behavior against substitutions was not tested and is not claimed.

## Reproduce

From the repository root after `source /opt/loadometry/env.sh` and the locked Web install:

```bash
node research/experiments/delivery-5a/measure.mjs functional chromium firefox webkit
node research/experiments/delivery-5a/measure.mjs timing chromium firefox webkit
node research/experiments/delivery-5a/summarize.mjs
node research/experiments/delivery-5a/csp.mjs
node research/experiments/delivery-5a/decode.mjs
LOADOMETRY_5A_SCRATCH=/path/outside/repo node research/experiments/delivery-5a/consumers/run-consumers.mjs
```

Each command rebuilds the Wasm and prototype packages into `target/delivery-5a/`. The consumer run downloads Vite and React into the scratch directory. Absolute timings will differ on other machines.
