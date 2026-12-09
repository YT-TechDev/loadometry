# Phase 4A-R2 · Independent differential-review handover

Use the revised Draft PR #4 head and tree recorded in the PR body. Verify the parent `1f477415c3dea6b53a4a22cb2c5df74ef2273cd3` and tree `89e7fa38a5b6e33f1c24519ab8b0b168084e6f27`, the signed main baseline `70bb81e0f57e221966ea4a543c5e2c315b621a03` and both CI jobs. The new manifest pins the revised source, tests, workflow and evidence. Diff against the previous candidate to verify the limited scope and byte preservation of the qualified Rust sources, accepted specifications, frozen verifier, and earlier evidence. [R1 report](report.md)

## Replay

Verify the `Loadometry-Phase-4A-Q.zip` digest in the report, extract in a scratch location and run `sha256sum -c SHA256SUMS.txt` in that archive root. Set `LOADOMETRY_AUDIT_DIR` to the path of the verified extraction. The commands below assume the repository root and a Chromium executable through `CHROMIUM_PATH` or the locked Playwright browser installation.

```sh
sha256sum -c docs/architecture/evidence/phase-3a-r1/SHA256SUMS
sha256sum -c docs/architecture/evidence/phase-3b/SHA256SUMS
sha256sum -c docs/architecture/evidence/phase-4a/SHA256SUMS
sha256sum -c docs/architecture/evidence/phase-4a-r1/SHA256SUMS
npm --prefix packages/web ci
npm --prefix packages/web run typecheck
npm --prefix packages/web run lint
npm --prefix packages/web test
rustup target add wasm32-unknown-unknown
cargo build --locked --release --target wasm32-unknown-unknown --manifest-path packages/web/experiments/wasm/Cargo.toml --target-dir target/web-wasm
cargo build --locked --release --target wasm32-unknown-unknown --manifest-path packages/web/experiments/wasm/Cargo.toml --target-dir target/web-wasm-conformance --features conformance
node "$LOADOMETRY_AUDIT_DIR/scripts/browser-boundaries.mjs" "$PWD"
node packages/web/test/browser/evaluator-input.mjs
npm --prefix packages/web run test:browser
for backend in wasm typescript; do
  LOADOMETRY_BROWSER_LOG="/tmp/loadometry-r1-$backend.json" python3 -B tools/conformance/math/run.py candidate -- python3 -B packages/web/test/browser/conformance.py "$backend"
  python3 -B packages/web/test/browser/decimal_ticks.py "$backend"
done
cargo test --locked --features conformance --test phase_4a_regressions
cargo test --release --locked --features conformance --test phase_4a_regressions
```

Run the same archive probe on the pinned previous candidate in a separate checkout. Build its Web project and ordinary Wasm with the same commands, then compare its exit 1 and nine discrepancies against exit 0 and no findings on R1. Inspect the direct entry points and independently challenge limit conversion, easing selection, exotic JavaScript argument types and valid recovery. Compare all eight sign identities, common half-edge and centers with the specification. Distinguish semantic rejects from actual binding exceptions. Confirm compilation SHA-256 and ordinary export inventory. [CI native and browser commands](../../../../.github/workflows/rust-core.yml) · [Before](audit-before.json) · [After](audit-after.json)

Report the two findings and qualification decisions against the revised candidate. The prior native qualification and Host foundation disposition retain their original scope. Web delivery, production SVG, physical cold-start evidence, Phase 4B entry and integration retain their separate gates.
