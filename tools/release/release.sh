#!/usr/bin/env bash
set -euo pipefail

repo=YT-TechDev/loadometry
repo_id=1485638285
owner_id=271404462
ci_workflow_id=444011023
registry=https://registry.npmjs.org
version_pattern='^0[.]1[.](0|[1-9][0-9]*)$'
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

fail() { printf '%s\n' "$*" >&2; exit 1; }
repo_api() { gh api "repos/$repo/$1" "${@:2}"; }

read_approval() {
  [[ ${GITHUB_EVENT_NAME:-} == workflow_dispatch &&
     ${GITHUB_REPOSITORY:-} == "$repo" && ${GITHUB_REPOSITORY_ID:-} == "$repo_id" &&
     ${GITHUB_REF:-} == refs/heads/main &&
     ${GITHUB_WORKFLOW_REF:-} == "$repo/.github/workflows/release.yml@refs/heads/main" ]] ||
    fail "Release requires the canonical main workflow dispatch"
  [[ ${RELEASE_COMMIT:-} =~ ^[0-9a-f]{40}$ &&
     $RELEASE_COMMIT == "${GITHUB_SHA:-}" &&
     $RELEASE_COMMIT == "${GITHUB_WORKFLOW_SHA:-}" &&
     $(git -C "$root" rev-parse HEAD) == "$RELEASE_COMMIT" ]] ||
    fail "Dispatch, workflow, checkout and expected commit must match"
  [[ ${RELEASE_VERSION:-} =~ $version_pattern && ${RELEASE_SHA256:-} =~ ^[0-9a-f]{64}$ ]] ||
    fail "Expected a 0.1.x version and lowercase SHA-256"

  jq -e --arg commit "$RELEASE_COMMIT" --arg version "$RELEASE_VERSION" --arg sha "$RELEASE_SHA256" '
    keys == ["commit", "integrity", "previousLatest", "sha256", "version"] and
    .commit == $commit and .version == $version and .sha256 == $sha and
    (.integrity | type == "string" and test("^sha512-[A-Za-z0-9+/]{86}==$"))
  ' <<< "${RELEASE_APPROVAL:-}" >/dev/null || fail "Missing or mismatched Owner approval record"

  integrity="$(jq -r .integrity <<< "$RELEASE_APPROVAL")"
  previous_latest="$(jq -r .previousLatest <<< "$RELEASE_APPROVAL")"
  if [[ $RELEASE_VERSION == 0.1.0 ]]; then
    jq -e '.previousLatest == null' <<< "$RELEASE_APPROVAL" >/dev/null ||
      fail "Bootstrap requires an absent previous latest version"
    [[ $RELEASE_MODE != stage-oidc ]] || fail "Use the bootstrap path for 0.1.0"
  else
    if [[ ! $previous_latest =~ $version_pattern || $previous_latest == "$RELEASE_VERSION" ]] ||
      ! printf '%s\n' "$previous_latest" "$RELEASE_VERSION" | sort -VC; then
      fail "Expected an earlier 0.1.x latest version"
    fi
    [[ $RELEASE_MODE != stage-bootstrap ]] || fail "Bootstrap is limited to 0.1.0"
  fi

  case "$RELEASE_MODE" in
    validate) ;;
    stage-bootstrap|stage-oidc) environment=npm-release ;;
    finalize) environment=npm-release-finalize ;;
    *) fail "Unknown release mode" ;;
  esac
  archive_name="loadometry-$RELEASE_VERSION.tgz"
  notes="$root/docs/release-notes-v$RELEASE_VERSION.md"
  [[ -s $notes ]] || fail "Missing release notes for the approved version"
}

check_main() {
  local main
  main="$(repo_api git/ref/heads/main --jq '.object.sha')"
  [[ $main == "$RELEASE_COMMIT" ]] || fail "The approved commit is no longer the tip of main"
}

