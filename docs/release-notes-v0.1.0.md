# Loadometry v0.1.0 release notes

Published on 2026-12-11. Install with `npm install loadometry`. The [publication record](publication-checklist.md#v010-publication-record) records the final archive identity and GitHub recovery. [npm package](https://www.npmjs.com/package/loadometry) · [GitHub Release](https://github.com/YT-TechDev/loadometry/releases/tag/v0.1.0) · [Qualification report](phase-6c-qualification.md)

## Features

- Six decorative SVG/CSS presets: Block, Orbit, Helix, Crystal, Wave and Particle. The five spatial presets support independent object and camera tracks. Block keeps its fixed analytic view.
- JSON-compatible configuration, container-relative sizing, and automatic reduced-motion handling. The application owns its work, progress, status, focus, layout and cancellation.
- An ESM-only package with embedded WebAssembly, no runtime dependencies, and three exports: `createLoader`, `normalizeConfig` and `LoaderError`. TypeScript declarations, a configuration schema and offline integration guidance are included.
- Synchronous `hide()` and `destroy()`, with cleanup and same-container reuse. Importing the module and using `normalizeConfig` work in SSR. Create loaders in the browser.

## Compatibility

Browser admission is capability-based. Compatibility claims cover the tested packed consumer configurations and controlled Strict CSP with `'wasm-unsafe-eval'`. The approved scope excludes ChatGPT Sites-specific Strict CSP compatibility. Each iframe uses its own enrolled realm and follows the [iframe lifecycle conditions](decisions/ADR-0008-public-api-integration-profile.md#iframe-lifecycle).

Three scoped iPhone Safari BFCache observations passed functionally. Transient presentation on iPhone and the historical Firefox restore timeout remain open. Native macOS Safari, iPadOS Safari, VoiceOver and native forced colors remain unverified. See [capabilities, tested versions and known limitations](guides/environment.md).

Physical FPS and supported instance counts are unestablished. Comprehensive performance qualification and high-load optimization are deferred until before stable release.
