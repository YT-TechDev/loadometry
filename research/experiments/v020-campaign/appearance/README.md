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
| 8C-4 Wave | Fit the same space and require zero interior mistakes relative to the ray oracle before claiming painter-order feasibility. | Reused the original 3×5 lifting-cell vertices, colored opaque SVG faces and tried center-depth painter order. Independent nearest camera-ray/face comparison excludes projected edges and ties, with a reverse-order negative control. | **REJECT** this center-sort SVG candidate, **DEFER** cube-grid refinement itself. It fails the fixed camera oracle at all five sampled sizes. A 15-box grid is not just a palette tweak: proof/ordering under the admitted camera domain, stable fit, geometry/staging and cost would need explicit owners and tests. Preserve the current Wave. |

The accepted renderer is still SVG/CSS, and Block/CUBE remains fixed-view. The lab's perspective is not the existing centered orthographic contract. Neither the old WebGL2/Canvas path nor this SVG sketch establishes compatibility of changed geometry with existing accepted contracts. No new geometry family was added; the refinements explore already-named Helix and Wave.

## Reproduce

From the repository root, first verify the original snapshot integrity without changing its files:

```sh
(cd research/experiments/creative-lab && sha256sum -c SHA256SUMS)
cd research/experiments/v020-campaign/appearance
node numbers.mjs > numerical-evidence.json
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

`numerical-evidence.json` contains full size/phase evidence: 64 fit phases per preset and size; Wave order sampled at eight phases per size (59,688 unambiguous overlap samples, 9,398 candidate disagreements, 50,875 reversed-order disagreements). Bound checks are samples, not proofs. At 24 px the smallest tested Wave face was 0.469 CSS px²; positive area does not establish legibility. The 160 px shell is not an eight-slot stress measurement.

`browser.mjs` captures the actual package's closed-root DOM using CDP in a disposable strict-CSP page, after `show(); pause()` at initial object phase 0.25. The software run used Chromium 143.0.7499.0 (Linux x86-64, ANGLE/SwiftShader available, DPR 1). All 30 × four variants visibly differed from their expected comparison image. The default mirror matched pixel-exactly in **25/30** same-position cases. The absolute acceptance criterion was therefore **not met**: Block 24 px differed at five pixels (max channel error 7); Orbit 24/96/160/288 px differed at 1/7/3/54 pixels (max channel error 1). Exact cause was not established. This held-frame mirroring result does not qualify renderer parity. A production default should use the existing unmodified appearance rather than regenerate equivalent colors from a new transform. The smoke CSP is local and not a contract/security qualification. Group opacity held single and overlaps equal on white and black; per-primitive controls differed, and the live opacity change preserved child identity and position with zero recorded child mutations.

Small and medium screenshots are in `comparison-24-light.png`, `comparison-48-light.png` and `comparison-48-dark.png`; `comparison-160-dark.png` is the taller large figure. The 48 px light screenshot shows distinct palette variants. That is reviewer observation of captured software output, not owner or physical-device acceptance.

Browser cost samples (milliseconds per operation) are 30 batched observations per case (20 calls/batch, one discarded warm-up batch), detached DOM only:

| 48 CSS px sketch | Mirror create median / p95 | Refinement generate + create median / p95 |
| --- | ---: | ---: |
| Helix | 0.065 / 0.295 | 0.125 / 0.290 |
| Wave | 0.080 / 0.130 | 0.390 / 0.570 |

The two paths intentionally do different work. These indicate complexity differences in this sketch, not production frame cost, paint, p99, memory, or native Safari behavior. Exact evidence and composition pixels are in `browser-evidence.json`.
