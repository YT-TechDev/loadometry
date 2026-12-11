# Loadometry publication checklist

The Owner approved preparation of `loadometry@0.1.0` within the [Phase 6C compatibility scope](phase-6c-qualification.md#v010-publication-candidate), including the Sites-specific Strict CSP exclusion. Approval of the revised tarball, the main commit, npm staging, interactive promotion and GitHub finalization are separate release decisions.

## v0.1.0 candidate

| Field | Verified value |
| --- | --- |
| Archive | `loadometry-0.1.0.tgz` (55,584 bytes) |
| Metadata | `loadometry@0.1.0`, MIT, ESM-only, `private: false`, no runtime dependencies, scripts or `publishConfig` |
| Repository | `https://github.com/YT-TechDev/loadometry` with directory `packages/loadometry` |
| Revised SHA-256 | `541f38ca012d9824b0b99a4a6edc4092e6d1337ff15528af022f14bc1a7f8ffe` |
| Revised npm integrity | `sha512-2Y+m9T1AXwQM+wS/LvIW3B3s79I2aN/3EXQSMFyZBnnOq6b92qvIwyoFOw7b0VA5V1rbJvwCZO4Qfdngf2V35A==` |
| Previous publication SHA-256 | `4b9a79397740793b228a367d64d127d189fe43359e7a37bfc3726796f6aedf89` |

Review the [revised qualification evidence](phase-6c-qualification.md#release-workflow-candidate) and [v0.1.0 release notes](release-notes-v0.1.0.md). Anonymous HTTPS GETs for the [package](https://registry.npmjs.org/loadometry) and [version](https://registry.npmjs.org/loadometry/0.1.0) returned HTTP 404 on 2026-12-11 at 06:01, 07:02, 07:36 and 08:06 UTC. Bootstrap checks both again before staging. npm can create the public `0.0.0-stage` placeholder on the first stage request, which requires explicit Owner authorization.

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

After explicit bootstrap authorization, the Owner can download the archive from a successful `validate` run and verify its SHA-256 and npm integrity against the approval. Use npm 11.19.1, sign in interactively on a trusted machine, and check the anonymous package and version URLs immediately before staging. With both URLs returning 404 and the exact archive verified, run the following in an isolated directory. Record the stage ID and verify the archive through the same npm review and 2FA approval steps above.

```sh
npm stage publish ./loadometry-0.1.0.tgz --registry=https://registry.npmjs.org \
  --access=public --tag=latest --ignore-scripts --fetch-retries=0 --json
```

### Trusted Publishing for subsequent patches

After initial publication, open the npm package settings and configure a GitHub Actions Trusted Publisher. Enter owner `YT-TechDev`, repository `loadometry`, workflow filename `release.yml` and environment `npm-release`. Leave direct publish and dist-tag management disabled. Stage-only OIDC is available only to the `stage-oidc` job. Its configuration must complete its first successful publication within two days, so configure it when ready to stage and complete Owner approval for the next patch. If it expires, remove it and recreate the trust configuration before retrying. After a successful OIDC release, set npm Publishing access to **Require two-factor authentication and disallow tokens** and revoke any remaining automation tokens with write access. [npm Trusted Publishing](https://docs.npmjs.com/trusted-publishers/)

For a new patch, update `packages/loadometry/package.json` and add `docs/release-notes-v<version>.md` in the release PR. Rebuild the archive twice to derive its new SHA-256 and npm integrity, then approve the new `main` commit and update the approval variable. The Phase 6C runtime pins apply to this release series until the Owner separately approves revised runtime qualification.

## Verify npm and finalize on GitHub

After npm 2FA approval, obtain separate Owner authorization and dispatch `finalize` with the same approved identity. The Owner approves only the `npm-release-finalize` environment. The job checks the public version, `latest` dist-tag, integrity and canonical tarball URL, then downloads the registry archive and compares its SHA-256 and bytes with the verified Actions artifact. It creates a new tag at the approved commit and a draft GitHub Release with the approved notes from that commit. After GitHub confirms the uploaded asset's SHA-256 and tag target, it publishes the GitHub Release. Existing tags and releases stop automation.

## Recovery

- If npm staging fails or returns an uncertain receipt, inspect npm's **Staged Packages** or run `npm stage list loadometry` interactively. Check the package record, target version and `latest` tag, and compare any staged tarball with the approved digest before deciding to approve, reject or submit. Interrupted bootstrap can leave a public placeholder; use the npm account that owns that package to reconcile the state before authorizing the interactive path. Privileged jobs require a fresh dispatch after reconciliation.
- If npm already serves the intended version, verify the dist-tag, integrity and tarball from the registry, then proceed with separately authorized finalization. A mismatch needs an Owner decision; this workflow never replaces registry state.
- If GitHub finalization is interrupted, inspect the tag SHA, release state and uploaded asset digest. When only the correct tag exists, use the existing tag with separate Owner authorization. For an incomplete draft with the correct tag and notes, attach the exact retained archive if the asset is absent, verify its SHA-256 and publish the draft only after rechecking npm. Escalate a mismatched existing tag, release or asset to the Owner. If the approved commit is no longer the tip of `main`, recover using the retained run and the separately authorized GitHub recovery path.

For local validation without npm writes, run `bash tools/release/test.sh <v0.1.0-tarball> <identity.json>` with the output of the two-checkout identity script. This substitutes GitHub, registry and npm command fixtures for the release operations.
