# Loadometry

**Geometry in Motion.**

Loadometry is a lightweight, framework-independent 3D loading and motion library under development. Its goal is to make expressive geometric motion easy to integrate and customize without a general-purpose 3D engine.

The next product direction is a small catalog of presets with declarative, JSON-compatible configuration for object motion, camera motion, playback and appearance. Application work and loading progress remain under application control.

## Status

The private Rust Core, TypeScript Web Host and fixed-view Block SVG path form the accepted baseline. The private D2 candidate demonstrates live Block and Orbit settings and independent Orbit object and camera motion. The expanded catalog, public API, renderer selection and distribution remain proposals. [D2 motion playground](docs/development.md#private-d2-motion-playground)

## Documentation

| Document | Purpose |
| --- | --- |
| [Product](docs/product.md) | Product direction, experience and proposed v0.1.0 scope |
| [API](docs/api.md) | Proposed developer interface and JSON configuration |
| [Architecture](docs/architecture.md) | Current baseline and proposed expansion |
| [Roadmap](docs/roadmap.md) | Current priorities, decision gates and remaining work |
| [Development](docs/development.md) | Contributor workflow and validation commands |
| [AGENTS.md](AGENTS.md) | Shared agent instructions |

Use [decisions](docs/decisions/README.md) and [specifications](docs/specifications/README.md) for binding technical contracts. [Research](research/README.md) preserves the original architecture records, experiments and evidence separately from product documentation.

[MIT License](LICENSE)
