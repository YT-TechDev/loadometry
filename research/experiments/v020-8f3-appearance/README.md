# Phase 8F-3 appearance studies (ADR-0011)

Standalone qualification and review tools for the one-base-color appearance slice. They load the **actual packed production entries**; nothing here reconstructs the renderer. Results live in [research/evidence/v020-8f3-appearance](../../evidence/v020-8f3-appearance/README.md).

| Script | Purpose |
| --- | --- |
| [`q7.mjs`](q7.mjs) | Q7 appearance correctness: fixed baseline vs candidate (DOM attributes, inline CSSOM declarations, lossless pixels), explicit roles against an independent integer oracle, geometry/depth/culling preservation, strict CSP, a second document, and negative controls |
| [`visual.mjs`](visual.mjs) | Visual review set: six presets × default, custom, very light, very dark and removed colors, 24/48 px, light/dark pages, DPR 2, lossless PNG plus a manifest of inputs |
| [`pilot.mjs`](pilot.mjs) | Bounded F06 pilot of the steady-state per-frame cost of an explicit color (Node, actual Wasm; not qualification evidence) |
| [`package.mjs`](package.mjs) | Extracts the built publication tarball into a private temporary directory |

## Reproduce

```bash
# Candidate: this checkout. Baseline: the integrated 8F-2 main.
npm --prefix packages/web ci && node packages/loadometry/build.mjs --publication
git worktree add ../baseline d10b216bd800edeeb4b3e33b56d10b3bfcdab144
(cd ../baseline && npm --prefix packages/web ci --ignore-scripts && node packages/loadometry/build.mjs --publication)

node research/experiments/v020-8f3-appearance/q7.mjs \
  --baseline ../baseline/target/package/loadometry/dist/index.js \
  --engines chromium,firefox,webkit --out q7.json
node research/experiments/v020-8f3-appearance/visual.mjs --out visual \
  --engines chromium,firefox,webkit --candidate "$(git rev-parse --short HEAD)"
npm --prefix packages/web run build
node research/experiments/v020-8f3-appearance/pilot.mjs --out pilot.json
```

Both sides use the same engine binaries (Playwright 1.58.2), viewport, device scale factor, page stylesheet and fonts. Every held frame is logical tick 0: the loader is shown and paused while still pending, so its first and only frame is at tick 0. Two poses per preset are compared: phase 0 and `object.phase: 0.37`.

## Limits

- Pixel equality holds for matched software runs on one machine; it is not a device, GPU or color-management qualification.
- The visual set supports Owner review of the **provisional** role coefficients. It is not a contrast or accessibility certification; very light colors on light pages and very dark colors on dark pages are intentionally included and lose legibility.
- The pilot measures loader, Host and staging work in Node with a fake surface. Browser decode, DOM writes and paint are not measured, and the pilot forms no PASS/FAIL verdict.
