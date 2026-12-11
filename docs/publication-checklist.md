# Loadometry publication checklist

## v0.1.0 publication record

The Owner approved the [Phase 6C compatibility scope](phase-6c-qualification.md#v010-publication-candidate), including the Sites-specific Strict CSP exclusion. The exact archive was staged interactively on npm and the Owner approved its promotion there. The npm package and GitHub Release were published on 2026-12-11. [npm package](https://www.npmjs.com/package/loadometry) · [GitHub Release](https://github.com/YT-TechDev/loadometry/releases/tag/v0.1.0) · [Release notes](release-notes-v0.1.0.md)

| Field | Verified value |
| --- | --- |
| Tag and release commit | `v0.1.0` at `a2f35b93a9638d4e038b94ec883dd4dbe48c8a6c` |
| Release tree | `9bfbf057f1d5ebc61f5eb30a7744346820ee10a1` |
| Archive | `loadometry-0.1.0.tgz` (55,584 bytes) |
| Metadata | `loadometry@0.1.0`, MIT, ESM-only, `private: false`, no runtime dependencies, scripts or `publishConfig` |
| Repository | `https://github.com/YT-TechDev/loadometry` with directory `packages/loadometry` |
| SHA-256 | `541f38ca012d9824b0b99a4a6edc4092e6d1337ff15528af022f14bc1a7f8ffe` |
| npm integrity | `sha512-2Y+m9T1AXwQM+wS/LvIW3B3s79I2aN/3EXQSMFyZBnnOq6b92qvIwyoFOw7b0VA5V1rbJvwCZO4Qfdngf2V35A==` |

The finalization job in [run 48776270850](https://github.com/YT-TechDev/loadometry/actions/runs/48776270850/job/149953921901) failed when artifact-ID extraction placed the archive in a subdirectory and the job looked for it one level higher. [PR #26](https://github.com/YT-TechDev/loadometry/pull/26) integrated the extraction hotfix as `f01a842fb797fe64ed4d0e1ccd073947fc42098c`. [Main CI 48781940331](https://github.com/YT-TechDev/loadometry/actions/runs/48781940331) succeeded.

The GitHub-only recovery completed after the hotfix. It attached the verified archive to the GitHub Release and placed the tag at the original release commit. The npm and GitHub archives match the identity above. The v0.1.0 archive is immutable. Changes to packaged documentation on main change the next archive's SHA-256 and npm integrity. Trusted Publishing was still pending at this point in the v0.1.0 closeout.

### Historical v0.1.0 candidate checks

The previous publication candidate had SHA-256 `4b9a79397740793b228a367d64d127d189fe43359e7a37bfc3726796f6aedf89`. See the [revised qualification evidence](phase-6c-qualification.md#release-workflow-candidate). Anonymous HTTPS GETs for the [package](https://registry.npmjs.org/loadometry) and [version](https://registry.npmjs.org/loadometry/0.1.0) returned HTTP 404 on 2026-12-11 at 06:01, 07:02, 07:36 and 08:06 UTC. Bootstrap checks both again before staging. npm can create the public `0.0.0-stage` placeholder on the first stage request, which requires explicit Owner authorization.

## v0.1.1 publication record

### Independently verified publication evidence

| Field | Verified value |
| --- | --- |
| Integrated PR | [#30](https://github.com/YT-TechDev/loadometry/pull/30) |
| Tag and release commit | `v0.1.1` at `6e27f20bd563bdd87cdd758cb80f786dded05b18` |
| Release tree | `34358f6e8f62e9f4506c501815ad603ec42e1965` |
| Main CI | [Rust Core 48834837684](https://github.com/YT-TechDev/loadometry/actions/runs/48834837684) · `core`, `web` and `package` all succeeded |
| npm | [`loadometry@0.1.1`](https://registry.npmjs.org/loadometry/0.1.1), with `latest` at `0.1.1` at closeout and repository directory `packages/loadometry` |
| GitHub Release | [v0.1.1](https://github.com/YT-TechDev/loadometry/releases/tag/v0.1.1), ID `478632092`, published at `2026-12-11T18:00:36Z` |
| Archive | `loadometry-0.1.1.tgz` (55,853 bytes) from both [npm](https://registry.npmjs.org/loadometry/-/loadometry-0.1.1.tgz) and the [GitHub Release asset](https://github.com/YT-TechDev/loadometry/releases/download/v0.1.1/loadometry-0.1.1.tgz) |
| SHA-256 | `9a4a605dc7a46a36c1a8a85e95c4faf54633563ec7659bd0089911d37daf1840` |
| npm integrity | `sha512-gQ0yrF7TiUrGr/GIx6WJmfDa6G7VVeqbtIYndBcOCPbOjEDlrPgEll+X6sFPjbp9FVVrKG27d3iGFYSxohmeoQ==` |
| Provenance | [npm attestations](https://registry.npmjs.org/-/npm/v1/attestations/loadometry@0.1.1) · [Sigstore transparency log entry 4350101935](https://search.sigstore.dev/?logIndex=4350101935) |

The downloaded archives matched byte for byte. Their SHA-256 matched the digest reported by GitHub for asset `866559463`, and the computed SHA-512 integrity matched npm metadata. The npm SLSA provenance names `.github/workflows/release.yml` on `refs/heads/main` at the release commit and identifies the staging run. Its subject SHA-512 matches the archive. The packed ESM, declarations and decoded embedded Wasm match the [Phase 6C runtime digests](phase-6c-qualification.md#artifact-verification) and the published v0.1.0 runtime. The Playground still uses the exact published v0.1.0 tarball. Historical qualification evidence retains its private Phase 5E artifact identity.

### Owner-approved release execution

| Mode | Run and outcome |
| --- | --- |
| `validate` | [48837690294](https://github.com/YT-TechDev/loadometry/actions/runs/48837690294) failed during preflight. `jq` rejected the approval JSON with `Unfinished JSON term at EOF`. |
| `validate` | [48838593451](https://github.com/YT-TechDev/loadometry/actions/runs/48838593451) failed during preflight. The approval JSON contained full-width spaces outside strings and `jq` reported `Invalid numeric literal`. |
| `validate` | [48839143432](https://github.com/YT-TechDev/loadometry/actions/runs/48839143432) succeeded with the corrected approval record and `previousLatest: "0.1.0"`. The run reproduced the approved archive in two independent checkout paths and passed packed-package and consumer checks. |
| `stage-oidc` | [48839892838](https://github.com/YT-TechDev/loadometry/actions/runs/48839892838) succeeded after GitHub recorded `YT-TechDev`'s approval for `npm-release`. npm staged the verified archive as `b165c294-5f81-4402-9eca-5b34bd400d5e` through Trusted Publishing and logged signed provenance. |
| `finalize` | [48841567829](https://github.com/YT-TechDev/loadometry/actions/runs/48841567829) succeeded after GitHub recorded `YT-TechDev`'s approval for `npm-release-finalize`. The job verified the public npm version, `latest`, integrity and archive bytes, created the tag at the approved commit, verified the uploaded asset digest and published the GitHub Release. |

Both malformed inputs failed closed. The `verify` job stopped at the approval check before any build or artifact upload, and GitHub skipped `stage-bootstrap`, `stage-oidc` and `finalize` in both runs.

### Owner-confirmed npm configuration and approval

The Owner confirmed that the GitHub Actions Trusted Publisher status is **Valid** for `YT-TechDev/loadometry`, workflow `release.yml`, environment `npm-release`. Permissions allow npm stage publish only. Direct publish and dist-tag management are disabled. The Owner approved the exact stage interactively with npm 2FA before finalization and updated npm Publishing access to require 2FA and disallow tokens that bypass it. GitHub's deployment approvals and npm's public publication are recorded in the evidence above. These npm settings and the interactive challenge are Owner confirmations.

### v0.1.1 release candidate

[PR #30](https://github.com/YT-TechDev/loadometry/pull/30) records the pre-integration candidate `196fdc14a8d04c3b1413f792a019fba34cade046` with the same tree as the release commit. Two clean checkout paths reproduced the archive and verified the qualified runtime and embedded Wasm, metadata, ten-file allowlist and packed consumers. Its preflight found npm `latest` at `0.1.0`, with version `0.1.1`, tag `v0.1.1` and the GitHub Release still absent. [Candidate CI 48833103185](https://github.com/YT-TechDev/loadometry/actions/runs/48833103185) succeeded.

## Owner setup

1. Use an npm account eligible to publish the public unscoped name `loadometry`. Enable account 2FA and keep recovery codes in the Owner's account records. Make sure the Owner can sign in to npm and approve a staged package interactively. [npm staged publishing](https://docs.npmjs.com/staged-publishing/)
2. After separately authorizing integration, wait for the **Rust Core** push run on the exact `main` commit to pass `core`, `web` and `package`. Record that commit and tree. Configure two GitHub environments, `npm-release` and `npm-release-finalize`. For each, set `YT-TechDev` as the sole required reviewer, turn off administrator bypass, and set **Selected branches and tags** to a single **Branch** rule named `main`. Leave **Prevent self-review** off if the Owner dispatches and approves, or enable it with a separate authorized dispatcher. The workflow checks the environment policy and the run's recorded Owner approval. [GitHub deployment environments](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments)
3. After approving the commit, version and exact tarball, set the repository Actions variable `LOADOMETRY_RELEASE_APPROVAL` to the following JSON shape using the full approved `main` SHA. For future `0.1.x` releases, replace all version-specific values and set `previousLatest` to the expected currently published `latest` version. The workflow deliberately requires the approved tip of `main`; coordinate the staging and finalization window accordingly.

   ```json
   {
     "commit": "<full Owner-approved main SHA>",
     "version": "0.1.0",
     "sha256": "541f38ca012d9824b0b99a4a6edc4092e6d1337ff15528af022f14bc1a7f8ffe",
     "integrity": "sha512-2Y+m9T1AXwQM+wS/LvIW3B3s79I2aN/3EXQSMFyZBnnOq6b92qvIwyoFOw7b0VA5V1rbJvwCZO4Qfdngf2V35A==",
     "previousLatest": null
   }
   ```

4. For the initial release, check whether npm lets you grant **Read and write (stage only)** for this specific new unscoped package. If npm permits that restriction, create the granular token with the shortest feasible expiry, leave **Bypass 2FA** off, and store it only as the `NPM_BOOTSTRAP_STAGE_TOKEN` secret in `npm-release`. Stage-only tokens retain other write capabilities within their grant. If the unpublished name cannot be scoped safely, use the interactive bootstrap below. [npm access tokens](https://docs.npmjs.com/about-access-tokens/)

## Validate, stage and approve

1. In GitHub Actions select **npm Release** (`.github/workflows/release.yml`), choose `main`, enter the approved commit, version and SHA-256, and dispatch `validate`. Check the summary for the commit, run and artifact ID, SHA-256 and npm integrity. The two clean builds use Rust 1.88.0, Node.js 24.22.3, npm 11.19.1, locked dependencies, `umask 022` and `0644` inputs. The job compares qualified runtime digests, embedded Wasm, exact metadata, the ten-file allowlist and packed consumer results. It retains only the verified tarball in Actions for 30 days, subject to repository retention. Validation runs without npm credentials, OIDC or GitHub release write permission.
2. After explicit staging authorization, dispatch the same identity with `stage-bootstrap` for 0.1.0 or `stage-oidc` for a subsequent patch. Review the run's artifact details and approve the `npm-release` deployment as the Owner. The staging job downloads the tarball from that run by artifact ID, verifies the archive again, checks the registry, and submits it with `npm stage publish`. Save the stage ID, run, SHA-256 and npm integrity from the summary. Revoke the bootstrap token and delete its environment secret once staging is confirmed.
3. As the Owner, use npm's **Staged Packages** tab or `npm stage view <stage-id>` and `npm stage download <stage-id>` from an authenticated CLI. Check the version, intended `latest` tag, integrity and downloaded SHA-256 against the Actions summary. For OIDC runs, review the provenance linking the archive to the approved repository and workflow. Approve the exact stage on npm with 2FA or run `npm stage approve <stage-id>` and complete the challenge. [npm stage commands](https://docs.npmjs.com/cli/v11/commands/npm-stage/)

### Interactive bootstrap when a scoped token is unavailable

The Owner used this procedure for the completed v0.1.0 publication. The commands are retained as a record of the initial bootstrap.

After explicit bootstrap authorization, the Owner can download the archive from a successful `validate` run and verify its SHA-256 and npm integrity against the approval. Use npm 11.19.1, sign in interactively on a trusted machine, and check the anonymous package and version URLs immediately before staging. With both URLs returning 404 and the exact archive verified, run the following in an isolated directory. Record the stage ID and verify the archive through the same npm review and 2FA approval steps above.

```sh
npm stage publish ./loadometry-0.1.0.tgz --registry=https://registry.npmjs.org \
  --access=public --tag=latest --ignore-scripts --fetch-retries=0 --json
```

### Trusted Publishing for subsequent patches

1. Reuse the established stage-only npm Trusted Publisher for `YT-TechDev/loadometry`, `release.yml` and `npm-release`. Before staging, the Owner checks that it is **Valid**, stage publish remains its sole permitted operation and Publishing access still requires 2FA with token bypass disabled. [npm Trusted Publishing](https://docs.npmjs.com/trusted-publishers/)
2. Prepare the patch in a release PR. Update package metadata and versioned links, add `docs/release-notes-v<version>.md` and reproduce the archive in two clean checkout paths. Apply the Phase 6C runtime pins until the Owner approves revised runtime qualification. After Owner-approved integration, record the exact `main` commit and tree and wait for successful Rust Core push CI. Verify the current npm `latest`, and confirm that the target npm version, Git tag and GitHub Release are absent.
3. Have the Owner approve that commit, version and archive and set `LOADOMETRY_RELEASE_APPROVAL` using the [JSON shape above](#owner-setup), with the current npm `latest` as `previousLatest`. Parse and compact the record with `jq -ce .` before entering it in GitHub. Keep the approved commit at the tip of `main` through finalization.
4. Dispatch `validate` from `main` with the approved commit, version and SHA-256. Check the successful run and artifact identity. With separate staging authorization, dispatch `stage-oidc` with the same inputs. The Owner reviews the artifact and approves `npm-release`. Record the stage ID and provenance link. Each dispatch runs the existing verification job for its own artifact.
5. Inspect the exact npm stage and approve it interactively with 2FA. With separate finalization authorization, dispatch `finalize` with the same inputs and have the Owner approve `npm-release-finalize`. Verify the public npm metadata, byte equality with the GitHub asset, tag target and published Release. Record the evidence in the checklist and release notes. Use [Recovery](#recovery) for uncertain results or unexpected registry state.

## Verify npm and finalize on GitHub

After npm 2FA approval, obtain separate Owner authorization and dispatch `finalize` with the same approved identity. The Owner approves only the `npm-release-finalize` environment. The job checks the public version, `latest` dist-tag, integrity and canonical tarball URL, then downloads the registry archive and compares its SHA-256 and bytes with the verified Actions artifact. It creates a new tag at the approved commit and a draft GitHub Release with the approved notes from that commit. After GitHub confirms the uploaded asset's SHA-256 and tag target, it publishes the GitHub Release. Existing tags and releases stop automation.

## Recovery

- If npm staging fails or returns an uncertain receipt, inspect npm's **Staged Packages** or run `npm stage list loadometry` interactively. Check the package record, target version and `latest` tag, and compare any staged tarball with the approved digest before deciding to approve, reject or submit. Interrupted bootstrap can leave a public placeholder; use the npm account that owns that package to reconcile the state before authorizing the interactive path. Privileged jobs require a fresh dispatch after reconciliation.
- If npm already serves the intended version, verify the dist-tag, integrity and tarball from the registry, then proceed with separately authorized finalization. A mismatch needs an Owner decision; this workflow never replaces registry state.
- If GitHub finalization is interrupted, inspect the tag SHA, release state and uploaded asset digest. When only the correct tag exists, use the existing tag with separate Owner authorization. For an incomplete draft with the correct tag and notes, attach the exact retained archive if the asset is absent, verify its SHA-256 and publish the draft only after rechecking npm. Escalate a mismatched existing tag, release or asset to the Owner. If the approved commit is no longer the tip of `main`, recover using the retained run and the separately authorized GitHub recovery path.

For local validation without npm writes, run `bash tools/release/test.sh <v0.1.0-tarball> <identity.json>` with the output of the two-checkout identity script. This substitutes GitHub, registry and npm command fixtures for the release operations.

### GitHub-only recovery for the published v0.1.0

Recovery completed on 2026-12-11. The procedure below records the incident and the one-time recovery for reference.

npm already serves `loadometry@0.1.0` after Owner-approved interactive staging and promotion. The [original run](https://github.com/YT-TechDev/loadometry/actions/runs/48776270850) verified the archive and uploaded [artifact 16519770912](https://github.com/YT-TechDev/loadometry/actions/runs/48776270850/artifacts/16519770912). The finalization job downloaded it under an artifact-name directory, then looked for the tarball one level higher. The original release commit is `a2f35b93a9638d4e038b94ec883dd4dbe48c8a6c` (tree `9bfbf057f1d5ebc61f5eb30a7744346820ee10a1`).

Once the hotfix advanced `main`, the normal workflow's approved-tip check prevented a dispatch for the original commit. A dispatch from the original run would also have kept its original workflow revision. The one-time GitHub procedure kept the main-tip rule in place. It required separate explicit Owner authorization for creating `v0.1.0`, creating the draft GitHub Release, uploading the verified archive and publishing the Release. Record the authorization with the commit, SHA-256, npm integrity, run and artifact ID. The commands assume an authenticated Owner session with repository release permissions and require Bash, `gh`, `git`, `curl`, `jq`, `unzip`, `sha256sum` and `openssl`.

From a checkout of `YT-TechDev/loadometry`, use a fresh Bash session for the read-only checks. The commands write temporary local files. The artifact metadata recorded an expiry of 2027-01-10 11:47:01 UTC. If the download is unavailable, use an Owner-retained copy from this exact run and verify the tarball and registry as below. If that copy is also unavailable, stop for an Owner decision.

```bash
set -euo pipefail
umask 077
repo=YT-TechDev/loadometry
commit=a2f35b93a9638d4e038b94ec883dd4dbe48c8a6c
tree=9bfbf057f1d5ebc61f5eb30a7744346820ee10a1
version=0.1.0
tag=v$version
sha256=541f38ca012d9824b0b99a4a6edc4092e6d1337ff15528af022f14bc1a7f8ffe
integrity=sha512-2Y+m9T1AXwQM+wS/LvIW3B3s79I2aN/3EXQSMFyZBnnOq6b92qvIwyoFOw7b0VA5V1rbJvwCZO4Qfdngf2V35A==
artifact_id=16519770912
run_id=48776270850
archive_name=loadometry-$version.tgz
artifact_sha256=9f7dad028f6d2ae9f798eb2802f255ca238d7e31b5f45b50025fa09b167567b7
registry=https://registry.npmjs.org
tarball_url=$registry/loadometry/-/$archive_name
recovery_dir="$(mktemp -d)"
archive="$recovery_dir/$archive_name"

test "$(git rev-parse "$commit^{tree}")" = "$tree"
git show "$commit:docs/release-notes-v$version.md" > "$recovery_dir/notes.md"
test -s "$recovery_dir/notes.md"
gh api "repos/$repo/compare/$commit...main" |
  jq -e --arg sha "$commit" '.merge_base_commit.sha == $sha' >/dev/null
gh api "repos/$repo/actions/runs/48744267242/attempts/1/jobs" |
  jq -e --arg sha "$commit" '
    ([.jobs[].name] | sort) == ["core", "package", "web"] and
    all(.jobs[]; .head_sha == $sha and .status == "completed" and .conclusion == "success")
  ' >/dev/null
gh api "repos/$repo/actions/runs/$run_id/attempts/1/jobs" |
  jq -e --arg sha "$commit" '
    any(.jobs[]; .name == "verify" and .head_sha == $sha and .conclusion == "success")
  ' >/dev/null
gh api "repos/$repo/actions/artifacts/$artifact_id" |
  jq -e --arg sha "$commit" --arg digest "sha256:$artifact_sha256" --argjson run "$run_id" '
    .digest == $digest and .workflow_run.id == $run and
    .workflow_run.head_sha == $sha and .workflow_run.head_branch == "main"
  ' >/dev/null

gh api "repos/$repo/actions/artifacts/$artifact_id/zip" > "$recovery_dir/artifact.zip"
printf '%s  %s\n' "$artifact_sha256" "$recovery_dir/artifact.zip" | sha256sum -c -
test "$(unzip -Z1 "$recovery_dir/artifact.zip")" = "$archive_name"
unzip -p "$recovery_dir/artifact.zip" "$archive_name" > "$archive"
```

In the same session, verify the extracted or retained archive and the current npm state. The write block also rechecks these conditions. Stop on a failed check or any unexpected existing state.

```bash
verify_npm_identity() {
  local digest
  [[ -f $archive && ! -L $archive ]] || return 1
  printf '%s  %s\n' "$sha256" "$archive" | sha256sum -c - || return 1
  digest="$(openssl dgst -sha512 -binary "$archive" | openssl base64 -A)" || return 1
  test "sha512-$digest" = "$integrity" || return 1
  curl -q -fsS --max-time 45 --proto '=https' -H 'Cache-Control: no-cache' "$registry/loadometry/$version" |
    jq -e --arg version "$version" --arg integrity "$integrity" --arg url "$tarball_url" '
      .name == "loadometry" and .version == $version and
      .dist.integrity == $integrity and .dist.tarball == $url
    ' >/dev/null || return 1
  curl -q -fsS --max-time 45 --proto '=https' -H 'Cache-Control: no-cache' "$registry/-/package/loadometry/dist-tags" |
    jq -e --arg version "$version" '.latest == $version' >/dev/null || return 1
  curl -q -fsS --max-time 45 --proto '=https' -H 'Cache-Control: no-cache' "$tarball_url" -o "$recovery_dir/registry.tgz" ||
    return 1
  cmp "$archive" "$recovery_dir/registry.tgz"
}
verify_npm_identity
gh api "repos/$repo/git/matching-refs/tags/$tag" |
  jq -e --arg ref "refs/tags/$tag" 'all(.[]; .ref != $ref)' >/dev/null
gh api --paginate "repos/$repo/releases?per_page=100" |
  jq -es --arg tag "$tag" 'length > 0 and all(.[][]; .tag_name != $tag)' >/dev/null
```

Run the following in the same session only after separate Owner authorization. If any write fails or its result cannot be verified, stop and record the current tag, draft and asset state. Obtain Owner approval for the exact remaining operations before resuming. Do not retry the whole block against a partially created release.

```bash
test "$(gh api user --jq .id)" = 271404462
verify_npm_identity
gh api "repos/$repo/git/matching-refs/tags/$tag" |
  jq -e --arg ref "refs/tags/$tag" 'all(.[]; .ref != $ref)' >/dev/null
gh api --paginate "repos/$repo/releases?per_page=100" |
  jq -es --arg tag "$tag" 'length > 0 and all(.[][]; .tag_name != $tag)' >/dev/null

gh api -X POST "repos/$repo/git/refs" -f "ref=refs/tags/$tag" -f "sha=$commit" |
  jq -e --arg ref "refs/tags/$tag" --arg sha "$commit" '
    .ref == $ref and .object.type == "commit" and .object.sha == $sha
  ' >/dev/null
release_id="$(gh api -X POST "repos/$repo/releases" -f "tag_name=$tag" \
  -f "target_commitish=$commit" -f "name=Loadometry $tag" -F draft=true \
  -F "body=@$recovery_dir/notes.md" |
  jq -er --arg tag "$tag" 'select(.tag_name == $tag and .draft == true) | .id | numbers')"
gh api -X POST "https://uploads.github.com/repos/$repo/releases/$release_id/assets?name=$archive_name" \
  -H 'Content-Type: application/gzip' --input "$archive" |
  jq -e --arg name "$archive_name" --arg digest "sha256:$sha256" '
    .name == $name and .state == "uploaded" and .digest == $digest
  ' >/dev/null
gh api "repos/$repo/git/ref/tags/$tag" |
  jq -e --arg sha "$commit" '.object.type == "commit" and .object.sha == $sha' >/dev/null
gh api -X PATCH "repos/$repo/releases/$release_id" -F draft=false -f make_latest=true |
  jq -er --arg tag "$tag" 'select(.tag_name == $tag and .draft == false) | .html_url'
```
