# 8B-4 · Camera interaction and damping

**Hypothesis.** Immediate response is the smallest predictable control; an optional half-life can soften updates without recoupling the periodic/object clock. Before claiming feasibility, require normalized finite output, bounds [0.25, 1], sign-invariant shortest-path interpolation, fixed-target error < 1e-8 rad and < 1e-10 zoom at 30/60/120 Hz, and continuity at same-time manual takeover. Browser smoke must demonstrate isolated drag/wheel/pinch, scrolling outside the pad, reduced motion, and a distinguishable A/B transient.

## See it

From repo root: `python3 -m http.server 4198 --bind 127.0.0.1`; open `http://127.0.0.1:4198/research/experiments/v020-campaign/camera/`. Drag fast, pause, and compare immediate first motion against 120 ms settling. Repeat while a transition and the periodic world orbit are active; the input begins from the sampled base, and periodic time does not reset. Try Cancel, toggle reduced motion in browser settings, and change slot size (24–320 px). Neither panel is the production renderer or fixed-view Block. Both previews receive the same timestamped gestures.

## Model and policies

- Base-state manual rotation uses world-axis quaternion premultiplication; display composes `qMotion ⊗ qBase`. Phase is app-clock input; there is no mutable camera timer inside the math. Non-fixed views and UI controls are experimental.
- Immediate updates use candidate A. B uses `-expm1(-ln(2) * dt / halfLife)`, equivalent to `1 - exp(-lambda * dt)`, `lambda = ln(2) / halfLife`. Exact-geodesic interpolation avoids the archived near-angle nlerp approximation for this experiment. Fixed-target remaining distance follows `2^(-t/halfLife)`; sampled moving input does not.
- Starting input samples and cancels the finite transition. Immediate ownership avoids competing writers and does not resume a stale destination. Automatically retargeting/restarting the old transition after release would add a policy and could visibly move away from what the user chose. The trial release instead settles the last manual goal; cancel/blur holds the current base and discards outstanding deltas. Capture cleanup is application-local. The keyboard nudge is a demo alternative, not an accessibility qualification.
- The app owns opt-in wheel capture and touch-action only in the pad; Ctrl-wheel is not captured. A library-owned implementation would have to define event consumption, focus, platform gesture precedence and ownership across mounts. No tested value justifies that expansion.
- Reduced motion suppresses periodic/object motion and makes deliberate input or a new target immediate; preference change cancels pending motion. The proof excludes continuity when enabling/disabling periodic composition itself (including a possible pose jump at a preference toggle). The production rest pose, phase restoration and input treatment on mobile remain Owner decisions.

## Results and reproduction

`node verify.mjs` produced [numerical.json](numerical.json). The three rates covered 210 fixed-target samples; moving-target angle differs by ~0.67° between 30 and 120 Hz on the included sampled gesture. Additional controls check sign, same-time takeover, independent periodic motion, cancellation, reduced mode and invalid input.

`node cost.mjs` produced [cost.json](cost.json): seven order-alternated pairs, 30k synthetic camera ticks per side per run. This is JavaScript model cost only, not device/render cost or a budget.

[browser.json](browser.json) is headless software Chromium. With Playwright 1.58.2 installed outside the repo, run `NODE_PATH=/path/to/dependencies/node_modules node browser.cjs` while serving the pages. Set `CHROMIUM_EXECUTABLE` for a compatible local browser or install `@sparticuz/chromium@143.0.4` outside the repo and use `LM_SERVERLESS_CHROMIUM=1`. `LM_URL` overrides loopback origin. Mouse, wheel and Chromium touch protocol inputs are automated; native trackpad/pinch, cross-engine behavior, physical presentation and perceptual preference were not evaluated. State cleanup and phase assertions are model tests, not a browser lifetime proof.

**Selection:** ADOPT CANDIDATE: app-owned controls and immediate response. DEFER default damping/API: retain 120 ms as an experimental comparison, not a public value or behavior; require Owner judgment on visible lag/settling and gesture contracts. REJECT library-owned listeners for the first slice.
