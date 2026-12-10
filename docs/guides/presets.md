# Preset guide

Loadometry v0.1.0 has six presets. Pick one with `preset`, then customize with plain JSON-compatible settings. Every example below is a valid configuration for the unpublished `loadometry` package; pass it as `config` to `createLoader()` or `configure()`, or to `normalizeConfig()` to validate it. Ranges and defaults are in the [API reference](../reference/public-api.md#configuration); the geometry contracts are [Block](../../research/architecture/host-rendering-semantics.md), [Orbit D1](../specifications/orbit-d1.md), [D2 motion](../specifications/motion-d2.md) and [D3 catalog](../specifications/preset-catalog-d3.md).

## The six presets

| Preset | Visual | Fixed palette | Default object loop | Camera |
| --- | --- | --- | --- | --- |
| `block` | Eight cubes assemble and separate | Mint | `pingPong` | None (fixed analytic view) |
| `orbit` | Equal spheres circling on a ring | Violet | `repeat` | Yes |
| `helix` | Beads along a rotating spiral | Rose | `repeat` | Yes |
| `crystal` | A pulsing, rotating faceted solid | Blue | `repeat` | Yes |
| `wave` | A row of beads with a traveling wave | Amber | `repeat` | Yes |
| `particle` | A seeded cloud of grains that breathes and drifts | Chartreuse | `repeat` | Yes |

Simplest use: `{ preset: "helix" }`. Every field you omit takes its default.

## Shared and preset-specific capabilities

**Shared by all six presets**

- `playback.speed` (0.1 – 5) and `playback.direction` (`forward` or `reverse`) scale and reverse everything at once.
- `object.durationMs`, `object.rate`, `object.phase`, `object.loop` and `object.easing` control the object's motion. One traversal takes `durationMs` (default 1500 ms) before `speed` and `rate` are applied.
- All three easings (`linear`, `easeInOutSine`, `easeInOutCubic`) and both loops (`repeat`, `pingPong`), subject to the restrictions below.
- `show()`, `hide()`, `pause()`, `resume()`, `reset()`, `configure()` and reduced-motion handling behave identically.
- The loader fits its container; you size the container with CSS.

**Spatial presets only (`orbit`, `helix`, `crystal`, `wave`, `particle`)**

- `camera.yawDeg`, `pitchDeg`, `rollDeg` and `zoom` set a centered orthographic view (defaults 20°, 25°, 0°, zoom 1).
- `camera.motion` adds an independent camera track with nine paths: `fixed`, `left`, `right`, `up`, `down`, `diagonalRight`, `diagonalLeft`, `swing` and `orbit`.

**Preset-specific**

| Preset | Geometry field | Default | Range |
| --- | --- | --- | --- |
| `block` | `halfEdge` | 0.5 | 1/1024 – 1 |
| | `gap` | 0.75 | 0 – 4 |
| `orbit` | `count` | 8 | integer 1 – 32 |
| | `radius` | 1.5 | 0.25 – 3 |
| | `size` | 0.25 | 0.05 – 0.5, subject to the spacing rules below |
| `helix` | `count` | 12 | integer 2 – 32 |
| | `turns` | 2 | 1 – 4 |
| | `radius` | 1 | 0.25 – 3 |
| | `height` | 2 | 0.25 – 4 |
| `crystal` | `size` | 1 | 0.25 – 2 |
| | `pulse` | 0.15 | 0 – 0.5 |
| `wave` | `count` | 9 | integer 2 – 32 |
| | `amplitude` | 0.5 | 0 – 2 |
| | `wavelength` | 4 | 2 – 16 (in element intervals) |
| `particle` | `count` | 32 | integer 1 – 64 |
| | `radius` | 1.5 | 0.25 – 3 |
| | `seed` | 0 | integer 0 – 4294967295 |

Orbit requires `size ≤ radius / 2` at every supported count. For `count ≥ 6`, it also requires `size < radius × lowerBound(sin(π / count))`. The cutoff uses a binary64 lower-bound table and rounds the product to nearest-even. Use `normalizeConfig` for the authoritative result near the boundary.

Fields of another preset are rejected with `invalid-config`. A `camera` on Block, any `material`, and `repeat` on a path that does not close (`swing`, a partial `orbit`) are rejected with `unsupported-config`. Block uses `repeat` only when `gap` is `0`.

**Color and material.** v0.1.0 has no color, opacity or lighting setting. Each preset has a fixed palette, and `material` is rejected. Do not invent such options.

## Examples

### Block

```json
{
  "preset": "block",
  "playback": { "speed": 0.8 },
  "object": { "halfEdge": 0.5, "gap": 1.2, "durationMs": 2400, "easing": "easeInOutCubic" }
}
```

Block ping-pongs between assembled and separated. `gap` is the separation of the cubes; `gap: 0` also allows `loop: "repeat"`. Block has a fixed view, so it takes no `camera`.

### Orbit: six larger spheres with a swinging camera

```json
{
  "preset": "orbit",
  "object": { "count": 6, "radius": 1.4, "size": 0.3, "durationMs": 1800 },
  "camera": { "pitchDeg": 30, "motion": { "type": "swing", "durationMs": 4000 } }
}
```

### Helix: tall spiral, camera circling the vertical axis

```json
{
  "preset": "helix",
  "object": { "count": 16, "turns": 3, "height": 2.5, "durationMs": 2000 },
  "camera": {
    "yawDeg": 0,
    "pitchDeg": 15,
    "motion": { "type": "orbit", "axis": [0, 1, 0], "durationMs": 8000 }
  }
}
```

A custom `orbit` motion needs an `axis`. Without `angleDeg` it turns a full 360° and repeats.

### Crystal: stronger pulse, slightly zoomed out, reversed

```json
{
  "preset": "crystal",
  "playback": { "direction": "reverse", "speed": 1.2 },
  "object": { "size": 1.2, "pulse": 0.25 },
  "camera": { "yawDeg": 35, "zoom": 0.8 }
}
```

### Wave: wider, livelier row with a diagonal camera drift

```json
{
  "preset": "wave",
  "object": { "count": 12, "amplitude": 0.8, "wavelength": 6, "rate": 1.5 },
  "camera": { "motion": { "type": "diagonalRight", "durationMs": 7000 } }
}
```

### Particle: reproducible cloud

```json
{
  "preset": "particle",
  "object": { "count": 48, "radius": 2, "seed": 7, "loop": "pingPong", "easing": "easeInOutSine" }
}
```

The same `seed` always produces the same cloud, so you can pick one you like and reuse it.

## Motion and playback

- **Speed and direction.** `playback.speed` multiplies every track. `direction: "reverse"` runs object and camera backwards. Both can change with `configure()` without a jump: the loader keeps each track's cycle position.
- **Independent tracks.** The object and the camera each have `durationMs`, `rate`, `phase`, `loop` and `easing`. Give them different durations (for example 1500 ms and 5000 ms) so the combined motion does not repeat visibly.
- **Staggering.** Set `object.phase` (0 ≤ phase < 1) to start at a different point of the cycle, for example to offset two loaders.
- **Pause, resume and reset.** `pause()` freezes both tracks, `resume()` continues, `reset()` returns both tracks to their configured initial phases while shown. `hide()` clears a pause.

```ts
loader.pause();
loader.configure({ preset: "orbit", playback: { speed: 2 } }); // replaces the whole configuration, keeps the cycle position
loader.resume();
```

## Camera

The camera is a centered orthographic view of a world that is always fitted to the container. `yawDeg`, `pitchDeg` and `rollDeg` set the base orientation; `zoom` can only shrink the fitted view (0.25 – 1). A camera track moves the view by rotating it about an axis:

| Path | Motion |
| --- | --- |
| `left`, `right` | Turn about the vertical axis (negative / positive Y) |
| `up`, `down` | Turn about the horizontal axis (positive / negative X) |
| `diagonalRight`, `diagonalLeft` | Turn about a diagonal axis |
| `swing` | Rock between −30° and +30° about Y; `pingPong` only |
| `orbit` | Turn about your own `axis`, by `angleDeg` (default 360); a partial angle is `pingPong` only |

Camera and object motion are evaluated independently, so you can keep the object steady with a `fixed` camera, or the reverse.

A partial orbit example:

```json
{
  "preset": "orbit",
  "camera": {
    "motion": { "type": "orbit", "axis": [1, 1, 0], "angleDeg": 90, "loop": "pingPong" }
  }
}
```

## Choosing a size

The loader scales to its container, so one configuration serves a button, a panel or a page region. The container needs an explicit size.

```css
.button-spinner { width: 1.25em; height: 1.25em; }   /* inline, in a button */
.panel-spinner  { width: 96px;   height: 96px;   }   /* a card or panel */
.page-spinner   { width: 160px;  height: 160px;  }   /* a full-region state */
```

Notes from the preset qualification: at about 24 px the marks of dense presets can crowd one another and Crystal's facets become hard to read, so prefer fewer marks (`count`) and larger `size` or `radius` at tiny sizes. Wave with `amplitude: 0` viewed along its axis can collapse its marks onto each other. Actual-size visual and accessibility qualification is deferred to Phase 6.

## Round-trip and sharing

Configurations are portable. Export with `JSON.stringify(loader.getConfig())` (normalized, explicit defaults) and import by passing the parsed JSON through `normalizeConfig()` before `createLoader()` or `configure()`. The same JSON works in any container size and any framework. The private [motion playground](../development.md#private-motion-playground) can export and import this format; a persistent public Playground is deferred to Phase 6.
