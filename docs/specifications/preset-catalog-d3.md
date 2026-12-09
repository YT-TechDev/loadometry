# Private D3 preset geometry

D3 adopts four additional private presets on the [D2 motion contract](motion-d2.md). The [bounded visual study](../../research/experiments/preset-catalog-d3/README.md) informed their default appearance. Block and Orbit retain their own geometry, numerical and renderer contracts.

## Geometry and traversal

Use right-handed logical units with +Y up. Unless a count or seed is specified as an integer, fields are finite binary64 numbers. The intervals below are inclusive. Let `p` be the folded and eased object traversal in `[0,1]`, and `τ = 2π`. All four object paths close exactly at the represented endpoints by evaluating `p=1` as `p=0`. Repeat and ping-pong, all D2 direction and timing controls, and all three easings are admitted.

| Preset | Geometry and defaults | Stable half-extent |
| --- | --- | --- |
| Helix | `count` 12 integer `[2,32]`, `turns` 2 `[1,4]`, `radius` 1 `[0.25,3]`, `height` 2 `[0.25,4]` | `1.17 B`, where `B = hypot(radius, height/2)` |
| Crystal | `size` 1 `[0.25,2]`, `pulse` 0.15 `[0,0.5]` | `1.29 (size+0.25) (1+pulse)` |
| Wave | `count` 9 integer `[2,32]`, `amplitude` 0.5 `[0,2]`, `wavelength` 4 `[2,16]` | `hypot(0.2(count−1), amplitude) + 0.165 + 0.16 m`, where `m = amplitude/(0.5+amplitude)` |
| Particle | `count` 32 integer `[1,64]`, `radius` 1.5 `[0.25,3]`, `seed` 0 integer `[0,4294967295]` | `1.11 radius + 0.2` |

- **Helix** puts `count` beads at `u=i/(count−1)` and `a=τ(turns*u+p)+π/4`, including both endpoints. Centers are `(radius cos a, height(u−1/2), radius sin a)`. The diameter follows an axial ripple with mark radius `B (0.132 + 0.038 cos(τ(u−p)))`. The beads stay on their axial levels while turning around Y, with no repositioning at the open ends. Both endpoint heights differ because `height>0`, including when their azimuths coincide. The opaque rose palette steps lighter in four groups from bottom to top, using `floor(4i/count)`.
- **Crystal** has six belt vertices `(0.77 cos(τj/6), −0.12, 0.77 sin(τj/6))`, `j=0…5`. The upper and lower apices are `(0,1.29,0)` and `(0,−1.02,0)`. For each belt edge `j,k=(j+1) mod 6`, outward face order is `(upper,k,j)` and `(lower,j,k)`, with identities `2j` and `2j+1`. The outward unnormalized normal is `(b−a)×(c−a)`. Uniform positive scale `size (1+pulse sin(τp))` preserves the convex topology. Active object orientation is `Ry(τp) Rx(0.21 radians)`. Even with pulse zero the tilted axis precesses with the Y rotation. The original origin is strictly inside the solid. Scale and rotation enclose the solid in the stated ball because the upper apex has the largest vertex norm and the ball is convex. The six blue tones follow face identity modulo six.
- **Wave** centers use `(0.4(i−(count−1)/2), amplitude sin a, 0.42 amplitude cos a)`, where `a=τ(i/wavelength−p)+π/4`. Wavelength is in element intervals of 0.4 logical units. The two transverse components trace an ellipse, so the world transverse distance never exceeds amplitude. The view-facing oval has radius `0.146` horizontally and `0.165 + 0.08 m (1+sin a)` vertically. The progression travels toward positive X; increasing phase by `1/wavelength` advances one interval. The four amber tones follow bead index modulo four. Phase zero spans an undulating composition at the default amplitude. At zero amplitude the centers and marks are phase-independent, yielding a straight row whose camera can still move.
- **Particle** retains identity `i=0…count−1`. Five seeded samples address lanes `j=0…4`. Set `x = seed + (5i+j+1) * 0x9e3779b9` in wrapping unsigned 32-bit arithmetic. Apply `x = (x xor (x >>> 16)) * 0x85ebca6b`, then `x = (x xor (x >>> 13)) * 0xc2b2ae35`, then `x xor (x >>> 16)`. Normalize the unsigned result by `2^32` to get `d_j` in `[0,1)`. Let `y=2d_0−1`, `h=sqrt(1−y²)`, `a=τd_1+0.54 sin(τp+τd_3)` and `f=(0.46 + 0.54 cbrt(d_2))(0.84 + 0.16 cos(τp−τd_2+π/3))`. The center is `radius*f*(h cos a,y,h sin a)`. Its mark radius is `radius*(0.048+0.062d_4)` and four chartreuse tones follow index modulo four. Breathing and azimuth drift are direct evaluations at any represented phase. Stable lanes preserve shared identities across count changes. Repeated input to the same evaluator reproduces the same owned logical frame exactly. Across implementations discrete hash draws are exact; compare coordinate and radius results by identity at absolute tolerance `2^-44` logical units. Depth and near-edge face decisions use the represented values.

