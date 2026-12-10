# Architecture

This is the current navigation and design summary, not a replacement for accepted specifications. The expanded architecture is Proposed until explicitly adopted.

## Existing implementation

| Boundary | Current baseline |
| --- | --- |
| Mathematical Core | Portable Rust for Block pose, easing, interpolation and spatial-preset geometry, motion and camera projection |
| Web evaluation | Private Wasm and TypeScript experiment paths |
| Web Host | TypeScript lifecycle, clock, scheduling, generation and resource ownership |
| Presentation | Fixed orthographic Block SVG, opaque sphere discs for Orbit, ordered marks for Helix, Wave and Particle, and convex facets for Crystal |
| Browser integration | R3 early trusted document bootstrap and private surface capabilities |

The existing Block mathematics has independently qualified conformance evidence. The integrated Host/SVG path has bounded functional and performance evidence, not complete production or release qualification. See [Phase 4C-A coverage](../research/architecture/evidence/phase-4c-a/coverage.md) and [Phase 4C-B findings](../research/architecture/evidence/phase-4c-b/findings.md).

## Private declarative runtime

The declarative factory binds each handle to early R3 document enrollment. The shared Host owns the monotonic clock, readiness, frame dispatch, generation and presentation revision. D2 maps the same elapsed-time sample through independent object and camera anchors, adjusting each only when its configuration requires it. Renderers consume checked frame data and fit to the slot. [D2 motion contract](specifications/motion-d2.md)

Block evaluates the eight fixed-view cubes through the existing pose and admission path. Orbit composes ring motion with the inverse camera orientation in portable Rust, orders the resulting centers by depth and stages the opaque discs inside a fit derived from the ring envelope. Both use the private Orbit-enabled Wasm build. The ordinary and conformance builds continue to support baseline fixtures. [D1 Orbit contract](specifications/orbit-d1.md)

D3 projects Helix, Crystal, Wave and Particle with the same centered orthographic camera in Rust. Opaque SVG ellipses use a specified depth order for view-facing marks. Convex Crystal emits visible projected polygons with a fixed facet palette. The resource ledger retires obsolete surfaces and attributes deferred cleanup failures to their original activations. A preset change or a variable-cardinality preset's count change replaces the generation. [D3 contract](specifications/preset-catalog-d3.md)

## Proposed expansion

```text
Application / container / work lifecycle
          |
Typed API + JSON configuration
          |
Web Host (clock, lifecycle, scheduling, ownership)
          |
Motion evaluation (explicit time, validated configuration)
  - playback and independent track phases
  - preset geometry / object motion
  - camera transforms and appearance inputs
          |
Owned evaluated frame + presentation context
          |
Renderer (projection, visibility, drawing, resources)
```

The proposed [API foundation](api.md) and [ADR-0006](decisions/ADR-0006-declarative-api-foundation.md) define the configuration/runtime boundary and first vertical slice. These are logical boundaries, not a requirement for separate packages or a general scene graph. Reuse the accepted portable Rust computational boundary and TypeScript host responsibilities. Decide the minimum frame representation from Block and one spatial preset before broad abstraction. No new public ABI is assumed.

Preserve the existing Block evaluator and fixed-view SVG path without weakening their invariants. Do not apply its occlusion proof to arbitrary views. A new renderer must provide the actual capabilities required by its supported configuration, with explicit failure and fallback behavior; it must not own a second animation clock.

## Open decisions

| Area | Direction |
| --- | --- |
| Public configuration and API | **Adopted** ([PR #17](https://github.com/YT-TechDev/loadometry/pull/17); iframe and BFCache conditional on Phase 5B evidence), implemented in Phase 5B as the unpublished `loadometry` package: [ADR-0008](decisions/ADR-0008-public-api-integration-profile.md) and the [public API specification](specifications/public-api-5a.md): an ordinary ESM entry under a trusted-application-realm profile (B) with first-use enrollment and no R3 claim before it; three exports and one typed error. R3 remains the private fixture path |
| Renderer | **Accepted:** [ADR-0007](decisions/ADR-0007-renderer-runtime-direction.md) Option A retains SVG/CSS for all six presets in v0.1.0. Canvas 2D for catalog presets is a deferred research candidate; shared WebGL2 is not adopted |
| Delivery | **Adopted** ([PR #17](https://github.com/YT-TechDev/loadometry/pull/17)), implemented in Phase 5B: [ADR-0009](decisions/ADR-0009-package-wasm-delivery.md): one ESM-only package with embedded Wasm, per-activation compilation (module sharing failed its preregistered criterion in Chromium), `'wasm-unsafe-eval'` as the CSP requirement, capability-based browser support (no shipping-browser claim before Phase 6) and a path-independent release Wasm build. The S-1 surface amendment writes presentation styles through the captured CSSOM, so strict `style-src` without `'unsafe-inline'` renders; the release Wasm crate is `crates/loadometry-wasm` ([Phase 5B evidence](../research/evidence/phase-5b/README.md)) |

Shared WebGL2 is not adopted. The archived [Phase 4D-C1 shared-renderer experiment](../research/experiments/shared-renderer/README.md) reports a one-context experiment with promising small workloads but degraded frame intervals at larger counts. Its evidence is software-browser-only and does not establish performance on physical GPUs, nor a general renderer ranking. Do not turn this into a prerequisite for another open-ended renderer benchmark.

## Normative references

- [Current decision index](decisions/README.md)
- [Current specification index](specifications/README.md)
- [Original architecture index](../research/architecture/README.md)
- [Mathematical semantics](../research/architecture/mathematical-motion-semantics.md)
- [Host and rendering semantics](../research/architecture/host-rendering-semantics.md)
- [Adoption and development gates](../research/architecture/adoption-and-development-gates.md)
- [Qualification plan](../research/architecture/host-rendering-qualification-plan.md)
- [Historical evidence and provenance](../research/architecture/evidence/README.md)

The original architecture subtree is preserved byte-for-byte under `research/architecture/`. The historical index and frozen documents intentionally retain their original status and wording. They do not report current progress. See [roadmap](roadmap.md) for the working status and proposed next steps. Adopt scoped amendments before implementing behavior that conflicts with an accepted contract.
