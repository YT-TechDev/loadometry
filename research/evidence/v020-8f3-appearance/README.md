# Phase 8F-3 appearance evidence (ADR-0011)

Evidence for the one-base-color appearance slice (`appearance: { baseColor: "#RRGGBB" }`). Tools: [research/experiments/v020-8f3-appearance](../../experiments/v020-8f3-appearance/README.md). The candidate is commit `d59b076` on `claude/keen-dijkstra-riezm2` (the change itself, not this evidence commit). The baseline is the integrated 8F-2 main `d10b216bd800edeeb4b3e33b56d10b3bfcdab144`.

These results describe observed behavior in the stated environment. They are not a device, GPU, color-management, contrast or accessibility qualification. The role coefficients remain **provisional pending Owner visual approval**.

## Identity

| Item | Value |
| --- | --- |
| Embedded Wasm | sha256 `927ebdbe7e04d47bc5cbb711afd58a2dbe5e41e3052190d57d425e81ecee3655`, 45,285 B (unchanged from 8F-2) |
| Baseline entry (`d10b216`, rebuilt) | sha256 `ace53f06e5016b971da907381f2a921f0d1360958ca867d9bb7c5fd6bbd32527`, gzip 50,491 B (matches the O5-R1 record) |
| Candidate entry `dist/index.js` | sha256 `9fd9e8d9380b97e0671008c028e0c00b4feb96587893877aa0a74fd0f5b9e154`, 126,744 B |
| Candidate declarations `dist/index.d.ts` | sha256 `4b7f78acfd9acea65ea2ed99fab3780dc039c4646ed8bdd80de9f673b9b344eb`, 7,537 B |
| Candidate publication tarball | sha256 `7ba6ea34796e4348bff075d785fb9c8c0f3ff4db9f66548b2d66b12bbb0d4a94`, 68,233 B |

Two independent worktree checkouts of `d59b076` produced byte-identical Wasm, entry, declarations and tarball. `embeddedWasmMatches` is true and the expected UNQUALIFIED notice is present.

Environment: Linux x64 (4 vCPU Xeon 2.10 GHz), Node v22.23.5 (CI pins 24.22.3), npm 10.9.9, Rust 1.88.0, gzip 1.12, Playwright 1.58.2 with Chromium 145.0.7632.6, Firefox 146.0.1 and WebKit 26.0.

## Q7 appearance correctness — [`q7.json`](q7.json)

sha256 `e9526d7f71287ec40ba14f2ad798da4aef472be94405d2833e1ef5e24ae1bccc`.

Matched engines, viewport 400×300, DPR 1, logical tick 0 (shown then paused while pending), two poses (phase 0 and `object.phase: 0.37`), sizes 24/48/120 px, light (`#ffffff`) and dark (`#15171c`) pages, both factories.

| Engine | Default cases (baseline = candidate) | Explicit-color cases | Checks | Failures | Negative controls rejected |
| --- | --- | --- | --- | --- | --- |
| Chromium 145.0.7632.6 | 72 | 120 | 1,156 | 0 | 20 / 20 |
| Firefox 146.0.1 | 72 | 120 | 1,156 | 0 | 20 / 20 |
| WebKit 26.0 | 72 | 120 | 1,156 | 0 | 20 / 20 |

- Default and removed-color output equals the fixed baseline in DOM attributes, inline CSSOM declarations and lossless pixels.
- Explicit colors (`#000000`, `#FFFFFF`, `#FF0000`, `#00FF00`, `#0000FF`, `#808080`, `#3366CC`, `#8B5CF6`, `#F7F4EA`, `#14121F`) match an independent integer oracle of the role rule. Geometry, depth order and culling match the default rendering of the same pose.
- Strict CSP (no `unsafe-inline` styles) reports no violations. A second document behaves the same, and no new stylesheet, CSS variable or network request appears.
- Negative controls, all rejected: incorrect default restoration ×6, hidden output ×6, incorrect role ×6, stale publication ×2.

