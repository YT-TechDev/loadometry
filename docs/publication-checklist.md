# v0.1.0 publication checklist

Phase 6C prepares this checklist. Production and release remain **NOT QUALIFIED**. The [Phase 6C report](phase-6c-qualification.md) records evidence for the private development artifact. [ADR-0009](decisions/ADR-0009-package-wasm-delivery.md) requires an explicit Owner release decision before publication enablement.

## Registry observations

| UTC time | Read-only npm registry lookup | HTTP |
| --- | --- | --- |
| 2026-12-11 06:01:16 | [Package `loadometry`](https://registry.npmjs.org/loadometry) | 404 |
| 2026-12-11 06:01:17 | [Version `loadometry@0.1.0`](https://registry.npmjs.org/loadometry/0.1.0) | 404 |

Both endpoints reported no public record at the observed times. Name assignment, ownership, availability at publication time and publish permission require separate verification. No name was reserved.

## Proposed metadata delta

Keep [tracked package metadata](../packages/loadometry/package.json) at `0.1.0-dev.0` and `private: true` during Phase 6C. After the separate Owner decision, the proposed changes in the reviewed publication candidate are:

```diff
-  "version": "0.1.0-dev.0",
+  "version": "0.1.0",
...
-  "private": true
+  "private": false
```

The proposal preserves the package name, export map, files, license and description. It adds no dependencies, scripts or `publishConfig`.

## After Owner authorization

1. Record approval of the release scope, hosting scope and residual limitations. Verify the publication candidate SHA/tree and confirm npm name/version availability and maintainer permission with the authorized publisher.
2. Apply the two metadata changes through a separately reviewed release-enablement change. The [builder](../packages/loadometry/build.mjs) calls the [package checker](../packages/loadometry/check.mjs), which requires `private: true`. The [packed Node import fixture](../packages/loadometry/test/consumers/node-import.mjs) also asserts it. Include a reviewed path that explicitly checks the publication name, version and `private: false`, with every other allowlist, metadata and package rule enforced. Retain strict private-package checks for development. The Playground build and smoke test pin the development artifact. Keep that historical pin and verify the publication artifact separately.
3. Use two clean checkout paths and separate clean target directories, Rust 1.88.0 with `wasm32-unknown-unknown`, Node.js 24.22.3, npm 11.19.1, the locked dependencies, `umask 022` and copied package inputs at mode `0644`. Build and pack both copies. Verify byte identity and record the Wasm, ESM, declaration and publication tarball SHA-256 values. Decode the embedded Wasm and check it against the Wasm hash. Verify the package manifest, ten-file allowlist and version in the archives. The historical development tarball has a different metadata contract and its hash applies only to that historical archive.
4. Run the applicable candidate CI and packed consumer checks with the actual publication archive. Verify that the qualified runtime identity and S-1 evidence still apply and run the required checks for any consequential differences. Confirm the published installation text against that archive and attach the qualification result and exact tarball digest to the Owner approval record.
5. Under explicit publication authorization, recheck the SHA-256 of the exact approved `loadometry-0.1.0.tgz` immediately before the authorized publisher uses it. Do not rebuild or repack between approval, this comparison and publication. After publication, check the registry's version, dist metadata and downloaded tarball against that same digest. Any mismatch stops the procedure.
