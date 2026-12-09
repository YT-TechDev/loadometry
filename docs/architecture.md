# Architecture

This is the current navigation and design summary, not a replacement for accepted specifications. The expanded architecture is Proposed until explicitly adopted.

## Existing implementation

| Boundary | Current baseline |
| --- | --- |
| Mathematical Core | Portable Rust; Block pose, time, easing and interpolation |
| Web evaluation | Private Wasm and TypeScript experiment paths |
| Web Host | TypeScript lifecycle, clock, scheduling, generation and resource ownership |
| Presentation | Fixed orthographic Block SVG with exact contact and bounded painter order |
| Browser integration | R3 early trusted document bootstrap and private surface capabilities |

The existing Block mathematics has independently qualified conformance evidence. The integrated Host/SVG path has bounded functional and performance evidence, not complete production or release qualification. See [Phase 4C-A coverage](../research/architecture/evidence/phase-4c-a/coverage.md) and [Phase 4C-B findings](../research/architecture/evidence/phase-4c-b/findings.md).

## Private D1 candidate

The declarative factory binds the loader handle to early R3 document enrollment. The shared Host retains ownership of generation, clock, readiness, scheduling and retirement. The Block adapter retains its accepted Rust evaluator and fixed-view SVG surface. Orbit evaluates repeat motion, projection and ordering in portable Rust and stages the bounded orthographic frame in its own opaque-disc surface. Both use the same private Wasm build for D1. The existing ordinary and conformance builds continue to support the baseline fixtures. See the [D1 capability table](api.md#d1-integration-boundary) and [Orbit contract](specifications/orbit-d1.md).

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

## Decisions to make during implementation

| Area | Direction |
| --- | --- |
| Configuration and API | JSON-compatible settings, typed preset-specific options, clear update semantics |
| Playback and camera | Independent tracks, phase continuity, explicit units and rotation conventions |
| Evaluation and frame data | Portable semantics, bounded geometry, explicit ownership; avoid unnecessary copies |
| Renderer | Keep existing SVG path; use a bounded experimental spatial adapter for the first vertical slice. Select production backend after functional integration reveals concrete requirements |
| Delivery | Wasm loading, CSP, package entry and R3 integration remain undecided |
| Host | Reuse lifecycle guarantees; document any proposed new trust profile separately |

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
