# Phase 4B SVG renderer and visual prototype

The private Web Host draws the eight-cube motif from the ordinary Rust/Wasm experiment. The baseline is PR #4's integrated main `5d6c57d3c4bcf72c7c7d47cec7274a1e7b31fc99` with tree `7fb840f83eb19f0f0684cc31dbc4cc118681eb03`. GitHub reports repository ID `1485638285` and accepted PR head `8bbda7d2b567f12e3eb2c7cbab992cc0bdc734f8`. [Prior CI](https://github.com/YT-TechDev/loadometry/actions/runs/47902919617)

Production and Release remain **NOT QUALIFIED**. Phase 4B records implementation and bounded functional checks against LM-HOST-0.1-proposal.2 and LM-MATH-0.1-proposal.2.

## Run the prototype

From the repository root with the pinned Rust toolchain and Node 24:

```sh
npm --prefix packages/web ci
npm --prefix packages/web run build
rustup target add wasm32-unknown-unknown
cargo build --release --locked --target wasm32-unknown-unknown \
  --manifest-path packages/web/experiments/wasm/Cargo.toml --target-dir target/web-wasm
node packages/web/test/browser/run.mjs serve
```

Open `http://127.0.0.1:3000/svg`. The page has independent light and dark slots, a 24 × 24 button icon, a padded card, a fractional slot and application-owned lifecycle controls. It uses `h=0.5`, `g=0.75`, `D=1,500,000 μs`, Linear and EaseInOutSine. The browser's reduced-motion preference selects the assembled static pose.

## Publication and ownership

1. The existing Host admits and copies the evaluator's binary64 result with `ownPose`. The SVG preparer reads the owned pose, selects topology and stages a primitive containing only dimensions, a palette key and three or 24 quadrilaterals. Pose, clock, timeline and sign identities retain their existing authority.
2. The private optional `Surface.stage` decodes, validates bounds and constructs all attribute strings before the final guard. The Host checks activation, revision, drawable state, exact session and surface plus the exclusive attempt identity. The attempt owns one immutable selected sample and one geometry batch. The surface independently checks native slot document, connectivity and exact parentage. Obsolete staging is discarded in the protected call's unwind. The optional surface release belongs to the original acquisition's existing Ledger lease. Legacy marker surfaces keep their primitive publication path.
3. The attached sequence uses captured and uncurried DOM operations from the slot's realm. Native function source and accessor descriptors are checked at acquisition with the module's captured intrinsics. An instance override, later prototype replacement or named JS forwarding function cannot participate. An incompatible native operation or wrapped prototype fails closed. The profile assumes standard JavaScript intrinsics at module bootstrap and a consumer-owned, independently sized slot. Chromium 145 exercises this boundary. BrowserPlatform also uses captured native cancellation with numeric handles on the revocation path before withdrawal.
4. The span has a closed shadow tree containing only a plain SVG root and 24 reusable inert paths. A normal full-motion frame writes 24 path attributes. A palette change adds at most 24 fill attributes and a size change adds at most one viewBox attribute. Initial attachment uses two native insertions. Neither styles nor accessibility attributes are updated on frame commits. There are no custom element definitions or customized built-ins in the subtree, application callbacks, foreign descendants, script, URLs, event attributes or layout reads. Setting `d`, `fill` and `viewBox` and inserting these nodes can queue style, layout and observer work in Chromium. The operations leave that work outside the synchronous commit. The stylesheet for the demo belongs to the fixture page.
5. If a native write throws, the surface synchronously removes its SVG and span before propagating the presentation error. The Host then retires and releases that acquisition. Successful evaluation is recorded independently and the failed submission establishes no commit. Native withdrawal removes the private visual first even if the shell has moved. For an externally contaminated shell the renderer leaves foreign light DOM in place and reports ownership plus cleanup failure. On initialization failure the detached pieces are dropped with no attached writes and any independent acquired resources still release. Explicit withdrawal or destroy revokes authority while preparation is open. Only its protected private work can unwind. Release drops references, performs no DOM writes and is claimed once. Chromium tests observe native mutations, immediate detachment and the acquisition identities through the R1–R8 sequences.

## Numerical fit

