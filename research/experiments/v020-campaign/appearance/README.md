# Phase 8C — Appearance Control

Research only. No private mount access from consumer code, Host change, public contract change, new production renderer, or publication. The baseline is Loadometry 0.1.1, archive SHA-256 `9a4a605dc7a46a36c1a8a85e95c4faf54633563ec7659bd0089911d37daf1840`; its unchanged ESM is pinned in the browser runner. Geometry inputs are the untouched Creative Lab Sites v5 export, `8b-3-camera-retargeting-01`. The mirror is a detached research copy of held renderer output read by Chromium's debugger; it is not a mechanism for styling the package's closed root.

## Preview

Run `node serve.mjs` from this directory and open the printed loopback URL. Change CSS size, background, base color, whole-group opacity, shading and refinement phase. The five sizes are 24, 48, 96, 160 and 288 CSS px; the last is a large sample and the local gallery wraps on smaller windows. Baseline and refinements have different geometry and motion semantics. They are held scenes, not synchronized production animations or a native-device receipt. Inspect the numbered phase with the slider. No gallery image stands in for owner visual acceptance.

## Hypotheses, evidence and disposition

| ID | Success criterion | What was built | Candidate decision |
| --- | --- | --- | --- |
| 8C-1 | Default renders match packed baseline at all six presets × five sizes; default, one-base and explicit ordered-ramp alternatives render; geometry and opaque element ordering unchanged. | Captured render snapshot mirrors with opaque six-digit tokens, a single base mixed toward black/white in sRGB, and an example explicit six-tone ordered ramp. Orbit recolors its existing radial stops; Block recolors faces without touching projection or contact. | **ADOPT CANDIDATE**: opt-in single base with preset-owned derived tone roles, unchanged default and a deliberately small input grammar. **DEFER** public per-preset ramps: the example demonstrates feasibility but role/count stability, color space and contrast policy would become maintenance contracts. The prototype sorts captured tones by a display-channel proxy; production should map each existing renderer's named roles, not infer roles from pixels or freeze this ranking. |
| 8C-2 | Group-opacity overlap pixel equals its single-shape pixel on light and dark backgrounds; primitive alpha must differ. No replacement of existing nodes for live change, no evaluator or Wasm initialization in the isolated paint path. | Set one owned wrapper opacity; independently compare two overlapping opaque rectangles with per-primitive negative control. | **ADOPT CANDIDATE**: consider group opacity only, including default 1 and numeric domain. Existing application-owned slot CSS already permits caller-managed dimming; a library property is useful only if changing the loader without dimming other app content is important. A production change would need S-1 checks and current-generation publish/reset ownership. **REJECT** per-element transparency as a substitute. |
| 8C-3 | A bounded tint intensity changes visible colors on all six default scenes without changing paths, order, shapes, transparency or adding a lighting engine. | Interpolate tones toward a representative opaque tone, retaining Orbit's existing CSS gradient geometry; no lighting vectors for production. | **DEFER** public shading knob until exact-size choice shows incremental value over a base-color control. Preserve current highlight/shadow treatment by default. A new generic gradient/material system is **REJECTED** for this scope: the fixed SVG path intentionally avoids URL-valued attributes and requires separately qualified setup and scoping. |
| 8C-4 Helix | Derive two connected strands from the recovered asset; all sampled strokes/discs fit; small-size legibility is a separate visual question. | Reused Creative Lab bead positions and paths in an isolated SVG perspective preview; depth-sorted beads, guides deliberately behind all beads. | **DEFER** as a production refinement. The 24 px minimum guide width is under 0.34 px and the size profile suppresses cross-rungs; no owner/native legibility rating. Potential owner preview at 48–160 px. A production refinement requires admitted camera/orthographic fit, guide visibility semantics, stable rest visuals, gradient/style governance and node budget. Guide-under-bead is a visual choice, not correct physical line occlusion. |
| 8C-4 Wave | Fit the same space and require zero interior mistakes relative to the ray oracle before claiming painter-order feasibility. | Reused the original 3×5 lifting-cell vertices, colored opaque SVG faces and tried center-depth painter order. The corrected finite-face ray oracle and the supplied independent triangle oracle agree on all 40 conditions and 59,688 admitted overlaps. | **PASS FOR TESTED SAMPLES** for center-Z order in this fixed perspective sketch; **DEFER** production cube-grid refinement. A 15-box grid is not just a palette tweak: proof/ordering under the admitted camera domain, stable fit, geometry/staging and cost would need explicit owners and tests. Preserve the current Wave. |

The accepted renderer is still SVG/CSS, and Block/CUBE remains fixed-view. The lab's perspective is not the existing centered orthographic contract. Neither the old WebGL2/Canvas path nor this SVG sketch establishes compatibility of changed geometry with existing accepted contracts. No new geometry family was added; the refinements explore already-named Helix and Wave.

## Reproduce

From the repository root, first verify the original snapshot integrity without changing its files:

```sh
(cd research/experiments/creative-lab && sha256sum -c SHA256SUMS)
cd research/experiments/v020-campaign/appearance
node --test wave-oracle.test.mjs
node numbers.mjs > /tmp/loadometry-wave-numbers.json
cmp numerical-evidence.json /tmp/loadometry-wave-numbers.json
```

For the bounded Linux software-browser capture, use Node 24 and disposable tooling:

