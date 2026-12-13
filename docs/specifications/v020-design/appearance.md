# One-base-color appearance contract

**Accepted design under ADR-0011; implementation not yet qualified.** One key, `appearance.baseColor`, all six presets. Strict ASCII `#RRGGBB`, case-insensitive input and uppercase normalized output. No trimming, short hex, alpha, functional CSS, named colors, variables, gradients or URLs. Null is invalid. Missing, own undefined, or an empty appearance record (including an undefined base color) selects the exact existing default and is omitted from normalized output. Whole-config replacement means dropping the property restores default. No theme inference from CSS or sampled pixels.

## Roles and derivation

These coefficients were accepted by the Owner on 2026-12-13 JST (O3, PR #38), following the 8F-3 review of production-rendered 24/48 px samples on light/dark surfaces. They are attached to **source-owned** role indices, not palette reconstructions. This approval is not contrast or accessibility certification. For each of the three sRGB-encoded byte channels c independently, signed weight ±m in hundredths mixes with white (+) or black (−):

`out = floor(((100-m)*c + m*anchor + 50)/100)`.

Integers only, ties round up, serialize two uppercase hex digits per channel. Weight 0 preserves the base. This is a bounded aesthetic tint rule, not linear-light blending or a contrast model.

| Preset and owner | Ordered roles and weight (%) |
| --- | --- |
| Block · svg-surface / existing face index modulo 3 | face slots 0,1,2: 0, +26, −30 |
| Orbit · surface-style / orbit-surface existing opaque gradient | stops at 0,29,49,79,100%: +54,+26,0,−27,−45; solid fallback uses base. Keep center and stop locations |
| Helix · catalog-surface existing identity band | slots 0–3: −26,−10,+12,+32; keep band calculation using capacity |
| Crystal · catalog-surface existing facet identity modulo 6 | slots 0–5: −35,0,+22,−12,+44,+9 |
| Wave · catalog-surface existing identity modulo 4 | slots 0–3: −25,−8,+22,+10 |
| Particle · catalog-surface existing identity modulo 4 | slots 0–3: −30,−12,+20,+6 |

Do not replace the current palette on the omitted path with derived colors even if a tint appears identical; preserve original role logic, default theme, attribute/CSSOM writes and selectors. Explicit color affects paint only. Keep existing gradients, crop, depth order, opaque primitive behavior, geometry, semantics and focus. Test very light/dark values; no guarantee for arbitrary backgrounds or low-contrast overrides. Application owns meaningful status and accessible presentation.

## Ownership

Normalize at config admission, build at most one bounded role table per effective color revision, reuse per frame. Change color without timeline reanchor or replacement, apply with the newest frame at the existing revision/freshness check; paused/reduced receives at most one eligible redraw, hidden/suspended receives no writes until drawable. Reset keeps configured color and replacement uses the new config. Retirement discards activation-owned paint state, palette references held by retired surfaces and staging. **Configuration-owned role table (Owner decision, 2026-12-13 JST, PR #38):** the loader may retain one bounded immutable derived table for its current normalized preset and base color, including across retirement and while the retained handle exposes its configured snapshot. The table contains at most six canonical colors and their bounded staging suffix; it has no activation identity, time-dependent state, geometry, surface, evaluator, callback or resource reference. Equal-value configuration updates reuse it; changing or removing the effective preset/color replaces or drops the obsolete table. No global or multi-revision cache is introduced. This exception does not permit retaining retired activation state or drawing resources. Old generation cannot repaint a new one. Neither color nor error data requires a new stylesheet, inline source, network request, CSS variable or loosened CSP: use existing captured native SVG attributes or owner-controlled constant gradient syntax and existing captured CSSOM/readback for Orbit. Validate staging shape/size and color without interpreting caller-provided CSS.

Opacity: **defer library ownership**. Recommend CSS on a dedicated application wrapper, keeping status/focus outside the dimmed wrapper. If Owner later requires owned-group opacity, keep it off primitive paints, define clamping vs rejection, unchanged default and 0%-visibility semantics separately, and qualify compositing/order, publication and S-1. No opacity key is proposed now.

## F05. Redraw cost

Paint-only describes the changed inputs/outputs, not the evaluation schedule. Compare the same candidate build with a matched nonstructural configure at the same revisions without the appearance change, holding initial pose, clock, geometry, size, activation, visibility and redraw opportunities equal. Count absolute and incremental frame callbacks, eligible redraws, geometry evaluate entries, actual Wasm calls (track/evaluate/output pointer/helper as applicable, not JS memory copy), and surface/Wasm initializations or replacements. One paused eligible redraw ordinarily gives 1 vs 1 geometry evaluations; suspended until drawable gives 0 vs 0. Color change or removal must add zero calls, redraws or initialization **relative to that control**, not absolute zero evaluation. No retained geometry cache; independently compare unconfigured output against the frozen original baseline.
