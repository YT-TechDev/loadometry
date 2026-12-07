# Phase 3C independent qualification handover

Phase 3B author verification applies to the HEAD and tree recorded in the Draft PR. Independent review and the G5c decision require separate owner authorization.

Verify the PR's exact revision, the signed main baseline and the changed paths. Compare the new Core against the accepted mathematical specification. Inspect the exact admission path shared by normal construction and fault injection, semantic validation precedence, integer reduction and the one end-to-end numeric budget. Review the adapter's exact tick conversion and bit-preserving return path. Use the Phase 3B transcripts to compare observable results. Executable hash reproducibility was observed for the same host and toolchain.

From the repository root on Linux with the pinned Rust toolchain and a POSIX Python 3.10 or newer runtime:

```sh
git rev-parse HEAD 'HEAD^{tree}'
git diff --check 408f6eb20acb3ad70009cd92675dc39bf705fe04 HEAD
git diff --name-status 408f6eb20acb3ad70009cd92675dc39bf705fe04 HEAD
sha256sum -c docs/architecture/evidence/phase-3a-r1/SHA256SUMS
sha256sum -c docs/architecture/evidence/phase-3b/SHA256SUMS
python3 -B tools/conformance/math/corpus.py
python3 -B tools/conformance/math/run.py selfcheck
python3 -B tools/conformance/math/run.py candidate -- python3 -B tools/conformance/math/reference_candidate.py

cargo fmt --all -- --check
cargo clippy --all-targets --locked -- -D warnings
cargo clippy --all-targets --features conformance --locked -- -D warnings
cargo test --locked
cargo test --release --locked
cargo doc --no-deps --locked
cargo tree --locked -e normal

cargo build --locked --target x86_64-unknown-linux-gnu --features conformance --example math_candidate
cargo build --release --locked --target x86_64-unknown-linux-gnu --features conformance --example math_candidate
for profile in debug release; do
    worker="target/x86_64-unknown-linux-gnu/$profile/examples/math_candidate"
    sha256sum "$worker"
    python3 -B tests/conformance/wire.py "$worker"
    python3 -B tools/conformance/math/run.py candidate -- python3 -B tests/conformance/candidate.py "$worker"
done
```

Record independently observed results and findings against the reviewed revision. The historical G5a PASS and independent G5b PASS carry forward from PR #2. Q01–Q22 remain NOT RUN. Production and release remain NOT QUALIFIED. [Implementation report](report.md) · [Requirement coverage](coverage.md)