- For validated `h ≤ rhoMax = RN(h+g) ≤ 5`, FastTwoSum with `rhoMax` first returns the sign of the exact residual of `RN(rhoMax+h)`. Both inputs and every nonzero residual in this domain are normal binary64 values and the sum is at most 6. Advancing the positive binary64 bit pattern exactly once for a positive residual gives the least upper binary64 `R`. Monotonicity of nearest-even rounding puts every rounded endpoint within `[-R,R]`. The preparer constructs endpoints by correctly rounded sums and differences from the common represented `rho`.
- The three coefficients of the screen-up vector use the nearest binary64 encoding of √29, one multiplication and one division. If `u=2^-53`, their relative error is bounded by `4u`. Two rounded additions and at most three multiplications give an absolute dot error bound of `10u·R·sum(abs(b))`. This uses the sum of absolute terms and covers cancellation. The screen-right bound is smaller. The summed-coefficient denominator and division, selection of the smaller bound, multiplication by `k` and the inward factor add fewer than `10u` of relative upper error to the scale. There is one further multiplication and one centered addition per output coordinate. The fit dimensions and bounded model ensure the nonzero binary64 intermediates in these operations are normal.
- The inward factor `1-2^-20` leaves approximately `2^-21` of slot extent at each limiting edge for `k=1`, before binary64 errors. Conversion to binary32 rounds normal coordinates within `2^-24` relative error and subnormal coordinates within `2^-150` absolute error. The minimum accepted extent is `2^-125`, where the latter is at most `2^-25` of the extent. The possible binary32 rounding of the viewBox dimension is also covered by the inward margin. The prototype caps coordinates at `2^23` CSS px to stay below browser layout saturation. The individual round-trip decimal coordinates are checked against both the requested and rounded viewBox bounds before publication. There is no stroke or decoration expansion. The local viewport clips independently of this pre-clip fit.
- The fit cache keys on physical content dimensions. The immutable motion configuration and coefficient are fixed for its lifetime. SVG uses matching CSS dimensions at any DPR. A reported zero extent suspends at the Host. Nonfinite or negative observations are Host errors and finite positive extents outside the supported numerical range fail preparation.
- Contact selects a single hull with three exterior faces. Positive logical separation uses eight cubes in ascending exact sign key, with +X, +Y and +Z faces in that order. A shared corner reuses one projected binary32 coordinate pair. Near contact, display conversion and antialiasing can obscure a positive gap while the logical topology stays separated.

## Executed checks

Commands ran in Codex Cloud on Debian GNU/Linux 13 x86-64 with Rust 1.88.0, Node 24.22.3, npm 11.19.1 and locked Playwright Chromium 145.0.7632.6. Browser captures are headless Chromium PNGs at CSS viewport 1200 × 900 and DPR 1.

| Check | Observed result |
| --- | --- |
| `cargo fmt --all -- --check`, locked all-targets Clippy with and without conformance | PASS |
| Locked `cargo test` debug and release, with and without conformance | PASS |
| Pinned Phase 3A-R1 digest and manifests for 3A-R1, 3B, 4A and 4A-R1, frozen corpus and verifier selfcheck | PASS |
| Locked native debug and release builds, wire checks and frozen candidate runs | PASS, 523 evaluations for each profile with zero unexpected results |
| `npm ci`, `npm run typecheck`, `npm run lint`, `npm test` | PASS, existing Host/clock and six deterministic SVG cases |
| Locked ordinary and conformance Wasm builds, Wasm crate formatting | PASS |
| `npm run test:browser` | PASS, existing Host fixture plus real Chromium SVG path. The existing fixture's native background-tab visibility transition was unavailable and its controlled visibility event fallback ran. |
| `node packages/web/test/browser/evaluator-input.mjs` | PASS, 39 invalid inputs and 15 exact poses per backend |
| Frozen browser mathematical candidate and decimal tick checks, Wasm and TypeScript | PASS, 523 evaluations per backend with zero unexpected results |
| SVG topology, extent and ray reference | PASS, 6,089 at contact, 5,666 at intermediate separation and 5,334 at maximum separated pixel samples outside the ±1.25 CSS px neighborhood of face transitions. Zero discrepancies. Reversed order produced 389 mismatches. Wrong-contact tiles produced 24 nonempty paths where the Unified check requires 3. |

The existing `web` CI job exercises the new suite via the existing `npm run test:browser` step. The repository's workflow and SHA pins also continue to match the historical digest. Test-only native fault injection changes compiled JS at two sites through the Chromium test server route, with no runtime hooks in the renderer. The partial-initialization case causes the sixth path allocation to fail. The attached-write case makes the second path update pass an invalid attribute name to native `setAttribute`. A preceding visible mutation is observed, the observer sees the root already withdrawn, and the failed attempt records mathematical success plus a separate presentation error.

## Captures and scope

Use the same locked browser installation as Web CI, then run:

```sh
npm --prefix packages/web exec -- playwright install chromium
LOADOMETRY_SVG_CAPTURE=/tmp/loadometry-phase-4b \
  node packages/web/test/browser/run.mjs svg-capture
```

The archive delivered with the review contains a manifest with candidate SHA/tree, application sizes, evaluator digest, capture clock, OS kernel, browser/version and DPR. It includes five full fixtures with exact clock samples, six slot crops at maximum separation and eight ordered live PNG frames from the ordinary Wasm demo on native rAF. The ordinary artifact is 11,803 bytes with SHA-256 `867f4ada6d0375e39273066a11ab5595401684fd61043ecda621fdc8bf535683`. Its exports are memory, output_ptr, phase, timed, __data_end and __heap_base. Live sample diversity and owned node counts are exploratory observations. The captures establish no physical-device timing or display result.

Changed paths are confined to the private renderer and the Host/Browser coordination required by the publication boundary, Web test commands and fixtures, and this new evidence directory. Accepted specifications, historical evidence, frozen verification files, Rust Core, Wasm binding implementation, lockfiles and workflow are byte-preserved.

Subpixel edge samples, physical and high-DPR displays, Firefox, Safari, forced colors, assistive technology, visual preferences and broader workload/performance qualification remain open. Native methods are verified for the current Chromium profile. The numerical limit permits subpixel CSS boxes that can yield no recognizable ink. LM-2A-F01 remains open for physical-device evidence. LM-2B-F01 and LM-2C-F01 await the Owner's visual qualification and decision on the provisional palette and small-size guidance. No Wasm distribution, public API, ABI or release decision is recorded here.
