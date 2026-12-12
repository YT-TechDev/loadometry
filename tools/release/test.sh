#!/usr/bin/env bash
# Exercise the dispatch gates with no network access through gh, curl or npm.
# Usage: bash tools/release/test.sh <verified tarball> <identity.json>
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
archive="$(realpath "$1")"
identity="$(realpath "$2")"
scratch="$(mktemp -d)"
trap 'rm -rf -- "$scratch"' EXIT
mkdir "$scratch/bin"
export RUNNER_TEMP="$scratch" GITHUB_STEP_SUMMARY="$scratch/summary" MUTATIONS="$scratch/mutations"
export GITHUB_EVENT_NAME=workflow_dispatch GITHUB_REPOSITORY=YT-TechDev/loadometry GITHUB_REPOSITORY_ID=1485638285
export GITHUB_REF=refs/heads/main GITHUB_WORKFLOW_REF="$GITHUB_REPOSITORY/.github/workflows/release.yml@refs/heads/main"
export GITHUB_RUN_ID=123 GITHUB_RUN_ATTEMPT=1
RELEASE_COMMIT="$(git -C "$root" rev-parse HEAD)"
export GITHUB_SHA="$RELEASE_COMMIT" GITHUB_WORKFLOW_SHA="$RELEASE_COMMIT"
RELEASE_VERSION=0.1.0
RELEASE_SHA256="$(sha256sum < "$archive" | cut -d ' ' -f 1)"
TEST_INTEGRITY="$(jq -er .artifacts.tarball.integrity "$identity")"
RELEASE_APPROVAL="$(jq -cn --arg commit "$RELEASE_COMMIT" --arg version "$RELEASE_VERSION" \
  --arg sha "$RELEASE_SHA256" --arg integrity "$TEST_INTEGRITY" \
  '{commit: $commit, version: $version, sha256: $sha, integrity: $integrity, previousLatest: null}')"
export RELEASE_MODE=validate RELEASE_COMMIT RELEASE_VERSION RELEASE_SHA256 TEST_INTEGRITY RELEASE_APPROVAL
unset NODE_AUTH_TOKEN NPM_TOKEN NPM_ID_TOKEN ACTIONS_ID_TOKEN_REQUEST_URL ACTIONS_ID_TOKEN_REQUEST_TOKEN

cat > "$scratch/bin/gh" <<'STUB'
#!/usr/bin/env bash
set -eu
[[ $1 == api ]]
path=${2#repos/YT-TechDev/loadometry/}
case "$path" in
  git/ref/heads/main) printf '%s\n' "${FAKE_MAIN:-$RELEASE_COMMIT}" ;;
  actions/workflows/444011023/runs)
    jq -cn --arg sha "${FAKE_CI_SHA:-$RELEASE_COMMIT}" --arg result "${FAKE_CI:-success}" '
      {workflow_runs:[{id:456,run_attempt:1,head_sha:$sha,head_branch:"main",
        repository:{id:1485638285},head_repository:{id:1485638285},workflow_id:444011023,
        path:".github/workflows/rust-core.yml",event:"push",status:"completed",conclusion:$result}]}' ;;
  actions/runs/456/attempts/1/jobs)
    jq -cn --arg sha "$RELEASE_COMMIT" --arg web "${FAKE_WEB:-success}" '
      {jobs:(["core","package","web"] | map({name:.,head_sha:$sha,status:"completed",
        conclusion:(if . == "web" then $web else "success" end)}))}' ;;
  environments/npm-release|environments/npm-release-finalize)
    [[ ${FAKE_ENV:-protected} != absent ]] || exit 1
    jq -cn --arg env "${path#environments/}" --argjson owner "${FAKE_REVIEWER:-271404462}" '
      {name:$env,id:789,protection_rules:[{type:"required_reviewers",reviewers:[{type:"User",reviewer:{id:$owner}}]}],
        deployment_branch_policy:{protected_branches:false,custom_branch_policies:true}}' ;;
  environments/*/deployment-branch-policies)
    jq -cn --arg branch "${FAKE_BRANCH:-main}" '{total_count:1,branch_policies:[{name:$branch,type:"branch"}]}' ;;
  actions/runs/123/approvals)
    jq -cn --argjson owner "${FAKE_APPROVAL_ACTOR:-271404462}" '
      [{state:"approved",user:{id:$owner},environments:[{id:789}]}]' ;;
  git/matching-refs/tags/v0.1.0) printf '%s\n' "${FAKE_MATCHING_REFS:-[]}" ;;
  releases\?per_page=100) printf '%s\n' "${FAKE_RELEASES:-[]}" ;;
  *) printf 'unexpected gh %s\n' "$*" >> "$MUTATIONS"; exit 90 ;;
esac
STUB
cat > "$scratch/bin/curl" <<'STUB'
#!/usr/bin/env bash
set -eu
[[ ${!#} == https://registry.npmjs.org/* ]]
out=''
while (( $# )); do
  if [[ $1 == --output ]]; then shift; out=$1; fi
  if [[ $1 == https://registry.npmjs.org/* ]]; then url=$1; fi
  shift
done
case "$url" in
  */loadometry) printf '%s' "${FAKE_PACKAGE_STATUS:-404}" ;;
  */loadometry/0.1.0)
    jq -cn --arg integrity "$TEST_INTEGRITY" '
      {name:"loadometry",version:"0.1.0",dist:{integrity:$integrity,
        tarball:"https://registry.npmjs.org/loadometry/-/loadometry-0.1.0.tgz"}}' > "$out"
    printf '%s' "${FAKE_VERSION_STATUS:-404}" ;;
  */-/package/loadometry/dist-tags) printf '{"latest":"0.1.0"}\n' > "$out"; printf 200 ;;
  */-/loadometry-0.1.0.tgz)
    if [[ ${FAKE_REGISTRY_ARCHIVE:-} ]]; then cp "$FAKE_REGISTRY_ARCHIVE" "$out"; else printf other > "$out"; fi
    printf 200 ;;
  *) exit 91 ;;
