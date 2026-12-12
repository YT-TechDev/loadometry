# Loadometry v0.1.1 release notes

This patch updates the package metadata and documentation. The Wasm, ESM entry and TypeScript declarations retain their qualified v0.1.0 identities.

## Publication

The Owner-approved pipeline validated the archive, staged it through npm Trusted Publishing with provenance, and finalized the GitHub Release after interactive npm 2FA approval. The npm and GitHub archives match byte for byte. GitHub published the release on 2026-12-11 at 18:00:36 UTC. [npm package](https://www.npmjs.com/package/loadometry/v/0.1.1) · [GitHub Release](https://github.com/YT-TechDev/loadometry/releases/tag/v0.1.1) · [Publication record](publication-checklist.md#v011-publication-record)

## In the npm package

- The package identifies itself as `loadometry@0.1.1`. Its README links to the matching release, release notes and versioned copies of the offline guides, API reference and schema.
- The offline integration guide includes Phase 7A's npm installation instructions and records the scoped iPhone Safari BFCache observations, controlled-host Strict CSP coverage and outstanding compatibility checks. The package remains ESM-only with embedded Wasm and no runtime dependencies.

## In the repository

- Phase 7A aligned the project documentation with the published v0.1.0 package and recorded its publication and GitHub finalization recovery. [v0.1.0 publication record](publication-checklist.md#v010-publication-record)
- Phase 7B migrated the Playground site modules to TypeScript and checks them against the declarations from the exact published `loadometry@0.1.0` tarball. CI exercises archive verification, offline builds and browser smoke. The Playground retains its v0.1.0 artifact pin. Historical qualification evidence refers to its original private Phase 5E artifact. [Playground](playground.md)
- Phase 7C added repeatable measurement workloads, version 1 JSON evidence export and offline validation and comparison of compatible trials. The measurement path is exercised by the three-engine software smoke. The Playground and measurement tools are outside the npm package. [Measurement and evidence analysis](playground.md#evidence-contract-and-analysis)

## Compatibility and qualification

Browser admission remains capability-based. The existing scope covers tested packed consumer configurations and controlled-host Strict CSP with `'wasm-unsafe-eval'`. ChatGPT Sites-specific Strict CSP is outside that scope. Iframes require their own enrolled realm and follow the [iframe lifecycle conditions](decisions/ADR-0008-public-api-integration-profile.md#iframe-lifecycle).

Three scoped iPhone Safari BFCache scenarios passed functionally. Transient iPhone presentation and the historical Firefox restoration timeout remain open. Native macOS Safari, iPadOS Safari, VoiceOver, other native assistive technology and native forced colors remain unverified. [Compatibility guide](guides/environment.md)

The measurement tooling provides software observations. Physical FPS and supported instance counts remain unestablished, and comprehensive performance qualification and high-load optimization remain deferred until before stable release.
