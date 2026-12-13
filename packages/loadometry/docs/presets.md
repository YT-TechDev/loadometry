# Presets

Supply a `preset` string and optional settings to `createLoader`, `configure` or `normalizeConfig`. See [validation and shared field bounds](./api-reference.md#configuration-validation). Each preset has a default palette and geometry family.

## Shared controls

All six accept `playback.speed` and `playback.direction` for global speed and direction, plus `object.durationMs`, `rate`, `phase`, `loop` and `easing` for the object track. Object traversal defaults to 1500 ms. Block defaults to `pingPong` and sine easing. The spatial presets default to `repeat` and linear easing. They also support a separate camera track. All six accept one opaque `appearance.baseColor` (see [validation](./api-reference.md#configuration-validation)). Material, opacity and lighting overrides are unavailable.

## Geometry

All fields below go under `object`. Bounds are inclusive except for the strict Orbit spacing rule. Lengths describe model geometry, and the visual fits the container's content box.

| Preset | Appearance | Fields (default → domain) |
| --- | --- | --- |
| `block` | Eight mint cubes assemble and separate | `halfEdge` 0.5 → 1/1024–1, `gap` 0.75 → 0–4 |
| `orbit` | Violet spheres on a ring | `count` 8 → integer 1–32, `radius` 1.5 → 0.25–3, `size` 0.25 → 0.05–0.5 |
| `helix` | Rose beads in a spiral | `count` 12 → integer 2–32, `turns` 2 → 1–4, `radius` 1 → 0.25–3, `height` 2 → 0.25–4 |
| `crystal` | Pulsing blue faceted solid | `size` 1 → 0.25–2, `pulse` 0.15 → 0–0.5 |
| `wave` | Amber row with a traveling wave | `count` 9 → integer 2–32, `amplitude` 0.5 → 0–2, `wavelength` 4 → 2–16 element intervals |
| `particle` | Chartreuse cloud of drifting grains | `count` 32 → integer 1–64, `radius` 1.5 → 0.25–3, `seed` 0 → integer 0–4,294,967,295 |

Block uses a fixed analytic view. It accepts `loop: "repeat"` only with `gap: 0`. Orbit requires `size ≤ radius / 2` at every supported count. For `count ≥ 6`, it also requires `size < radius × lowerBound(sin(π / count))`. The cutoff uses a binary64 lower-bound table and rounds the product to nearest-even. Use `normalizeConfig` for the authoritative result near the boundary. Fields from another preset are rejected.

## Camera

For Orbit, Helix, Crystal, Wave and Particle, `camera` controls a centered orthographic view. `yawDeg`, `pitchDeg` and `rollDeg` range from −360 to 360 and default to 20, 25 and 0 degrees. `zoom` ranges from 0.25 to 1 and defaults to 1. It scales the fitted view. All moving paths take the shared track fields, with a default duration of 5000 ms and linear easing.

| `camera.motion.type` | Behavior and restrictions |
| --- | --- |
| `fixed` | Default path. Base orientation only. No other motion fields |
| `left`, `right` | Turns about −Y or +Y. Default `repeat` |
| `up`, `down` | Turns about +X or −X. Default `repeat` |
| `diagonalRight`, `diagonalLeft` | Turns about a diagonal axis. Default `repeat` |
| `swing` | Rocks from −30° to +30° around Y. Requires `pingPong`, which is the default |
| `orbit` | Requires `axis`, three numbers in [−1, 1] with at least one nonzero component. `angleDeg` ranges from 0 to 360, default 360. Angles 0 and 360 default to `repeat`. Partial angles require `pingPong` and use it by default |

`axis` and `angleDeg` belong only to custom camera `orbit`. This path is independent of the chosen spatial preset. Local rates and durations let the two tracks run at different speeds. A phase offset lets identical loaders start at different points in their cycles.

## Examples

**Block** with a wider separation and a slower assembly.

```json
{ "preset": "block", "object": { "gap": 1.2, "durationMs": 2400 } }
```

**Orbit** with fewer, larger spheres and a swinging view.

```json
{
  "preset": "orbit",
  "object": { "count": 6, "radius": 1.4, "size": 0.3 },
  "camera": { "pitchDeg": 30, "motion": { "type": "swing", "durationMs": 4000 } }
}
```

**Helix** with a taller spiral and a camera making a partial turn around Y.

```json
{
  "preset": "helix",
  "object": { "count": 16, "turns": 3, "height": 2.5 },
  "camera": { "motion": { "type": "orbit", "axis": [0, 1, 0], "angleDeg": 90 } }
}
```

**Crystal** with a stronger pulse, reverse playback and a smaller view.

```json
{
  "preset": "crystal",
  "playback": { "direction": "reverse" },
  "object": { "pulse": 0.25 },
  "camera": { "zoom": 0.8 }
}
```

**Wave** with a longer row and diagonal camera motion.

```json
{
  "preset": "wave",
  "object": { "count": 12, "amplitude": 0.8, "wavelength": 6, "rate": 1.5 },
  "camera": { "motion": { "type": "diagonalRight", "durationMs": 7000 } }
}
```

**Particle** with a reproducible arrangement and eased motion.

```json
{
  "preset": "particle",
  "object": { "count": 48, "radius": 2, "seed": 7, "loop": "pingPong", "easing": "easeInOutSine" }
}
```

At about 24 CSS px, dense marks and Crystal facets can be hard to distinguish. Wave at zero amplitude can project its marks onto one another when viewed along its axis. Actual-size visual and accessibility qualification remains open.
