# Loadometry v0.1.0 release notes

Draft for Owner review. Evaluate the unpublished candidate with `npm install /path/to/loadometry-0.1.0.tgz`. After authorized publication, install with `npm install loadometry@0.1.0`. See the [qualification report](phase-6c-qualification.md) and [publication checklist](publication-checklist.md).

## Features

- Six decorative SVG/CSS presets: Block, Orbit, Helix, Crystal, Wave and Particle. The five spatial presets support independent object and camera tracks. Block keeps its fixed analytic view.
- JSON-compatible configuration, container-relative sizing, and automatic reduced-motion handling. The application owns its work, progress, status, focus, layout and cancellation.
- An ESM-only package with embedded WebAssembly, no runtime dependencies, and three exports: `createLoader`, `normalizeConfig` and `LoaderError`. TypeScript declarations, a configuration schema and offline integration guidance are included.
- Synchronous `hide()` and `destroy()`, with cleanup and same-container reuse. Importing the module and using `normalizeConfig` work in SSR. Create loaders in the browser.

## Compatibility

Browser admission is capability-based. Compatibility claims cover the tested packed consumer configurations and controlled Strict CSP with `'wasm-unsafe-eval'`. The approved scope excludes ChatGPT Sites-specific Strict CSP compatibility. Each iframe uses its own enrolled realm and follows the [iframe lifecycle conditions](decisions/ADR-0008-public-api-integration-profile.md#iframe-lifecycle).

Three scoped iPhone Safari BFCache observations passed functionally. Transient presentation on iPhone and the historical Firefox restore timeout remain open. Native macOS Safari, iPadOS Safari, VoiceOver and native forced colors remain unverified. See [capabilities, tested versions and known limitations](guides/environment.md).

Physical FPS and supported instance counts are unestablished. Comprehensive performance qualification and high-load optimization are deferred until before stable release.
