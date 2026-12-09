# ADR-0001 — Product Scope and Engine Principles

Status: Accepted

YT-TechDev accepted this design for v0.1.0. [R2-qualified source](evidence/README.md#accepted-design-digests) SHA-256 `867671acbcd6b713892d69d945ee33bca3c9a38296cd5c9abb3f36d70ff67b81`.

Decision owner: YT-TechDev · Target milestone: v0.1.0

## Context

Loadometry (“Loading + Geometry”, *Geometry in Motion.*) is an MIT-licensed, Web-first library. A developer should be able to place the same spatial motif inside a button, a results panel or a full-page loading region. Each placement has a different size and wait duration. The application already knows when its work starts, completes, fails or is cancelled. A loader that rearranges the page, delays completion to finish a cycle or communicates a fictitious percentage makes integration harder.

**HUMAN OWNER DIRECTION.** Begin with a 3D loading library. Give it a small computational engine from the first milestone so that developers can customize motion and reuse it across hosts. Visual character, predictable playback and low integration cost are product objectives. A specific renderer, programming language or distribution mechanism is a strategy for meeting them.

## Decision

**DECISION.** Build a geometry-based motion engine specialized for loading experiences. Offer a recognizable geometric motif with usable defaults, declarative customization and a framework-independent Web entry point. Preserve a meaningful sequence of spatial poses independently of how a host draws them. “Engine” here means reusable evaluation of geometry and playback. The first milestone can demonstrate that boundary with a single cohesive motif.

| Placement | Integration the product should support |
| --- | --- |
| Full page | The application supplies a page-sized container and controls overlays, scroll and focus. |
| Section, card or panel | A loader fits the allocated region and can coexist with other instances while the surrounding UI remains usable. |
| Dialog | The dialog owns visibility, focus and dismissal. Its loading region may disappear mid-cycle. |
| Button or embedded element | Motion remains legible at the actual size. The accessible name, activation behavior and disabled state belong to the control. A static cue can serve very small placements. |

**Meaning of loading.** These concepts have different authorities and lifetimes.

| Concept | Meaning and authority |
| --- | --- |
| Playback phase | Position in a configured motion cycle. The evaluator may revisit a pose on the return leg of ping-pong playback. |
| Application progress | A measure of real work supplied by the application when known. Indeterminate work has no implied percentage. |
| Loading lifecycle | The application decides when loading is relevant and when its operation ends. The host manages the visual instance within that interval and responds to application intent. |
| Visual representation | The renderer presents an evaluated pose or a reduced-motion alternative within the supplied region. A static, hidden or destroyed visual has no effect on the work itself. |

A button may finish its request while the cubes are moving apart. The application can immediately show the result and remove the loader. Reaching the assembled pose on the return trip has no completion meaning. Timing options apply to the presentation only.

**Scope envelope.** Start with purposeful spatial transformations, configurable timing, ping-pong playback and independently usable easing and interpolation. Easing shapes progression along a segment. Interpolation evaluates an intermediate value between endpoints. Neither implies a particular formula or public API here. Full scene graphs, arbitrary asset/model import, physics simulation, general game rendering, PBR and advanced lighting fall outside v0.1.0. Loading data, orchestrating requests and owning cancellation belong to the application. Native desktop hosts and renderers are future work. A new loading-specific use case may justify a later extension.

## Rationale

The differentiation hypothesis is that a developer can reuse an identifiable motion across several component sizes, customize it without authoring each surface separately and stop it when work finishes. At button size, a stable silhouette and a readable label may matter more than visible depth. In a larger panel, the spatial relationship between parts may carry the motif. Evaluate both placements before spending effort on more primitives.

Separating pose from presentation makes a simple renderer a viable choice when it can express the motif. It also lets playback semantics survive a renderer change. Neither flexibility nor visual quality requires shipping multiple rendering paths. The benefits to integrators and the perceived value of this motion remain unverified.

## Alternatives Considered

| Direction | Benefit | Reason for the adopted scope |
| --- | --- | --- |
| Preset-only library | Small API and quick adoption for a fixed visual catalog | A credible smaller product if users only select a motif and color. It offers little room for independently configurable motion. |
| General-purpose motion engine | Reusable timelines and composition across domains | Requires composition rules and compatibility obligations before a loading use case needs them. |
| CSS/SVG animation toolkit | Easy embedding and a strong baseline for small, fixed motifs | Useful as a comparison and possible Web presentation strategy. Binding the product definition to DOM elements makes computational reuse across hosts harder. |
| Loading lifecycle utility | Helps coordinate delayed indicators and busy states | Moves the center of the product toward application orchestration. It does not deliver the selected geometric experience. |
| Dedicated geometry-based loading engine | One motion definition can serve multiple placements and render paths | Preferred for the owner's objectives if actual examples show recognizable motion at reasonable integration and runtime cost. |

## Architectural Invariants

- The application owns layout, focus, semantics of controls, real progress and the outcome of work. Starting, repeating, stopping or destroying a visual MUST NOT start, complete or cancel an application operation.
- Render within an explicitly supplied region, including for a full-page loader. A host must preserve surrounding layout and unrelated DOM or platform state. Resizing or destroying one instance must preserve its siblings.
- A motion definition describes geometry and playback independently of DOM nodes, drawing commands, framework components and platform clocks. The evaluator and renderer have distinct ownership. ADR-0002 proposes the computational boundary.
- Playback must remain predictable for the same semantic inputs under the eventual numerical contract. Rendering speed or callback count must not become an implicit definition of progress.
- A user requesting reduced motion must have an intelligible loading experience. A static visual is sufficient where appropriate. Integrators must be able to convey waiting and completion without motion, retain control of accessible status, and avoid duplicate announcements.
- Resource use must be attributable to the visual. Inactive or disposed instances must not perform unneeded continuous work. Startup, transferred bytes and per-instance costs require evidence at realistic sizes and counts. No numeric ceiling is adopted here.

## Consequences

A small initial catalog can exercise the complete product idea. Declarative defaults and independent evaluation create obligations beyond shipping a single animation, particularly around interruption, reduced motion and reuse in multiple containers. Keep the framework-independent path sufficient on its own. A future adapter or native host can reuse the meaning of a motion without dictating how a Web page is structured.

## Validation and Evidence

**VERIFIED FACT** concerns inspected records and their arithmetic. **REPORTED EVIDENCE** describes what the experiments observed. The Phase 1 archive and physical run both record ten 32-instance trials per renderer. SVG and Canvas retained all 32 instances in each trial. WebGL2 with one context per instance retained 16. This bounds the tested design on those configurations. Shared contexts and other environments require separate evaluation.

The cloud comparison used an opaque cube motif with a fixed view. Its recorded 160×160 and 320×180 samples show that projection and ordered drawing can express the intended visible faces without hardware depth testing. At 24×24 the face-interior sample is too small for a general quality judgment. Arbitrary geometry, moving cameras and complex occlusion remain unqualified. The experiments measure feasibility. Developer preference, reduced-motion usability and adoption remain **NOT VERIFIED**.

For product validation, integrate one motif into a real button and a larger panel or dialog alongside a CSS/SVG or static baseline. Observe how much host code is needed, whether the design remains recognizable and whether interruption, simultaneous instances and reduced motion preserve application behavior. Include a short wait that ends before a full cycle. These are comparisons to perform, not release budgets.

## Deferred Decisions

ADR-0003/0004 would specify numerical, time and interpolation semantics. ADR-0005 would define host and renderer boundaries, scheduling, container management, cleanup and multi-instance qualification. Renderer choice, Web distribution, exact API, detailed lifecycle, accessibility mechanics and performance budgets remain open. No native product is scheduled here.

## Reconsideration Conditions

Reduce to presets if demonstrated use needs little beyond motif selection and styling. Prefer a smaller Web toolkit if equivalent CSS/SVG examples achieve the same visual and integration outcomes at lower cost. Revisit the motif or motion scope if actual-size or reduced-motion trials undermine recognition or usability. Consider broader composition only when multiple concrete loading cases need it. Exploratory OSS work can continue without commercial adoption evidence.

## References

- [Repository snapshot and product description](https://github.com/YT-TechDev/loadometry/tree/6f451c1ee857c17e548cdc93bb946bbb9af9688f) · [MIT license](https://github.com/YT-TechDev/loadometry/blob/6f451c1ee857c17e548cdc93bb946bbb9af9688f/LICENSE)
- Human Owner's Phase 2A execution contract, §§2, 4 and 7. Phase 0 *Independent Pre-Architecture Review*, §§4, 11 and 15.
- Phase 1 *Comparative Prototype & Empirical Qualification*, §§6, 9–10 and 15. PoC archive, evidence/host.json and evidence/visual-oracle.json. Physical device JSON, host and lifecycle collections. Input identities appear in the Phase 2A report.
- [ADR-0002 — Platform-Independent Rust Core](ADR-0002-platform-independent-rust-core.md)