check_ci() {
  local run run_id attempt
  run="$(repo_api "actions/workflows/$ci_workflow_id/runs" --method GET \
    -f branch=main -f event=push -f "head_sha=$RELEASE_COMMIT" -F per_page=1)"
  jq -e --arg sha "$RELEASE_COMMIT" --argjson repo "$repo_id" --argjson workflow "$ci_workflow_id" '
    .workflow_runs[0] | .head_sha == $sha and .head_branch == "main" and
    .repository.id == $repo and .head_repository.id == $repo and .workflow_id == $workflow and
    .path == ".github/workflows/rust-core.yml" and .event == "push" and
    .status == "completed" and .conclusion == "success"
  ' <<< "$run" >/dev/null || fail "Rust Core push CI must have passed on the approved main commit"
  run_id="$(jq -er '.workflow_runs[0].id' <<< "$run")"
  attempt="$(jq -er '.workflow_runs[0].run_attempt' <<< "$run")"
  repo_api "actions/runs/$run_id/attempts/$attempt/jobs" |
    jq -e --arg sha "$RELEASE_COMMIT" '
      ([.jobs[].name] | sort) == ["core", "package", "web"] and
      all(.jobs[]; .head_sha == $sha and .status == "completed" and .conclusion == "success")
    ' >/dev/null || fail "Required CI jobs did not pass on the approved commit"
  printf 'Required push CI run %s (attempt %s) passed.\n' "$run_id" "$attempt"
}

check_environment() {
  local config
  [[ ${GITHUB_RUN_ATTEMPT:-} == 1 ]] ||
    fail "Publication jobs require a new dispatch after reconciliation"
  config="$(repo_api "environments/$environment")"
  jq -e --arg name "$environment" --argjson owner "$owner_id" '
    .name == $name and (.id | type == "number") and
    .deployment_branch_policy == {protected_branches: false, custom_branch_policies: true} and
    ([.protection_rules[] | select(.type == "required_reviewers") |
      [.reviewers[] | [.type, .reviewer.id]]] == [[["User", $owner]]])
  ' <<< "$config" >/dev/null || fail "Release environment must require the Owner as its sole reviewer"
  environment_id="$(jq -er .id <<< "$config")"
  repo_api "environments/$environment/deployment-branch-policies" |
    jq -e '.total_count == 1 and ([.branch_policies[] | [.name, .type]] == [["main", "branch"]])' \
      >/dev/null || fail "Release environment must allow only the main branch"
}

check_owner_review() {
  repo_api "actions/runs/$GITHUB_RUN_ID/approvals" |
    jq -e --argjson owner "$owner_id" --argjson env_id "$environment_id" '
      any(.[]; .state == "approved" and .user.id == $owner and any(.environments[]; .id == $env_id))
    ' >/dev/null || fail "The Owner must explicitly approve this run and environment"
}

file_sha256() { sha256sum < "$1" | cut -d ' ' -f 1; }
file_integrity() {
  local digest
  digest="$(openssl dgst -sha512 -binary "$1" | openssl base64 -A)" || return 1
  printf 'sha512-%s' "$digest"
}

check_archive() {
  local archive=$1 actual
  if [[ ! -e $archive && ! -L $archive ]]; then
    fail "Archive is missing: $archive"
  fi
  [[ -f $archive && ! -L $archive ]] || fail "Archive must be a regular file (no symlinks): $archive"
  actual="$(file_sha256 "$archive")" || fail "Unable to compute archive SHA-256: $archive"
  [[ $actual == "$RELEASE_SHA256" ]] || fail "Archive SHA-256 differs from the approval: $archive"
  actual="$(file_integrity "$archive")" || fail "Unable to compute archive npm integrity: $archive"
  [[ $actual == "$integrity" ]] || fail "Archive npm integrity differs from the approval: $archive"
  node "$root/packages/loadometry/check.mjs" --publication "$archive" |
    jq -e --arg version "$RELEASE_VERSION" '.version == $version' >/dev/null ||
    fail "Archive metadata does not match the approved package"
}

registry_get() {
  curl -q --silent --show-error --max-time 45 --proto '=https' \
    --header 'Cache-Control: no-cache' --output "$2" --write-out '%{http_code}' "$registry/$1"
}

check_registry_before_stage() {
  local version_status package_status
  version_status="$(registry_get "loadometry/$RELEASE_VERSION" "$scratch/version.json")"
  [[ $version_status == 404 ]] || fail "The version must return HTTP 404 (observed $version_status)"
  package_status="$(registry_get loadometry "$scratch/package.json")"
  if [[ $RELEASE_MODE == stage-bootstrap ]]; then
    [[ $package_status == 404 ]] || fail "Bootstrap requires no registry package record (observed $package_status)"
  else
    [[ $package_status == 200 ]] || fail "OIDC staging requires the published package"
    jq -e --arg previous "$previous_latest" --arg version "$RELEASE_VERSION" '
      .name == "loadometry" and .["dist-tags"].latest == $previous and
      (.versions | has($previous) and (has($version) | not))
    ' "$scratch/package.json" >/dev/null || fail "Registry version or latest dist-tag differs from the approval"
  fi
}