## F05 incremental cost (matched nonstructural configure)

The control is a matched nonstructural `configure()`; the candidate is the same call with a color change. The requirement is zero added work relative to that control.

- Unit (fake binders, six presets): identical evaluator, initialization, surface and redraw counts; roles verified on every later frame.
- Actual Wasm (`packages/web/test/browser/appearance-host.mjs`, run by `test:browser:runtime`): 328 matched frames (249 painted) and 1,034 identical Wasm calls with identical arguments (568 evaluating). There was no extra initialization, surface or redraw, and each frame carried the expected role suffix.
- Lifecycle results:
  - A color-only change preserves the activation, camera intent (`t0`, `durationUs`) and deadline.
  - Paused and reduced-motion loaders redraw at most once; hidden and suspended loaders write nothing.
  - Reset keeps the color, retirement discards it and removal restores the exact default.
  - Stale generations do not publish.

## Mutation testing

Mutants were applied to the working tree one at a time and reverted.

| Mutant | Result |
| --- | --- |
| M1 color treated as structural | killed (unit, F05) |
| M2 color clears camera intent | killed |
| M3 rounding term `+50` dropped | killed |
| M4 roles never staged | killed |
| M5 no rebuild on preset change | killed |
| M6 Block drops the table after one frame | killed (after the `d59b076` test strengthening) |
| M7 `null` treated as omitted | killed |
| M8 color not uppercased | killed (also exposed an unbounded digit loop, fixed in `d59b076`) |
| M9 appearance inspected before legacy fields | killed |
| M10 table rebuilt on every configure | **survives**: output-equivalent, differs only in allocation |
| M11 fresh configure keeps the previous table | killed |
| S1 Orbit removal not restored | killed (packed acceptance) |
| S2 catalog ignores roles | killed (packed acceptance) |
| S3 Block ignores roles | killed (packed acceptance) |
| S4 Helix role band changed | survives packed acceptance; **killed by Q7** (69 failures) |

## Visual review set — [`visual/`](visual/manifest.json)

`manifest.json` sha256 `84c6002c27c932e964914908afb7eb0070b89d168bdb00df4bca393a7375acf0`.

- The production renderer is used, with DPR 2 and logical tick 0.
- Rows cover all six presets.
- Columns: default, `#3366CC`, `#E4572E`, `#2A9D8F`, `#7A7A7A`, very light `#F4F1E8`, very dark `#16131F`, and removed (`#E4572E` → default).

| File | Engine | Viewport | sha256 |
| --- | --- | --- | --- |
| chromium-24px-light.png | 145.0.7632.6 | 264×200 | `3aabcfe871b88a8a5976031d4a6df364146e7659d06fa60b6985050992ca130f` |
| chromium-24px-dark.png | 145.0.7632.6 | 264×200 | `484a7c3abfcaee3f3ab1aaf4736153ef3797e7a583379a6d057fa8ebe8a0ac3a` |
| chromium-48px-light.png | 145.0.7632.6 | 456×344 | `cef1a9f0c79d5e67971f7b3d9ec640332a97d990a6006391b732864d0d314a68` |
| chromium-48px-dark.png | 145.0.7632.6 | 456×344 | `6a1f0e9eba890de3ac0738b950df55b2f909d75607fe728876edc30c87d0fdfb` |
| firefox-24px-light.png | 146.0.1 | 264×200 | `69a2790b7ddd976f024b52dddbb42688af60bd065ac01cf531e69301003144a0` |
| firefox-24px-dark.png | 146.0.1 | 264×200 | `8be123c9bc3b4c6a531c23f3ca3ce1427a9ed5351cfae50407424ade0ab7149f` |
| firefox-48px-light.png | 146.0.1 | 456×344 | `04c7ee7037c8144e47adafa047e95b7d0d22923e27258d45d3d48e7e7f081e98` |
| firefox-48px-dark.png | 146.0.1 | 456×344 | `e05c89d66a4c379a332cc6c50544fa158ac67ceb09cb12866b0b30e43af977d7` |
| webkit-24px-light.png | 26.0 | 264×200 | `e0a66eec2ac567b1b8270d4b1e79648c8fdf55a7b65ab2f9555ae49168377859` |
| webkit-24px-dark.png | 26.0 | 264×200 | `d3333159966d17608a11167fbbef61b7f0954ab0edf513fda2a99ec4b5051a98` |
| webkit-48px-light.png | 26.0 | 456×344 | `1733ca17aad3d19858694a1cea2691be202e2c6d18cc2e16c4dd866f720ab6a5` |
| webkit-48px-dark.png | 26.0 | 456×344 | `f86f748820226ecd09b324a2ba84f47aaa2c0867635c7f83591a761cb70554f5` |

