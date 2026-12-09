# D3 playground captures

The captures use the private `/runtime` playground and its compiled Rust/Wasm renderers. The capture page loads the fixture directly, with no test route overrides. Headless Chromium 145.0.7632.6 at device scale factor 1 captured the comparisons with a 1280 × 900 CSS viewport. The comparison controls hold the six default scenes at traversal zero and set the exact square content box for each preview.

| Capture | Settings |
| --- | --- |
| [24 CSS px](comparison-24.png) | Six defaults, hold at start |
| [48 CSS px](comparison-48.png) | Six defaults, hold at start |
| [96 CSS px](comparison-96.png) | Six defaults, hold at start |
| [160 CSS px](comparison-160.png) | Six defaults, hold at start |
| [Crystal editor](crystal-editor-160.png) | 160 CSS px preview, paused at object phase 0.12 and phase 0.15 of the `up` camera path (Orbit Up) |
| [Reduced motion](comparison-reduced-48.png) | 390 × 844 CSS viewport, 48 CSS px previews, Follow system selected with the system preference emulated as reduced motion |

In the 24 px capture the fixed palettes and silhouettes separate the six presets. Individual overlapping beads and internal Crystal facets are easier to resolve in the larger captures.

Reproduce after building the private Wasm artifacts and installing the locked browser engines from the [development guide](../../../docs/development.md#private-motion-playground).

```sh
npm --prefix packages/web run build
LOADOMETRY_D3_CAPTURE_DIR="$PWD/research/evidence/phase-4d-d3" \
  npm --prefix packages/web run test:browser:runtime
```

This is headless software browser evidence. Physical-device and actual-size visual acceptance remain open, including D2Q-N01. See the [qualification backlog](../../../docs/roadmap.md#qualification-backlog).

## Locked browser checks

The runtime suite passed in Chromium 145.0.7632.6, Firefox 146.0.1 and WebKit 26.0 using Playwright 1.58.2. Across all three it exercised D1/D2 regression checks and the four actual D3 renderers. D3 coverage included all nine camera paths, independent paused pose edits, all four preview sizes, reduced-motion restoration, zero-size suspension, structural count and preset transitions, atomic rejection of a nonclosing camera repeat, normalized JSON export, a delayed Wasm response during replacement, and the early-binding guard. The Node binding checks also passed 126 exact Block comparisons, 112 pinned Orbit comparisons and signed D2 track reduction controls.

## Targeted negative controls

Isolated Rust mutations reversed Crystal culling, shrank the Wave fit, reversed depth order and ignored the Particle seed. Each failed its targeted D3 geometry test. In a separate copy of the compiled Web tests, removing the Host freshness check after staging made the D3 reentrant test detect one stale submission where zero were expected. These changes were confined to scratch copies.
