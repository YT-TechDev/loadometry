# Loadometry research

Research assets are retained separately from product development. Start in [docs](../README.md#documentation) for implementation work. Use this directory for targeted research, experiments, qualification and historical reproduction.

## Archive

The original `docs/architecture/` subtree was relocated intact to [architecture/](architecture/README.md). The archived Git tree is `072116ccce07a9eefdbd82774719aa83e8ee8426`, from main `283562b8cd580ec0b2d5258cb7b41a1e99233ee1`. Its original layout, file bytes, manifests, relative links within the subtree and historical statements are preserved. No qualification or architecture decision is altered by relocation.

- [Original architecture index and ADRs](architecture/README.md).
- [Original adoption and development gates](architecture/adoption-and-development-gates.md).
- [All archived evidence and provenance](architecture/evidence/README.md), including the legacy mathematical fixtures and Phase 2–4 records.
- [Integrated functional coverage](architecture/evidence/phase-4c-a/coverage.md) and [software performance findings](architecture/evidence/phase-4c-b/findings.md).
- [Shared WebGL2 experiment](experiments/shared-renderer/README.md), preserved from [PR #10](https://github.com/YT-TechDev/loadometry/pull/10). The original observation run and source revision remain the evidence authority; this is not a production renderer decision.
- [Phase 4D-D4 renderer and runtime harness](experiments/renderer-d4/README.md) and its [software evidence](evidence/phase-4d-d4/README.md), informing the Accepted [ADR-0007](../docs/decisions/ADR-0007-renderer-runtime-direction.md) (Option A).
- [Phase 5A delivery prototype](experiments/delivery-5a/README.md) and its [software evidence](evidence/phase-5a/README.md): preregistered module-sharing evaluation, CSP, packed-tarball consumers and artifact identity, informing the Proposed [ADR-0008](../docs/decisions/ADR-0008-public-api-integration-profile.md) and [ADR-0009](../docs/decisions/ADR-0009-package-wasm-delivery.md). [Phase 5A-R1 corrections](evidence/phase-5a-r1/README.md) add the React regression, declaration check and P-8 baseline; [Phase 5A-R2](evidence/phase-5a-r2/README.md) replaces the React pattern with reference-based change detection and extends the regression. [Phase 5B evidence](evidence/phase-5b/README.md) records the unpublished package implementation: sizes, hashes, two-path identity and packed-tarball acceptance. [Phase 5B-R1](evidence/phase-5b-r1/README.md) records the remediation of the Phase 5B-Q REVISE findings with pre-fix and corrected observations; [Phase 5B-R2](evidence/phase-5b-r2/README.md) does the same for the Phase 5B-Q-R1 findings F02, F03 and F05.

Use [docs/decisions](../docs/decisions/README.md) and [docs/specifications](../docs/specifications/README.md) to locate still-binding contracts. New research evidence should live in `research/evidence/` and standalone research prototypes in `research/experiments/`. Do not modify archived originals to update progress or make their old links appear current. Active conformance tools and private Web evaluator fixtures remain at their existing paths because they participate in builds and CI.

## Legacy reproduction layout

Historical manifests and the frozen mathematical self-check refer to `docs/architecture/` by its original path. CI creates a temporary relative symlink in its disposable checkout before those checks, keeping all original checksum comparisons and pinned inputs unchanged. No compatibility alias is tracked in Git.

For a local POSIX checkout, first ensure `docs/architecture` does not exist (including a dangling symlink). To run a frozen check from the repository root:

```bash
(
  set -e
  test ! -e docs/architecture && test ! -L docs/architecture || exit 1
  ln -s ../research/architecture docs/architecture
  trap 'unlink docs/architecture' EXIT
  sha256sum -c docs/architecture/evidence/phase-3a-r1/SHA256SUMS
  python3 -B tools/conformance/math/run.py selfcheck
)
```

Use the original pinned revisions for historical reproduction, particularly where a manifest contains a prior version of a source file or workflow. The Web CI check already retrieves its recorded historical workflow from Git. The frozen records may contain old repository URLs or paths; use the source commit cited by each report when following those references. The [pre-move tree](https://github.com/YT-TechDev/loadometry/tree/283562b8cd580ec0b2d5258cb7b41a1e99233ee1/docs/architecture) remains available for original-path browsing.