stage() {
  local archive=$1
  [[ $RELEASE_MODE == stage-bootstrap || $RELEASE_MODE == stage-oidc ]] || fail "Invalid staging mode"
  check_environment
  check_owner_review
  check_main
  check_archive "$archive"
  check_registry_before_stage
  [[ $(node --version) == v24.22.3 && $(npm --version) == 11.19.1 ]] || fail "Unexpected npm toolchain"

  # Run outside the checkout with isolated config and no alternate npm credentials.
  : > "$scratch/user.npmrc"
  : > "$scratch/global.npmrc"
  [[ -z ${NPM_TOKEN:-}${NPM_ID_TOKEN:-} ]] || fail "Unexpected npm credentials"
  if [[ $RELEASE_MODE == stage-bootstrap ]]; then
    [[ -n ${NODE_AUTH_TOKEN:-} && -z ${ACTIONS_ID_TOKEN_REQUEST_TOKEN:-}${ACTIONS_ID_TOKEN_REQUEST_URL:-} ]] ||
      fail "Bootstrap requires the Owner's stage-only token and no OIDC grant"
    # npm expands this placeholder when reading the isolated config.
    # shellcheck disable=SC2016
    printf '%s\n' '//registry.npmjs.org/:_authToken=${NODE_AUTH_TOKEN}' > "$scratch/user.npmrc"
  else
    [[ -z ${NODE_AUTH_TOKEN:-} && -n ${ACTIONS_ID_TOKEN_REQUEST_TOKEN:-} &&
       -n ${ACTIONS_ID_TOKEN_REQUEST_URL:-} ]] || fail "OIDC requires a GitHub OIDC grant and no npm token"
  fi

  # This is a single submission. A failed or missing receipt requires npm-side reconciliation.
  if ! (cd "$scratch" && env -u GH_TOKEN npm stage publish "$archive" \
      --userconfig "$scratch/user.npmrc" --globalconfig "$scratch/global.npmrc" \
      --cache "$scratch/npm-cache" \
      --registry "$registry" --access public --tag latest --ignore-scripts \
      --fetch-retries=0 --fetch-timeout=60000 --json > "$scratch/stage.json"); then
    fail "Staging did not return success. Reconcile npm stage and registry state before another dispatch."
  fi
  local stage_id
  stage_id="$(jq -er --arg integrity "$integrity" --arg version "$RELEASE_VERSION" '
    .loadometry | select(.name == "loadometry" and .version == $version and .integrity == $integrity) |
    .stageId | strings | select(test("^[A-Za-z0-9_-]{1,128}$"))
  ' "$scratch/stage.json")" || fail "Missing or unexpected stage receipt. Reconcile npm state before retrying."
  # Literal Markdown for the run summary.
  # shellcheck disable=SC2016
  printf 'Staged `loadometry@%s`\n\n- Stage ID `%s`\n- npm integrity `%s`\n- SHA-256 `%s`\n' \
    "$RELEASE_VERSION" "$stage_id" "$integrity" "$RELEASE_SHA256" | tee -a "$GITHUB_STEP_SUMMARY"
}

verify_registry_release() {
  local archive=$1 tarball="loadometry/-/$archive_name"
  [[ $(registry_get "loadometry/$RELEASE_VERSION" "$scratch/version.json") == 200 &&
     $(registry_get '-/package/loadometry/dist-tags' "$scratch/tags.json") == 200 ]] ||
    fail "The approved version and its dist-tags must be publicly readable"
  jq -e --arg version "$RELEASE_VERSION" --arg integrity "$integrity" --arg url "$registry/$tarball" '
    .name == "loadometry" and .version == $version and .dist.integrity == $integrity and .dist.tarball == $url
  ' "$scratch/version.json" >/dev/null || fail "Published version or dist metadata does not match the approval"
  jq -e --arg version "$RELEASE_VERSION" '.latest == $version' "$scratch/tags.json" >/dev/null ||
    fail "Published latest dist-tag does not match the approval"
  [[ $(registry_get "$tarball" "$scratch/registry.tgz") == 200 ]] ||
    fail "Unable to retrieve the approved tarball from the public registry"
  if [[ $(file_sha256 "$scratch/registry.tgz") != "$RELEASE_SHA256" ]] ||
    ! cmp --silent "$archive" "$scratch/registry.tgz"; then
    fail "Registry archive bytes differ from the approval"
  fi
}