## Projection, visibility and replacement

The four presets admit all nine D2 centered orthographic camera paths with independent track samples. Fixed uses the configured base orientation, including the D2 fixed default at yaw 20°, pitch 25°, roll 0°. Swing and partial custom orbit keep the D2 loop restrictions. Fit uses the square centered on the origin with the stable half-extent above and the D2 `0.90` inset and camera zoom. Rotation preserves each ball, projection can only decrease vector norm, and adding the largest ellipse radius bounds its screen footprint in both axes. Crystal and Particle add a positive logical fit margin, so increasing `size` or `radius` increases the motif’s relative scale. Browser rasterization governs edge samples.

Helix, Wave and Particle use opaque view-space marks, painted in ascending represented view-center Z with index as the tie-breaker. Projection overlap and partial or complete occlusion of a mark are intentional. No solid geometry or per-ray intersection is assigned to a mark. This visibility contract admits every geometry combination in the table, including crowded views and high counts. The screen ovals stay vertically aligned as the camera rolls. Crystal uses opaque convex triangles and culls any face whose projected winding has nonpositive signed area in the Y-up view. Positive area is equivalent to a front-facing outward normal. In a convex solid, a ray reaching a front-facing face interior reaches that boundary face first. Visible face interiors have disjoint projections, so identity order suffices. Shared edges, represented near-edge winding and antialiasing can affect rasterized boundary pixels.

Reduced and unknown motion show traversal zero of both object and camera, with no recurring wake. A camera path with a nonzero starting offset retains that offset, as in Swing. Helix and Particle show their initial bounded bead distributions, Crystal its unpulsed faceted cut and Wave its default displaced row. Count changes for Helix, Wave or Particle replace their count-specific activation and transfer raw tracks under the D2 rules. Other geometry edits retain the activation and existing timing anchors. Preset switches start both tracks at the new configured phases. The Web Host owns slot fit, SVG publication, scheduling, cleanup and R3 trust. Rust owns the geometry, projection and discrete visibility decisions.

## Capability matrix

Every preset uses D2 global playback and supports forward and reverse direction, local object duration, rate, phase and all three easings. All nine spatial camera paths retain the D2 loop restrictions. The palettes are fixed and opaque.

| Preset | Object loops | Independent camera | SVG presentation | Same-preset structural edit |
| --- | --- | --- | --- | --- |
| Block | Ping-pong, repeat when gap is zero | Implicit analytic view | Mint cubes with inherited contact and painter rules | None |
| Orbit | Repeat, ping-pong | All nine paths | Violet discs for disjoint equal spheres | Count |
| Helix | Repeat, ping-pong | All nine paths | Rose beads with depth-center order | Count |
| Crystal | Repeat, ping-pong | All nine paths | Blue facets with outward face culling | None |
| Wave | Repeat, ping-pong | All nine paths | Amber ovals with depth-center order | Count |
| Particle | Repeat, ping-pong | All nine paths | Chartreuse grains with depth-center order | Count |

Explicit camera settings on Block, explicit material overrides and repeat on nonclosing camera paths report `unsupported-config`. Orbit continues to reject invalid sphere separations.