esac
STUB
cat > "$scratch/bin/npm" <<'STUB'
#!/usr/bin/env bash
set -eu
if [[ $* == --version ]]; then printf '11.19.1\n'; exit 0; fi
printf 'npm %s\n' "$*" >> "$MUTATIONS"
[[ $1 == stage && $2 == publish && -f $3 && " $* " == *' --fetch-retries=0 '* ]]
jq -cn --arg integrity "$TEST_INTEGRITY" '
  {loadometry:{name:"loadometry",version:"0.1.0",integrity:$integrity,stageId:"mock-stage-001"}}'
STUB
chmod +x "$scratch/bin/"*
export PATH="$scratch/bin:$PATH"

release=(bash "$root/tools/release/release.sh")
passes=0
reject() {
  local diagnostic=$1
  shift
  if "$@" > "$scratch/result" 2>&1 || ! grep -Fq "$diagnostic" "$scratch/result" || [[ -s $MUTATIONS ]]; then
    cat "$scratch/result" >&2
    printf 'Expected rejection with no write: %s\n' "$diagnostic" >&2
    exit 1
  fi
  passes=$((passes + 1))
}

"${release[@]}" preflight
"${release[@]}" verify-build "$identity" "$archive"
test ! -e "$MUTATIONS"
for change in '.qualifiedRuntime = false' 'del(.qualifiedRuntime)'; do
  jq "$change" "$identity" > "$scratch/identity.json"
  reject 'qualified runtime' "${release[@]}" verify-build "$scratch/identity.json" "$archive"
done
reject 'Invalid staging mode' "${release[@]}" stage "$archive"
reject 'Invalid finalization mode' "${release[@]}" finalize "$archive"
reject 'canonical main' env GITHUB_REPOSITORY_ID=1 "${release[@]}" preflight
reject 'canonical main' env GITHUB_REF=refs/heads/release/v0.1.0 "${release[@]}" preflight
reject 'expected commit must match' env GITHUB_WORKFLOW_SHA=wrong "${release[@]}" preflight
reject 'expected commit must match' env RELEASE_COMMIT='bad; exit 0' "${release[@]}" preflight
reject 'Missing or mismatched Owner approval' env RELEASE_APPROVAL='' "${release[@]}" preflight
reject 'Missing or mismatched Owner approval' env RELEASE_VERSION=0.1.1 "${release[@]}" preflight
reject 'tip of main' env FAKE_MAIN=other "${release[@]}" preflight
reject 'Rust Core push CI must have passed' env FAKE_CI=failure "${release[@]}" preflight
reject 'Rust Core push CI must have passed' env FAKE_CI_SHA=other "${release[@]}" preflight
reject 'Required CI jobs did not pass' env FAKE_WEB=skipped "${release[@]}" preflight