finalize() {
  local archive=$1 tag="v$RELEASE_VERSION" release_id
  [[ $RELEASE_MODE == finalize ]] || fail "Invalid finalization mode"
  check_environment
  check_owner_review
  check_main
  check_archive "$archive"
  verify_registry_release "$archive"

  repo_api "git/matching-refs/tags/$tag" |
    jq -e --arg ref "refs/tags/$tag" 'all(.[]; .ref != $ref)' >/dev/null ||
    fail "Release tag already exists or could not be checked"
  repo_api 'releases?per_page=100' --paginate |
    jq -es --arg tag "$tag" 'length > 0 and all(.[][]; .tag_name != $tag)' >/dev/null ||
    fail "GitHub Release already exists or could not be checked"
  check_main

  # Create only new objects. Leave partial state for the Owner to reconcile.
  repo_api git/refs --method POST -f "ref=refs/tags/$tag" -f "sha=$RELEASE_COMMIT" |
    jq -e --arg ref "refs/tags/$tag" --arg sha "$RELEASE_COMMIT" '
      .ref == $ref and .object.sha == $sha
    ' >/dev/null || fail "Tag creation could not be verified. Reconcile GitHub state."
  release_id="$(repo_api releases --method POST -f "tag_name=$tag" -f "target_commitish=$RELEASE_COMMIT" \
    -f "name=Loadometry $tag" -F draft=true -F "body=@$notes" --jq '.id')" ||
    fail "Draft Release creation could not be verified. Reconcile GitHub state."
  [[ $release_id =~ ^[0-9]+$ ]] || fail "Missing draft Release ID. Reconcile GitHub state."
  gh api "https://uploads.github.com/repos/$repo/releases/$release_id/assets?name=$archive_name" \
    --method POST --input "$archive" -H 'Content-Type: application/gzip' |
    jq -e --arg name "$archive_name" --arg digest "sha256:$RELEASE_SHA256" '
      .name == $name and .state == "uploaded" and .digest == $digest
    ' >/dev/null || fail "Release asset could not be verified. Reconcile the draft Release."
  repo_api "git/ref/tags/$tag" | jq -e --arg sha "$RELEASE_COMMIT" '.object.sha == $sha' >/dev/null ||
    fail "Release tag moved. Reconcile the draft Release."
  repo_api "releases/$release_id" --method PATCH -F draft=false -f make_latest=true |
    jq -e --arg tag "$tag" '.tag_name == $tag and .draft == false' >/dev/null ||
    fail "GitHub Release publication could not be verified. Reconcile GitHub state."
  # shellcheck disable=SC2016
  printf 'Verified npm and finalized GitHub Release `%s` (ID %s).\n' "$tag" "$release_id" |
    tee -a "$GITHUB_STEP_SUMMARY"
}

main() {
  read_approval
  case "${1:-}" in
    preflight)
      check_main
      check_ci
      if [[ $RELEASE_MODE != validate ]]; then check_environment; fi
      ;;
    verify-build)
      local identity=$2 archive=$3
      jq -e --arg digest "$RELEASE_SHA256" --arg integrity "$integrity" '
        .toolchain.node == "v24.22.3" and .toolchain.npm == "11.19.1" and
        (.toolchain.rustc | startswith("rustc 1.88.0 ")) and
        (.toolchain.cargo | startswith("cargo 1.88.0 ")) and .embeddedWasmMatches and
        .qualifiedRuntime == true and
        .artifacts.tarball.sha256 == $digest and .artifacts.tarball.integrity == $integrity
      ' "$identity" >/dev/null || fail "Independent build identity differs from the approval, the qualified runtime or locked toolchain"
      [[ ${archive##*/} == "$archive_name" ]] || fail "Unexpected archive filename"
      check_archive "$archive"
      ;;
    stage|finalize)
      local operation=$1 archive=$2
      [[ ${archive##*/} == "$archive_name" ]] || fail "Unexpected archive filename"
      umask 077
      scratch="$(mktemp -d "$RUNNER_TEMP/loadometry-release.XXXXXXXX")"
      trap 'rm -rf -- "$scratch"' EXIT
      "$operation" "$archive"
      ;;
    *) fail "Unknown release operation" ;;
  esac
}

main "$@"
