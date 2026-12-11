# Product

Loadometry v0.1.0 is published. The product direction below includes proposals. The [release notes](release-notes-v0.1.0.md) describe the shipped scope, and concrete contract additions require Owner adoption.

## Purpose

Loadometry — Geometry in Motion — is a loading-focused, lightweight 3D motion library. Its distinguishing experience is not the number of animations but the ability to combine geometry, independent object and camera motion, timing and visual appearance through portable declarative configuration.

The library is Web-first, framework-independent and container-relative. Native Rust and other platform integrations are future opportunities, not v0.1.0 commitments.

## User experience

- Start with one preset and usable defaults. Advanced customization should be optional.
- Compose object and camera motion independently; change speed, direction, orientation, color and lighting without writing rendering code.
- Reuse a JSON-compatible motion configuration across buttons, panels and larger loading regions. Keep DOM references and runtime commands outside the serialized configuration.
- Keep the surrounding application responsive and in control of layout, focus, actual progress and completion.
- Respect reduced motion and provide a meaningful static representation. Decorative visuals do not replace application-owned accessible status.

## v0.1.0 preset catalog

| Preset | Visual intent |
| --- | --- |
| Block | Eight-piece assembly and separation |
| Orbit | Objects moving along spatial orbital paths |
| Helix | Progressive motion along a spiral |
| Crystal | Faceted geometry with rotation and pulsation |
| Wave | Traveling motion through ordered elements |
| Particle | Deterministic convergence, dispersal or orbital motion |

The published package includes all six presets, with independent object and camera tracks for the five spatial presets. The [Playground](playground.md) supports actual-size comparison, live editing and normalized JSON import/export using the pinned private Phase 5E artifact.

## Proposed customization

Global playback rate, direction and pause/resume; independent object and camera duration, phase and local rate; camera yaw, pitch, roll, zoom and fit; fixed, horizontal, vertical, diagonal, swing and arbitrary-axis camera motion; easing; preset-specific shape controls; color, opacity and basic lighting where supported.

Use progressive disclosure: a simple preset-first API, then advanced options. The Playground should offer direct visual editing, reset controls, actual-size previews and configuration import/export. Gesture handling is a Playground concern unless a runtime need is established.

## Non-goals

No application request orchestration, invented progress percentages, general scene graph, arbitrary asset import, physics engine, user shaders, PBR, framework requirement or native application implementation for the initial release.

## Success criteria

A developer can integrate a default loader with minimal code, customize it with a serializable configuration, update and remove it safely, and obtain coherent motion in realistic container sizes. Visual quality, accessibility, integration simplicity and runtime efficiency are evaluated together; benchmark results alone do not determine product scope.

See [API proposal](api.md), [architecture](architecture.md) and [roadmap](roadmap.md).
