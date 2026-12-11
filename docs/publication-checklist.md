# v0.1.0 publication checklist

`loadometry@0.1.0` is an unpublished candidate. The Owner approved release preparation with the [Phase 6C compatibility scope](phase-6c-qualification.md#v010-publication-candidate), including the Sites-specific Strict CSP exclusion. The Owner must separately approve the exact archive and authorize publication.

## Registry observations

The following requests were anonymous HTTPS GETs against the public npm registry.

| UTC time | Endpoint | HTTP | Response body |
| --- | --- | --- | --- |
| 2026-12-11 06:01:16 | [Package `loadometry`](https://registry.npmjs.org/loadometry) | 404 | Phase 6C recorded the status |
| 2026-12-11 06:01:17 | [Version `loadometry@0.1.0`](https://registry.npmjs.org/loadometry/0.1.0) | 404 | Phase 6C recorded the status |
| 2026-12-11 07:02:16 | [Package `loadometry`](https://registry.npmjs.org/loadometry) | 404 | `{"error":"Not found"}` |
| 2026-12-11 07:02:16 | [Version `loadometry@0.1.0`](https://registry.npmjs.org/loadometry/0.1.0) | 404 | `"Not Found"` |

Both endpoints returned no public record at the observed times. Availability, name assignment, ownership and the authorized publisher's permission must be checked again at publication time.

## Candidate archive

| Field | Verified value |
| --- | --- |
| File | `loadometry-0.1.0.tgz` (55,524 bytes) |
| Metadata | `loadometry@0.1.0`, `private: false`, MIT, ESM-only, no runtime dependencies, scripts or `publishConfig` |
| SHA-256 | `6cf814217eaaef48618504a03f1c2d8b58c8eac16cb57d0cafbe6f5c4e972402` |
| npm integrity | `sha512-ZSiwi1Ko86xcMxextrQSXNwWUZ9g/HcfuCZF4HSp48ltZSh6wAtYn32AuSoGB3xB84OgHCU7lrUOR/dDfgBTtg==` |
| npm shasum (SHA-1) | `791a3253427ab1cdf3708f78be8a0c805fe0f059` |

The [qualification record](phase-6c-qualification.md#v010-publication-candidate) covers the two clean builds, fixed runtime identity, private Playground pin and candidate checks. Retrieve the retained archive from the Owner-only download in the execution report and save it with the approval record. The [draft release notes](release-notes-v0.1.0.md) describe installation from the candidate and from npm after authorized publication.

## Publication procedure for the authorized publisher

1. Record Owner approval of the candidate SHA and tree from the release Draft PR, archive SHA-256 and npm integrity, and the release scope and remaining limits. Confirm the three required CI jobs passed. Repeat the anonymous registry GETs above and confirm the authorized account's eligibility to publish the name and version. Stop if the observed state differs from the approved plan.
2. In a clean directory, place the exact retained archive and run the commands below with npm 11.19.1. Set `candidate_checkout` to an absolute path to the Owner-approved checkout. Use the same file for review, verification and publication. Stop on any mismatch.

```sh
set -eu
test "$(npm --version)" = 11.19.1
archive=./loadometry-0.1.0.tgz
registry=https://registry.npmjs.org
sha256=6cf814217eaaef48618504a03f1c2d8b58c8eac16cb57d0cafbe6f5c4e972402
integrity=sha512-ZSiwi1Ko86xcMxextrQSXNwWUZ9g/HcfuCZF4HSp48ltZSh6wAtYn32AuSoGB3xB84OgHCU7lrUOR/dDfgBTtg==
shasum=791a3253427ab1cdf3708f78be8a0c805fe0f059
node "$candidate_checkout/packages/loadometry/check.mjs" --publication "$archive"
test "sha512-$(openssl dgst -sha512 -binary "$archive" | openssl base64 -A)" = "$integrity"
printf '%s  %s\n' "$sha256" "$archive" | sha256sum -c -
npm publish "$archive" --registry="$registry" --access=public --tag=latest --ignore-scripts
```

3. After publication, in the same shell, retrieve registry metadata and download the tarball. Record all observed values and stop on any discrepancy.

```sh
npm view loadometry@0.1.0 version dist --json --prefer-online --registry="$registry" > published.json
url="$registry/loadometry/-/loadometry-0.1.0.tgz"
jq -e --arg integrity "$integrity" --arg shasum "$shasum" --arg url "$url" \
  '.version == "0.1.0" and .dist.integrity == $integrity and
   .dist.shasum == $shasum and .dist.tarball == $url' published.json
test "$(npm view loadometry dist-tags.latest --prefer-online --registry="$registry")" = 0.1.0
curl -q --fail --silent --show-error "$url" -o published-loadometry-0.1.0.tgz
printf '%s  %s\n' "$sha256" published-loadometry-0.1.0.tgz | sha256sum -c -
cmp "$archive" published-loadometry-0.1.0.tgz
```

Merge, tagging and GitHub Release creation require their own Owner authorization.