```sh
scratch=$(mktemp -d)
npm --prefix "$scratch" --cache "$scratch/.npm" install --ignore-scripts --no-audit --no-fund \
  playwright@1.58.2 @sparticuz/chromium@143.0.4 pngjs@7.0.0
curl -fL https://registry.npmjs.org/loadometry/-/loadometry-0.1.1.tgz -o "$scratch/loadometry.tgz"
printf '%s  %s\n' 9a4a605dc7a46a36c1a8a85e95c4faf54633563ec7659bd0089911d37daf1840 "$scratch/loadometry.tgz" | sha256sum -c -
tar -xf "$scratch/loadometry.tgz" -C "$scratch" package/dist/index.js
APPEARANCE_TOOLING="$scratch" LOADOMETRY_ENTRY="$scratch/package/dist/index.js" node browser.mjs
```

### Wave oracle correction (8C-Q-R1)

The old ray denominator was `55`; the projection uses `55 × 5.7 = 313.5`. The old test selected faces using the correct image projection, then ranked their infinite planes with a different ray and retained nonpositive intersections. Its 9,398 reported candidate disagreements are **superseded**, not evidence of a renderer defect. See [the preserved receipt](superseded/README.md).

The corrected ray starts at `(0, 0, 5.7)`, direction `((u−100)/313.5, (100−v)/313.5, −1)`. For a convex planar Wave quad, the test requires a finite positive forward intersection against the front face, then checks all four finite 3D boundaries. Physical distance orders identically to `t` along this one ray. It excludes face hits at or within 0.01 viewBox units of the outline and classifies nearest-two depth gaps below 1e-9 as ties, not disagreements. The original 5 sizes × 8 phases sample CSS-pixel centers, not raster colors.

| Comparison | Evaluated / admitted | Center-Z disagreements | Reversed-order disagreements |
| --- | ---: | ---: | ---: |
| Corrected, exclude near-edge face hits | 965,120 / 59,688 | 0 | 59,688 |
| Also exclude all 29 edge-affected overlap samples | 965,120 / 59,659 | 0 | 59,659 |

The [numerical receipt](numerical-evidence.json) includes 742,876 empty samples, 162,556 single hits, no ties, and 860 samples where at least one face was removed by the edge rule. The [reconciliation receipt](independent-reconciliation.json) compares every overlap with the supplied finite-triangle oracle: same admitted face IDs and winners; maximum absolute difference in ray parameter below 1e-14. The supplied independent rounded-path analysis observed 12 differences when comparing the edge-filtered nearest face to the full rounded paint stack; none remained on edge-clean overlaps, or after restoring edge faces for those comparisons. That is not a browser raster test.

The 13 regression cases cover projection/ray round-trips, finite/forward face admission, occlusion and order controls, ties and boundaries, and the three independent interior witnesses. To reconcile all raw overlap results again, use a **fresh** raw path (the runner refuses overwrite):

```sh
work=$(mktemp -d)
node numbers.mjs "$work/hits.jsonl" > "$work/numbers.json"
python3 reconcile-wave.py /path/to/Wave-8C-Q.zip "$work/numbers.json" "$work/hits.jsonl"
```

The independent archive was verified and read as data; its scripts were not executed. The original 64 fit phases per preset/size are unchanged. At 24 px the smallest sampled Wave face was 0.469 CSS px², not a legibility result. This pass covers the fixed 3×5 perspective sketch at sampled phases/sizes only. It does not establish continuous-phase or other-view ordering, browser edge/raster behavior, physical legibility, or compatibility with the production orthographic renderer.

`browser.mjs` captures the actual package's closed-root DOM using CDP in a disposable strict-CSP page, after `show(); pause()` at initial object phase 0.25. The software run used Chromium 143.0.7499.0 (Linux x86-64, ANGLE/SwiftShader available, DPR 1). All 30 × four variants visibly differed from their expected comparison image. The default mirror matched pixel-exactly in **25/30** same-position cases. The absolute acceptance criterion was therefore **not met**: Block 24 px differed at five pixels (max channel error 7); Orbit 24/96/160/288 px differed at 1/7/3/54 pixels (max channel error 1). Exact cause was not established. This held-frame mirroring result does not qualify renderer parity. A production default should use the existing unmodified appearance rather than regenerate equivalent colors from a new transform. The smoke CSP is local and not a contract/security qualification. Group opacity held single and overlaps equal on white and black; per-primitive controls differed, and the live opacity change preserved child identity and position with zero recorded child mutations.

Small and medium screenshots are in `comparison-24-light.png`, `comparison-48-light.png` and `comparison-48-dark.png`; `comparison-160-dark.png` is the taller large figure. The 48 px light screenshot shows distinct palette variants. That is reviewer observation of captured software output, not owner or physical-device acceptance.

Browser cost samples (milliseconds per operation) are 30 batched observations per case (20 calls/batch, one discarded warm-up batch), detached DOM only:

| 48 CSS px sketch | Mirror create median / p95 | Refinement generate + create median / p95 |
| --- | ---: | ---: |
| Helix | 0.065 / 0.295 | 0.125 / 0.290 |
| Wave | 0.080 / 0.130 | 0.390 / 0.570 |

The two paths intentionally do different work. These indicate complexity differences in this sketch, not production frame cost, paint, p99, memory, or native Safari behavior. Exact evidence and composition pixels are in `browser-evidence.json`.
