# Development guide

This guide supports [AGENTS.md](../AGENTS.md). It is an operational index, not a new architecture decision or a qualification record.

## Repository map

| Path | Responsibility |
| --- | --- |
| `src/`, `tests/` | Portable Rust mathematics and its tests |
| `tools/conformance/math/` | Candidate-facing mathematical conformance tooling |
| `packages/web/src/` | Private TypeScript host, browser integration and SVG renderer |
| `packages/web/experiments/` | Private TypeScript and Rust/Wasm evaluator experiments |
| `packages/web/test/` | Deterministic tests, browser fixtures and measurement tools |
| `docs/architecture/` | Accepted decisions, specifications and qualification plan |
| `docs/architecture/evidence/` | Historical evidence, reproduction procedures and findings |
| `.github/workflows/rust-core.yml` | Authoritative PR and main CI commands |

## Development loop

1. Establish the authorized objective, baseline and success criteria. Inspect only the relevant contracts and code.
2. Implement one bounded change on a separate branch. For visual work, prefer a working preview over an abstract design exercise.
3. Run relevant local checks, review the diff and record actual results. Preserve unrelated files, accepted contracts and frozen evidence.
4. If submission is authorized, open a Draft PR with the change scope, validation, limitations and decisions needed. Verify CI against the actual candidate checkout and do not merge without Owner approval.
5. After an authorized integration, verify the merged tree and main CI before claiming integration complete.

Use the current task and approved phase gates to choose validation. Documentation-only changes need scope and link checks, not a new mathematical or browser qualification campaign. Existing CI still applies. A routine code change needs its targeted regressions and relevant CI. Consequential architecture, security, numerical or lifecycle changes require appropriate independent evidence. A release requires separate Owner approval and applicable qualification.

## Local checks

Run from the repository root unless otherwise indicated. Use the checked-in Rust toolchain, the Node version pinned by CI and locked dependencies. Consult the actual workflow when commands change; the examples below are a convenience, not a substitute for CI.

### Rust

```sh
cargo fmt --all -- --check
cargo clippy --all-targets --locked -- -D warnings
cargo test --locked
```

For mathematical changes, run the applicable release, conformance-feature, frozen-harness and candidate checks in CI. See the [conformance guide](../tools/conformance/math/README.md).

### Web

```sh
npm --prefix packages/web ci
npm --prefix packages/web run typecheck
npm --prefix packages/web run lint
npm --prefix packages/web test
```

For browser integration changes, build the private ordinary and conformance Wasm experiments and install the locked browser engines as specified in CI. Then run the applicable browser, evaluator and realm checks. Browser setup or infrastructure failures are not product-test failures; investigate the actual failed step before remediation.

### Visual and performance work

Use the existing browser fixtures and the relevant reproduction procedures:

- [Phase 4C-A functional reproduction](architecture/evidence/phase-4c-a/reproduce.md).
- [Phase 4C-B performance reproduction](architecture/evidence/phase-4c-b/reproduce.md).
- [Physical-device procedure](architecture/evidence/phase-4c-b/physical-device-procedure.md).

Distinguish a prototype, a software observation, a physical-device observation and a qualified production result. Headless WebKit does not establish native Safari coverage. Do not infer display presentation from DOM submission or absence of memory leaks from ownership counters alone.

## Architecture and current planning

The [architecture index](architecture/README.md) and [adoption and development gates](architecture/adoption-and-development-gates.md) preserve the accepted baseline and its historical decisions. Read later evidence and Owner-approved amendments for subsequent progress.

Phase 4D-C is a planning activity for the expansion from the qualified Block foundation toward a broader motion library. Creative Lab experiments with six presets and camera/playback controls inform that proposal; they do not adopt a production renderer, delivery mechanism, ABI or public API. Keep those choices proposed until the Owner approves them.

The remaining Phase 4C-A/B qualification obligations are recorded in their findings and coverage documents. Deferring their execution while developing creative prototypes does not close them. Reconcile their applicability through approved architecture amendments before release qualification.

## PR reporting

Keep the report short: objective, files changed, tests and actual outcomes, CI link and candidate identity where relevant, known limitations and requested Owner decision. Use NOT RUN or NOT VERIFIED for missing evidence rather than implying success. Stop when the agreed task is complete.
