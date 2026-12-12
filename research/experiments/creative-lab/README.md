# Loadometry Creative Lab · Sites v5 export

Build `8b-3-camera-retargeting-01`  
Sites source commit `d388c9548c921589af96e60af508836b99a9b78a`  
Sites source tree `83524c56615614f7b28c449f2aa12133ef880b8a`

The 19 files under `dist/` match the tracked v5 application files and the runtime files in the recovered publication-input archive byte for byte. Treat `dist/` as source for this buildless site. The export includes recovered development inputs separately.

## Run locally

From the extracted ZIP root:

```sh
python3 -m http.server 4173 --bind 127.0.0.1 --directory dist
```

Open <http://127.0.0.1:4173/> in a current browser. This app has no install or build step. It includes the compiled Block Wasm reference. Use a top-level document and serve `dist/` from the origin root because the HTML and bootstrap reference absolute paths such as `/app.mjs` and `/wasm/ordinary.wasm`. A repository subpath needs a separate migration change. Serve `.mjs` as JavaScript and `.wasm` as `application/wasm`. Use HTTPS outside loopback for the reference evaluator's Web Crypto integrity check.

The renderer selects WebGL 2 when available and uses the existing Canvas fallback otherwise. The Block reference has a separate existing SVG/Wasm path. The early classic script in `index.html` must run before other application scripts and in the top-level document for the reference enrollment checks. Review the host's CSP if it restricts inline scripts. The Site's owner-only login is a hosting control. A static GitHub deployment needs its own access controls where private access is required.

## Inventory

| Files | Purpose |
|---|---|
| `dist/index.html`, `dist/styles.css`, `dist/app.mjs`, `dist/config.mjs`, `dist/scenarios.mjs` | HTML and inline bootstrap, styling, application wiring, configuration and use cases |
| `dist/geometry.mjs`, `dist/motion.mjs`, `dist/studio.mjs` | Block, Orbit, Helix, Crystal, Wave and Particle geometry and playback |
| `dist/spatial-renderer.mjs`, `dist/depth-canvas.mjs` | WebGL 2 renderer and Canvas software depth fallback |
| `dist/camera.mjs`, `dist/camera-transition.mjs`, `dist/transition-panel.mjs` | Shared camera math and Phase 8B-1 transitions |
| `dist/camera-composition.mjs`, `dist/composition-panel.mjs` | Phase 8B-2 world-axis and local-axis composition and UI |
| `dist/retarget-math.mjs`, `dist/retarget-panel.mjs` | Phase 8B-3 interruption, retargeting, derivatives, charts and export |
| `dist/wasm/ordinary.wasm`, `dist/reference/LICENSE.txt` | Deployed Block evaluator and upstream license |
| `creative-reference-entry.ts`, `creative-bootstrap.iife.js` | Recovered bootstrap entry and its original compiled bundle |
| `fixed4c/` | Pinned upstream inputs for the Block reference, including Rust and TypeScript sources, relevant tests, license, toolchain and dependency locks |
| `4db-smoke.cjs`, `creative-smoke.cjs` | Original recovered historical browser test scripts |
| `SHA256SUMS` | Complete file-level digest inventory, excluding the digest file itself |

Sites v5 is a static application. Its source commit has no app-level dependency manifest, lockfile or test directory. The export therefore supplies the recovered historical scripts and the upstream manifests, locks and tests without inserting them into `dist/`. The original Phase 8B-1 through 8B-3 disposable QA scripts or browser sessions were not recovered as standalone runnable files. The two historical smoke scripts target earlier builds and contain executor-specific paths. For a rerun, work on copies and set `root` to the extracted `dist/` path and `executablePath` to a compatible browser, or omit that option to use Playwright's installed Chromium. Update the historical screenshot destination if needed. These scripts are not a v5 test suite.

The only tracked v5 file outside `dist/` was `.openai/hosting.json`. It identified the private Sites project and its static root. The export omits that descriptor, the corresponding generated publication descriptor, Git metadata, credential material and platform-managed access information.

## Rebuild or test the Block reference

Upstream Loadometry reference commit `7eb74679b7df50f07323e5a8760393c71d16a695`, tree `f41123843f91c6a81ce3a1550236a9ccd391f322`. The included files under `fixed4c/` are a subset of this tree.

Use Node 24 or newer and the Rust toolchain pinned under `fixed4c/`. From the ZIP root:

```sh
npm --prefix fixed4c/packages/web ci
npm --prefix fixed4c/packages/web test

fixed4c/packages/web/node_modules/.bin/esbuild creative-reference-entry.ts \
  --bundle --minify --format=iife --outfile=/tmp/loadometry-reference-bootstrap.js
cmp creative-bootstrap.iife.js /tmp/loadometry-reference-bootstrap.js

(
  cd fixed4c
  cargo test --locked
  rustup target add wasm32-unknown-unknown
  cargo build --release --locked --target wasm32-unknown-unknown \
    --manifest-path packages/web/experiments/wasm/Cargo.toml --target-dir target/web-wasm
)
cmp dist/wasm/ordinary.wasm \
  fixed4c/target/web-wasm/wasm32-unknown-unknown/release/loadometry_web_experiment.wasm
```

On compatible systems, use `sha256sum -c SHA256SUMS` before making any modifications. The Wasm artifact is 11,803 bytes with SHA-256 `867f4ada6d0375e39273066a11ab5595401684fd61043ecda621fdc8bf535683`. Export verification covered the package contents, JavaScript syntax, a byte-identical bootstrap rebuild, and static HTTP asset delivery. The full upstream and historical test suites were not run as part of this export.