Very light colors on light pages and very dark colors on dark pages are included on purpose and lose legibility. No contrast correction is applied, and no contrast or accessibility claim is made.

## Size

Entry gzip is measured with `gzip -n -9`.

| | 8F-2 `d10b216` | Candidate | Δ |
| --- | --- | --- | --- |
| Entry raw | 123,825 B | 126,744 B | +2,919 B |
| Entry gzip | 50,491 B | 51,570 B | +1,079 B |
| JS-only raw | 63,445 B | 66,364 B | +2,919 B |
| JS-only gzip | 23,146 B | 24,287 B | +1,141 B |
| Publication tarball | 66,114 B | 68,233 B | +2,119 B |
| Unpacked | 173,010 B | 178,222 B | +5,212 B |
| Declarations | 7,084 B | 7,537 B | +453 B |

Cumulative entry gzip against the pre-8F baseline `ce98514` (42,207 B) is **+9,363 B**. The O5-R1 allowance of 10,240 B is camera-only, so this evidence does not treat its remaining 1,956 B as allocated to appearance. A total v0.2.0 budget is an open Owner decision; the PR proposes one.

## Pilot (F06, descriptive only) — [`pilot.json`](pilot.json)

sha256 `fdd322d7df86fb329b338ea346d3b81b405170f6f52dd0adf347f98b5d986540`.

The pilot ran in Node with the actual Wasm and a fake surface: 6 interleaved A/B pairs, seed 805202, 200 warm-up frames, 300 frames per batch, 16 ms steps. A is the default and B is `#3366CC`. Timer resolution was 41 ns.

| Preset | Mean p95 A | Mean p95 B | Δ | p50 range A | p50 range B | Color-only `configure()` p95 |
| --- | --- | --- | --- | --- | --- | --- |
| Block | 79.1 µs | 82.4 µs | +3.3 µs | 46.6–59.9 µs | 48.3–67.8 µs | 4.3–26.3 µs |
| Orbit | 16.6 µs | 19.2 µs | +2.6 µs | 8.5–12.0 µs | 8.8–16.0 µs | 3.8–5.4 µs |
| Helix | 32.8 µs | 30.5 µs | −2.3 µs | 18.9–27.1 µs | 19.0–31.0 µs | 3.7–17.3 µs |
| Particle (64) | 139.5 µs | 170.4 µs | +31.0 µs | 95.5–105.3 µs | 96.8–120.8 µs | 4.4–8.1 µs |

All differences are below the 100,000 ns default allowance. The Particle-64 difference is the largest and noisiest, and its p50 ranges overlap. Browser decode, DOM writes and paint are not measured. The pilot is not pooled with qualification and forms no PASS/FAIL verdict.

## Not covered

- Pixel equality covers matched software runs on one machine only, not real devices, GPUs or color management.
- Full packed acceptance (184/184 across three engines) ran at `f4a095a`. After `d59b076`, which changes one bounded loop and adds tests, the unit, browser, runtime, consumer, Node, React, Next and Q7 suites were rerun locally; full acceptance is left to CI.
- Local runs used Node 22; CI pins Node 24.