export RELEASE_MODE=stage-bootstrap
reject 'new dispatch' env GITHUB_RUN_ATTEMPT=2 "${release[@]}" preflight
reject 'sole reviewer' env FAKE_REVIEWER=1 "${release[@]}" preflight
reject 'allow only the main branch' env FAKE_BRANCH=other "${release[@]}" preflight
reject 'explicitly approve this run' env FAKE_APPROVAL_ACTOR=1 "${release[@]}" stage "$archive"
reject 'HTTP 404' env FAKE_VERSION_STATUS=200 "${release[@]}" stage "$archive"
reject 'no registry package record' env FAKE_PACKAGE_STATUS=200 "${release[@]}" stage "$archive"
reject 'requires the Owner' "${release[@]}" stage "$archive"
reject 'no OIDC grant' env NODE_AUTH_TOKEN=mock ACTIONS_ID_TOKEN_REQUEST_URL=mock "${release[@]}" stage "$archive"
reject 'bootstrap path' env RELEASE_MODE=stage-oidc "${release[@]}" preflight
cp "$archive" "$scratch/${archive##*/}"
printf changed >> "$scratch/${archive##*/}"
reject 'Archive SHA-256 differs from the approval' "${release[@]}" stage "$scratch/${archive##*/}"

export RELEASE_MODE=finalize
reject 'tip of main' env FAKE_MAIN=other "${release[@]}" finalize "$archive"
# ID-based downloads used to add an artifact-name directory. The release job
# reads the filename directly under the configured extraction path.
download="$RUNNER_TEMP/release-archive"
downloaded_archive="$download/${archive##*/}"
nested="$download/loadometry-0.1.0-verified-artifact"
mkdir -p "$nested"
cp "$archive" "$nested/"
reject 'Archive is missing' "${release[@]}" finalize "$downloaded_archive"
mkdir "$downloaded_archive"
reject 'Archive must be a regular file' "${release[@]}" finalize "$downloaded_archive"
rmdir "$downloaded_archive"
ln -s "$nested/${archive##*/}" "$downloaded_archive"
reject 'Archive must be a regular file' "${release[@]}" finalize "$downloaded_archive"
rm "$downloaded_archive"
mv "$nested/${archive##*/}" "$downloaded_archive"
other_integrity="sha512-$(printf 'different bytes' | openssl dgst -sha512 -binary | openssl base64 -A)"
wrong_approval="$(jq -c --arg integrity "$other_integrity" '.integrity = $integrity' <<< "$RELEASE_APPROVAL")"
reject 'Archive npm integrity differs from the approval' env RELEASE_APPROVAL="$wrong_approval" \
  "${release[@]}" finalize "$downloaded_archive"
reject 'must be publicly readable' "${release[@]}" finalize "$downloaded_archive"
reject 'Registry archive bytes differ' env FAKE_VERSION_STATUS=200 "${release[@]}" finalize "$archive"
reject 'Release tag already exists' env FAKE_VERSION_STATUS=200 FAKE_REGISTRY_ARCHIVE="$archive" \
  FAKE_MATCHING_REFS='[{"ref":"refs/tags/v0.1.0"}]' "${release[@]}" finalize "$downloaded_archive"
reject 'GitHub Release already exists' env FAKE_VERSION_STATUS=200 FAKE_REGISTRY_ARCHIVE="$archive" \
  FAKE_RELEASES='[{"tag_name":"v0.1.0","draft":true}]' "${release[@]}" finalize "$archive"

env RELEASE_MODE=stage-bootstrap NODE_AUTH_TOKEN=mock "${release[@]}" stage "$downloaded_archive"
test "$(wc -l < "$MUTATIONS")" = 1
grep -Fq 'mock-stage-001' "$GITHUB_STEP_SUMMARY"
printf 'Passed %s no-write rejection checks, validation-only, and a mocked stage receipt.\n' "$passes"
