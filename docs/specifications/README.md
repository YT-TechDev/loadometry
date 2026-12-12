# Specifications

Read only the applicable contract. Original accepted specifications remain authoritative and byte-identical in the research archive.

- [LM-MATH-0.1-proposal.2](../../research/architecture/mathematical-motion-semantics.md): existing Block numerical and motion semantics.
- [LM-HOST-0.1-proposal.2](../../research/architecture/host-rendering-semantics.md): existing host and fixed-view renderer semantics.
- [Orbit D1](orbit-d1.md) covers the private spatial adapter in the Owner-approved D1 scope.
- [Motion composition D2](motion-d2.md) covers the private independent tracks, Orbit camera, configuration transitions and supported combinations.
- [Preset catalog D3](preset-catalog-d3.md) covers the four additional private geometry and rendering contracts and six-preset capabilities.
- Phase 4D-D4 adds no contract and amends none. Its renderer direction is the Accepted [ADR-0007](../decisions/ADR-0007-renderer-runtime-direction.md) (Option A).
- [Public API specification (Phase 5A)](public-api-5a.md) is **Adopted** with the Accepted [ADR-0008](../decisions/ADR-0008-public-api-integration-profile.md) and [ADR-0009](../decisions/ADR-0009-package-wasm-delivery.md): the public entry, types, errors and environment rules around the private runtime, including the P-8 admission and S-1 amendments. Iframe and back/forward cache support are adopted conditionally. Not frozen.
- [Host and renderer qualification plan](../../research/architecture/host-rendering-qualification-plan.md): accepted requirements and historical execution plan.
- [Adoption and development gates](../../research/architecture/adoption-and-development-gates.md): adopted sequencing and historical gates.

The original suffixes and historical status statements are retained. Use the [roadmap](../roadmap.md) for current progress. New contracts and approved amendments belong here. The [API and configuration foundation](../api.md) is Proposed and does not replace these specifications.

- [v0.2.0 contract and architecture](v020-design/README.md): Accepted design under ADR-0011, including camera commands, lifecycle, appearance, API/DX and qualification plan. Active implementation and published contracts remain subject to the approved implementation and qualification gates.
