# ADR-0010 — v0.2.0 Motion & Customization direction

Status: **Accepted** (product direction and logical responsibility boundaries only). Owner decision: 2026-12-12 JST. Scope: v0.2.0 planning. No existing decision or accepted mathematical, rendering, delivery or public API contract is superseded or amended.

## Context

Loadometry v0.1.1 has been published. The six-preset catalog, Rust Core, embedded Wasm, TypeScript Web Host, SVG/CSS renderer, typed Playground and measurement foundation are established. Expanding geometry, camera behavior and rendering simultaneously would increase mathematical validation, runtime and maintenance costs. Improve the depth of shared capabilities before expanding the catalog.

The current camera uses quaternion-based rotation composition and centered orthographic projection. Spatial presets already have independent object and camera tracks with Linear, EaseInOutSine and EaseInOutCubic easing for moving paths. Static camera base orientation and zoom changes through `configure()` do not interpolate between the old and new settings. Block retains its fixed analytic view. See [D2 motion](../specifications/motion-d2.md), [D3 catalog](../specifications/preset-catalog-d3.md) and [API](../api.md).

## Decision

### Product priorities

- **Motion Control:** improve time, interpolation, camera transition and motion-control flexibility.
- **Appearance Control:** improve expressive control of color, palette, opacity and shading within the selected renderer's capabilities.
- **Developer Experience:** prioritize human-friendly and AI-friendly declarative configuration, consistent types, schema, capabilities, validation errors, defaults and executable examples. Reuse existing package documentation and normalization; avoid duplicate sources of truth.

These are development priorities, not approval of individual features or API signatures.

### Logical responsibilities

| Responsibility | Direction |
| --- | --- |
| Object Motion | Preserve existing semantics; extend only under approved contracts. |
| Camera Motion | Preserve independent periodic camera paths and track semantics. |
| Camera Transition | Treat transitions between view states as a distinct responsibility; investigate finite-duration interpolation and reuse existing easing. |
| Camera Interaction | Treat input-driven camera control and damping as distinct from periodic motion and transitions; implementation scope remains open. |
| Transform & Projection | Reuse existing quaternion, rotation and projection foundations where applicable. |
| Rendering | Retain the SVG/CSS production renderer and container-relative presentation. |

Logical separation does not mandate new modules, classes, APIs, dependencies or a new renderer. Preserve the existing computation/Host boundary; introduce abstractions only when needed by selected features.

### Scope boundaries

- Retain the existing six presets. Preserve Block (CUBE) visual identity and fixed-view mathematical and SVG contracts; arbitrary-view Block is deferred.
- Helix and Wave may be refined using the previous Creative Lab visual direction. Recover original assets where possible; distinguish reconstruction from exact recovery. Other preset refinements require demonstrated value.
- Defer new geometry families, alternate production renderers and Native/Mobile implementations. Research assets do not constitute renderer adoption.
- Preserve existing public API behavior, zero runtime dependencies, platform-independent computational semantics and qualified lifecycle/security boundaries. No breaking API change is approved.
- Preserve application ownership of progress and state, reduced-motion behavior, accessibility and resource cleanup. General-purpose motion use cases may be explored without committing to a new public lifecycle API.
- Reuse Phase 7C measurements for targeted regression assessment. Comprehensive optimization and renderer research are deferred until representative workloads exist; no unsupported performance or compatibility claims.

## Open decisions

The exact feature set, API shapes, interpolation algorithms (including SLERP), composition order, transition interruption and retargeting, pause/reset/configure behavior, interaction precedence, timing semantics, zoom/target bounds, appearance capabilities and schema changes remain unadopted. Define the applicable mathematical and lifecycle invariants before production changes. In particular, decide how periodic camera motion and a transition compose and how reduced motion and cancellation affect active transitions.

## Consequences and validation

Shared improvements can benefit multiple presets while limiting the growth of geometry-specific contracts. New behavior still requires evidence of numerical validity, continuity, deterministic configuration admission, lifecycle correctness, accessibility and runtime cost. Use isolated Creative Lab experiments for visual selection, retain the distinct qualification Playground, and reuse historical evidence only within its established scope. Use proportionate targeted testing and independent review for consequential changes.

The [Phase 8 roadmap](../roadmap.md#v020--motion--customization) defines the working sequence. Existing [ADR-0007](ADR-0007-renderer-runtime-direction.md), [ADR-0008](ADR-0008-public-api-integration-profile.md), [ADR-0009](ADR-0009-package-wasm-delivery.md) and archived accepted decisions remain authoritative. No runtime implementation, merge, release, deployment or additional phase execution is authorized by this record alone.
