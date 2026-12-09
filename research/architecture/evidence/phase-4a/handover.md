# Independent Phase 4A review handover

Use the Draft PR head and tree stated in the PR body. Verify the remote head, tree, fixed main parent `70bb81e0f57e221966ea4a543c5e2c315b621a03`, and GitHub Actions run. Diff against main and confirm the accepted documents, Rust production code and dependencies, frozen verifier and prior evidence are byte-identical. This review can assess the Web execution path and Host independently. [Author report](report.md) · [Coverage](coverage.md)

## Replay from the repository root

```sh
sha256sum -c docs/architecture/evidence/phase-3a-r1/SHA256SUMS
sha256sum -c docs/architecture/evidence/phase-3b/SHA256SUMS
sha256sum -c docs/architecture/evidence/phase-4a/SHA256SUMS
cargo test --locked --features conformance --test phase_4a_regressions
cargo test --release --locked --features conformance --test phase_4a_regressions
npm --prefix packages/web ci
npm --prefix packages/web run typecheck
npm --prefix packages/web run lint
npm --prefix packages/web test
rustup target add wasm32-unknown-unknown
cargo build --locked --release --target wasm32-unknown-unknown --manifest-path packages/web/experiments/wasm/Cargo.toml --target-dir target/web-wasm
cargo build --locked --release --target wasm32-unknown-unknown --manifest-path packages/web/experiments/wasm/Cargo.toml --target-dir target/web-wasm-conformance --features conformance
npm --prefix packages/web exec -- playwright install chromium
npm --prefix packages/web run test:browser
for backend in wasm typescript; do
  LOADOMETRY_BROWSER_LOG="/tmp/loadometry-$backend.json" python3 -B tools/conformance/math/run.py candidate -- python3 -B packages/web/test/browser/conformance.py "$backend"
  python3 -B packages/web/test/browser/decimal_ticks.py "$backend"
done
```

Set `CHROMIUM_PATH` to a suitable installed Chromium executable if needed. The native verifier commands remain in the CI workflow. Review LM-3C-F01 for bit-for-bit equal scalar endpoints and LM-3C-F02 for exact common magnitude rather than a coordinate tolerance. Confirm the ordinary Wasm image has no injection export and that browser compilation hashes correspond to the bytes served in that run. Check clock origin after stale preparation, same-generation freshness around the write sequence and the exact scope of old cleanup. The only supplied browser write driver is the nonvisual marker. Qualification of the production SVG boundary remains pending. [CI commands](../../../../.github/workflows/rust-core.yml) · [Comparison](comparison.md)

## Physical follow-up fixture

Build the ordinary Wasm image and Web project with the commands above. Run `node packages/web/test/browser/run.mjs serve` on the Owner device. In that browser open `http://127.0.0.1:3000/?backend=wasm` and `http://127.0.0.1:3000/?backend=typescript`. Use the foreground tab with full motion, then press **Run measurement** and save the JSON. A loopback or trusted HTTPS origin is required for the same-byte Web Crypto digest. Record the physical device and browser, OS, power mode, viewport, zoom, DPR and foreground state. For actual cold trials, use fresh browser profiles and alternate evaluator order. Compare the displayed Wasm digest to the served artifact for each run. Capture physical-device cold evidence before LM-2A-F01 closure or a distribution claim. The marker metrics describe submission events. Device paint needs a production renderer and separate evidence.

For a repeat of the bounded automated comparison, run `node packages/web/test/browser/run.mjs measure`. Five pairs with a fresh Chromium process per arm are sufficient to reproduce the fixture output format. Report the independent verdicts with specific candidate identities and cases exercised. Carry forward G5a, G5b and G5c at their existing scope, and leave full Q qualification, LM-2A-F01, release and distribution decisions open.
