# Phase 3A-Q handover

The Phase 3A Draft PR description pins the exact candidate commit and tree for review. Verify those values against the remote branch and the local checkout before using this evidence. The fixed main base is `bca3260ce2fb36367c05ae9c359d6f708681baa5`, tree `d7a838fee57f84dcf52d68bbefa09a5a3b7324c6`. Use branch `test/mathematical-conformance-foundation` in `YT-TechDev/loadometry` (repository ID 1485638285). [Phase 3A report](report.md)

## Reproduce on the pinned checkout

Run from the repository root with Python 3.10+ on POSIX and standard Git tools:

```sh
git rev-parse HEAD 'HEAD^{tree}'
git ls-remote origin refs/heads/main refs/heads/test/mathematical-conformance-foundation
sha256sum -c docs/architecture/evidence/phase-3a/SHA256SUMS
python3 -B tools/conformance/math/corpus.py
python3 -B tools/conformance/math/run.py selfcheck
python3 -B tools/conformance/math/run.py candidate -- python3 -B tools/conformance/math/reference_candidate.py
git diff --check bca3260ce2fb36367c05ae9c359d6f708681baa5 HEAD
git diff --name-status bca3260ce2fb36367c05ae9c359d6f708681baa5 HEAD
```

The self-check emits a stable verdict transcript. To compare it to the committed result without modifying the checkout:

```sh
(
  set -e
  phase3a_replay_log=$(mktemp)
  trap 'rm -f "$phase3a_replay_log"' EXIT
  python3 -B tools/conformance/math/run.py selfcheck > "$phase3a_replay_log"
  cmp "$phase3a_replay_log" docs/architecture/evidence/phase-3a/verification.log
)
```

Author observations were 261/261 unique fixtures with zero false rejections or category errors and 522/522 evaluations after reordering. The four known escapes and all 45/45 declared mathematical mutations were rejected at their expected stages and categories. Four admissible variants passed. All 103 historical cases were mapped and the eight archival files matched their SHA-256 values. [Validation transcript](validation.log) · [Raw results](verification.log)

## Independent reviewer obligations

1. Verify the Draft PR candidate commit and tree, the main base, the changed-path scope and the artifact manifest. Confirm the specification identity, provenance and history preservation.
2. Review strict wire parsing, input and result validation, failure framing, transport limits and isolation of the external reference. Review the oracle, its dyadic rounding and sine interval proof, exact timed folding and independence from the candidate and legacy code.
3. Reproduce the corpus, all author controls and the external-candidate run. Reconcile the legacy crosswalk and the 13-ID strict-clause coverage. Review the R2 boundary evidence and the precedence of hard checks.
4. Review the mutation registry, unmodified controls, expected and observed causes, and admissible and inapplicable dispositions. Treat any material surviving non-equivalent mutant, false rejection or ambiguous specification outcome as a qualification issue.
5. Record the independent AC-1 through AC-8 assessment and any findings for the Owner. G5b remains FAIL / OPEN until independent qualification passes. G5c remains NOT RUN. Phase 3B requires a separate Owner authorization after G5b PASS.

[Protocol and oracle](../../../../tools/conformance/math/README.md) · [Coverage and control dispositions](coverage.md) · [Adopted gates](../../adoption-and-development-gates.md)

## Recovery checkpoint

Resume from the Draft PR pins and the evidence manifest. Before any author-side retry, recheck the remote main and branch against those pins. Reuse the fixed corpus and verified transcript. If the candidate changes, refresh only the affected evidence and publish the new identity for review. At Phase 3A delivery, the outstanding action is separate independent qualification.
