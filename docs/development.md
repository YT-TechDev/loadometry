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
| `packages/web/src/public/` | Public ESM entry and adopted declarations of the `loadometry` package |
| `crates/loadometry-wasm/` | Release Wasm crate (workspace member) built from the evaluator bindings in `packages/web/experiments/wasm/src/` |
| `packages/loadometry/` | Package metadata, build, allowlist and identity checks, and packed-tarball acceptance |
| `examples/playground/` | Packed-package Playground, local build and server, fixtures and software smoke |
| `docs/` | Current product, API, architecture, decisions, specifications and workflow indices |
| `docs/reference/`, `docs/guides/` | User-facing API reference, preset guide, integration guides (Vanilla TypeScript, React, Next.js) and environment guide. Keep them aligned with the [public API specification](specifications/public-api-5a.md); fenced examples tagged `file=` are complete, copyable files (Phase 5C checked them by hand against the packed package; there is no automated check yet) |
| `research/architecture/` | Immutable original architecture subtree, including accepted source contracts and historical evidence |
| `research/experiments/` | New standalone research prototypes (when added) |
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

For mathematical changes, run the applicable release, conformance-feature, frozen-harness and candidate checks in CI. The frozen self-check still expects historical paths; use the temporary compatibility layout documented in [research](../research/README.md#legacy-reproduction-layout). See the [conformance guide](../tools/conformance/math/README.md).

### Web

```sh
npm --prefix packages/web ci
npm --prefix packages/web run typecheck
npm --prefix packages/web run lint
npm --prefix packages/web test
```

For browser integration changes, build the private ordinary and conformance Wasm experiments and install the locked browser engines as specified in CI. Then run the applicable browser, evaluator and realm checks. Browser setup or infrastructure failures are not product-test failures; investigate the actual failed step before remediation.

### Package

The build defaults to the private development package (`0.1.0-dev.0`, `private: true`). Its package inputs come from the pinned Phase 5E commit, which must be present in Git history. The explicit `--publication` flag uses the package metadata and inputs from the current checkout (`private: false`). Both modes pack locally. Registry publication requires separate Owner authorization under the [publication checklist](publication-checklist.md).

```sh
umask 022                            # Node 24.22.3, npm 11.19.1, Rust 1.88.0
chmod 644 packages/loadometry/{package.json,README.md,LICENSE,LOADOMETRY-AGENTS.md,docs/*.md,schema/config.schema.json}
rustup target add wasm32-unknown-unknown
npm --prefix packages/web ci --ignore-scripts
node packages/loadometry/build.mjs --publication
version="$(node -p 'require("./packages/loadometry/package.json").version')"
node packages/loadometry/check.mjs --publication "target/package/loadometry-$version.tgz"
node packages/loadometry/identity.mjs <checkoutA> <checkoutB>   # two clean builds at different paths
node packages/loadometry/test/node.mjs
node packages/loadometry/test/acceptance.mjs --engines chromium,firefox,webkit
node packages/loadometry/test/bfcache.mjs --engines chromium,firefox,webkit
node packages/loadometry/test/consumers/packed.mjs --publication
node packages/loadometry/test/consumers/react.mjs
node packages/loadometry/test/consumers/next.mjs
```

The build writes `target/package/` (tarball, `manifest.json` with hashes and sizes, and a separate test build with a probe that never enters the tarball). The acceptance runners load only the packed tarball; the consumer runners install it with pinned tools into scratch projects outside the repository (`LOADOMETRY_5B_SCRATCH`). `acceptance.mjs --baseline <bundle>` adds the pre-S-1 negative control. The Phase 5B-R1 regressions run with the default items; `acceptance.mjs --r1-only` and `bfcache.mjs --size-only` run them alone ([R1 corrections](../research/evidence/phase-5b-r1/README.md)). The Phase 5B-R2 regressions also run with the default items, and `acceptance.mjs --r2-only` runs them alone ([R2 corrections](../research/evidence/phase-5b-r2/README.md)). The Firefox and WebKit BFCache drivers are described in `bfcache.mjs`. [Phase 5B evidence](../research/evidence/phase-5b/README.md)

The offline consumer docs and schema live under `packages/loadometry/`. When the package version or accepted public configuration changes, update these files with the Phase 5C reference and guides in the same PR. Compare the schema and preset tables to `packages/web/src/config.ts` and the accepted declarations. Inspect the packed artifact, check links and anchors, type-check `file=` snippets against the packed declarations, and compare the schema against the packed `normalizeConfig` using JSON fixtures. The API reference records the expected Orbit geometry gap between schema and runtime validation. The package manifest records the shipped files' hashes and sizes.

### Playground

Use the [Playground guide](playground.md) to build and serve the verified published v0.1.0 tarball, run the public-package demonstration and collect local evidence. The [offline analysis commands](playground.md#evidence-contract-and-analysis) validate version 1 records against their published or historical Phase 5E identity and compare compatible trials. Run `node --test examples/playground/build.test.mjs` to build and test the Playground before running `node --test examples/playground/measurement.test.mjs` against the verified local ESM. The [Phase 6B procedure](phase-6b-qualification.md) maps physical evidence to the retained backlog.

### Private motion playground

Build the private spatial-preset Wasm variant (`orbit-d1` build feature) from the repository root. The fixture inlines the trusted R3 bootstrap before it loads the playground.

```sh
rustup target add wasm32-unknown-unknown
cargo build --release --locked --target wasm32-unknown-unknown \
  --manifest-path packages/web/experiments/wasm/Cargo.toml \
  --target-dir target/web-wasm-orbit --features orbit-d1
npm --prefix packages/web ci
npm --prefix packages/web run build
node packages/web/test/browser/run.mjs serve
```

Visit `http://127.0.0.1:3000/runtime`. Use the comparison to view all six presets, then select one to edit its geometry and tracks. The Orbit motion study illustrates two traversal durations. Pause and edit the object or camera phase to inspect a fixed pose. Use Reset to restore the configured initial phases. The size selectors include 24, 48, 96 and 160 CSS px. Change the system reduced-motion preference to exercise static presentation and restoration.

Use Import JSON to apply a full configuration and Export JSON to read back the normalized settings. An unsupported setup reports the validation error and retains the last admitted configuration. Destroy and Remount exercise slot release and reacquisition.

The targeted headless checks also load the ordinary Wasm build for the Block regression comparison. Build it alongside the spatial-preset variant and install the locked Playwright engines.

```sh
cargo build --release --locked --target wasm32-unknown-unknown \
  --manifest-path packages/web/experiments/wasm/Cargo.toml \
  --target-dir target/web-wasm
npm --prefix packages/web exec -- playwright install --with-deps chromium webkit firefox
npm --prefix packages/web run test:browser:runtime
```

The [D3 captures](../research/evidence/phase-4d-d3/README.md) show the actual playground at each size and document reproduction. Physical-device visual and performance qualification remains in the [roadmap backlog](roadmap.md#qualification-backlog).

### Visual and performance work

Use the existing browser fixtures and the relevant reproduction procedures:

- [Phase 4C-A functional reproduction](../research/architecture/evidence/phase-4c-a/reproduce.md).
- [Phase 4C-B performance reproduction](../research/architecture/evidence/phase-4c-b/reproduce.md).
- [Physical-device procedure](../research/architecture/evidence/phase-4c-b/physical-device-procedure.md).
- [Phase 4D-D4 renderer and runtime harness](../research/experiments/renderer-d4/README.md) for the integrated six-preset runtime ([evidence](../research/evidence/phase-4d-d4/README.md)).

Distinguish a prototype, a software observation, a physical-device observation and a qualified production result. Headless WebKit does not establish native Safari coverage. Do not infer display presentation from DOM submission or absence of memory leaks from ownership counters alone.

## Architecture and current planning

Start with the [product](product.md), [API](api.md), [architecture](architecture.md) or [roadmap](roadmap.md) according to the task. The roadmap is the working status index and carries the remaining qualification obligations.

The [decision index](decisions/README.md) and [specification index](specifications/README.md) identify the binding baseline. See [research](../research/README.md) only for relevant original records or research tasks. Working summaries and proposals do not supersede those contracts. Reconcile new behavior through approved scoped amendments. Deferring a qualification check does not close it.

## PR reporting

Keep the report short: objective, files changed, tests and actual outcomes, CI link and candidate identity where relevant, known limitations and requested Owner decision. Use NOT RUN or NOT VERIFIED for missing evidence rather than implying success. Stop when the agreed task is complete.
