# ADR-0006 — Declarative configuration and runtime foundation

Status: Proposed. Owner approval required. Scope: Phase 4D-C2b / v0.1.0.

## Decision proposal

Use a versioned JSON-compatible configuration and a small typed runtime handle as the developer-facing contract. Keep the application slot, runtime state and capabilities outside JSON. See [API proposal](../api.md) for names, defaults, lifecycle and motion semantics. The JSON shape should not encode a renderer or Wasm ABI.

Use a Block-specific adapter for the accepted fixed-view path. Introduce an independent Orbit adapter to establish the smallest common frame and lifecycle boundary. Reuse Host ownership, freshness checks, timing and cleanup semantics; do not simply weaken its eight-cube validation or string-only staging contract to accept unrelated frames. A renderer receives a checked, owned frame and presentation context, privately prepares it, and commits only under the current generation/revision guard. It owns graphics resources, not animation time. No generic scene graph, engine dependency, or shared WebGL2 adoption is proposed.

## Integration and trust

D1 uses the existing private R3 document enrollment and a factory bound to that enrollment. No privileged operations, raw enrollment token or late capture are exposed to consumer config. The existing Block profile retains its trusted early parser-blocking bootstrap and revocation assumptions.

For public packaging, investigate a separate ordinary application profile in which the application and its same-realm dependencies are trusted; normal ESM import would not claim R3 resistance to pre-initialization substitutions. This is a proposal for an explicit support/trust distinction, not permission to remove current controls, reuse R3 evidence for a different profile, or publish a late-capture implementation. Require Owner adoption and relevant independent lifecycle/trust review before implementing that alternate profile. If not adopted, the release must use a documented supported early bootstrap integration. Keep backend selection and Wasm delivery private and undecided until the integration path is approved.

## Relationship to accepted decisions

| Existing authority | Disposition |
| --- | --- |
| ADR-0001 / H-01 | Retain loading-focused scope and caller authority. Expanded catalog and camera/material options need scoped product approval. |
| ADR-0002 | Retain portable Rust semantics and Web host boundary. Define only the private binding needed by the first spatial adapter. No public ABI. |
| ADR-0003 / M-NUM, M-POSE | Retain exact Block predicates and numerical budgets. New spatial geometry, rotation and phase arithmetic need their own bounded domains and comparison rules; never generalize Block's proof. |
| ADR-0004 / M-TIME, M-PLAY, M-EASE | Retain exact default Block path. Propose independent tracks, repeat, signed rates, initial phase and cubic as separately specified extensions. |
| ADR-0005 / H-02, H-05–08 | Retain fixed-view projection, stable fit, contact topology and guarded publication for Block. A spatial adapter needs a new checked frame/fit/occlusion contract before implementation. |
| H-09–17 / R3 | Retain first-commit origin, suspension, token ownership, reentrant freshness, withdrawal, cleanup and reduced motion. Specify explicit reanchor/reconfiguration transitions in a scoped amendment. H-17 public signature remains proposed. |

Original documents remain unchanged; this ADR does not supersede any clause by itself.

## Adoption and execution

Owner decides the configuration shape and lifecycle, D1 capability subset, and the proposed profile split. Adopt only the scoped amendments needed for the next slice before implementing conflicting behavior. D1 can preserve existing Block behavior and build a bounded Orbit adapter under the new approved contract; advanced controls follow in D2, remaining presets in D3. Keep the qualification backlog in [roadmap](../roadmap.md). Test invalid/unknown configs, snapshot isolation, exact legacy Block mapping, stale initialization and publication, synchronous withdrawal, repeated calls and reduced motion. Do not repeat unrelated benchmark campaigns. Production and release remain NOT QUALIFIED.
