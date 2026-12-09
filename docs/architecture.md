# Architecture

This is the current navigation and design summary, not a replacement for accepted specifications. The expanded architecture is Proposed until explicitly adopted.

## Existing implementation

| Boundary | Current baseline |
| --- | --- |
| Mathematical Core | Portable Rust for Block pose, easing, interpolation and Orbit camera evaluation |
| Web evaluation | Private Wasm and TypeScript experiment paths |
| Web Host | TypeScript lifecycle, clock, scheduling, generation and resource ownership |
| Presentation | Fixed orthographic Block SVG with exact contact and bounded painter order, plus an opaque-disc surface for Orbit |
| Browser integration | R3 early trusted document bootstrap and private surface capabilities |

The existing Block mathematics has independently qualified conformance evidence. The integrated Host/SVG path has bounded functional and performance evidence, not complete production or release qualification. See [Phase 4C-A coverage](../research/architecture/evidence/phase-4c-a/coverage.md) and [Phase 4C-B findings](../research/architecture/evidence/phase-4c-b/findings.md).

## Private declarative runtime

The declarative factory binds each handle to early R3 document enrollment. The shared Host owns the monotonic clock, readiness, frame dispatch, generation and presentation revision. D2 maps the same elapsed-time sample through independent object and camera anchors, adjusting each only when its configuration requires it. Renderers consume checked frame data and fit to the slot. [D2 motion contract](specifications/motion-d2.md)

Block evaluates the eight fixed-view cubes through the existing pose and admission path. Orbit composes ring motion with the inverse camera orientation in portable Rust, orders the resulting centers by depth and stages the opaque discs inside a fit derived from the ring envelope. Both use the private Orbit-enabled Wasm build. The ordinary and conformance builds continue to support baseline fixtures. [D1 Orbit contract](specifications/orbit-d1.md)

Live edits revise the current presentation or replace the generation when the preset or Orbit count changes. The resource ledger retires obsolete surfaces and attributes deferred cleanup failures to their original activations. [D2 integration boundary](api.md#d2-integration-boundary)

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
| Public configuration and API | Decide supported public types, catalog, and compatibility contract |
| Renderer | Select a production backend after evaluating actual integration requirements |
| Delivery | Decide Wasm loading, CSP, package entry and the supported public integration profile |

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
