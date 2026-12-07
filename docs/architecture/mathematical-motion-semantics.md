# Loadometry mathematical motion semantics

Status: Accepted

YT-TechDev accepted this design for v0.1.0. [R2-qualified source](evidence/README.md#accepted-design-digests) SHA-256 `efa7fa6dc422287d899d5833ddbcebf7f32117b467f30baa69a6dd259be7539b`.

Specification identity: LM-MATH-0.1-proposal.2 · v0.1.0

## 1. Scope and status

This contract describes the separation and reassembly of eight axis-aligned cubes, plus the numerical primitives needed to evaluate it. Requirement IDs below identify observable semantics for future conformance. Names and records used in examples are mathematical notation. Adoption belongs to the Human Owner.

## 2. Terminology and symbols

| Symbol | Meaning |
| --- | --- |
| t, D | Elapsed integer ticks from the supplied playback origin, and ticks per directional traversal |
| r, q, p | Remainder within a leg, progress from that leg’s start, and folded position on the outward path |
| u | Eased interpolation parameter |
| h, g | Cube half-edge and maximum additional displacement along each signed axis |
| ρ, ρmax | Common binary64 center magnitude and its configured maximum |
| σ | A component’s identity, a triple of signs, each −1 or +1 |
| C, v, x | Component center in motif space, a point in the unit reference cube, and the corresponding point in motif space |

A pose is a set of eight oriented-by-convention cubes. Application progress measures real work, and the loading lifecycle determines whether the visual is wanted. Neither value enters the equations.

## 3. Coordinate and geometry conventions

**M-SPACE.** Use a right-handed Cartesian basis with +X right, +Y up and +Z toward an observer looking along −Z with +Y up. This describes axis orientation only. The origin is the symmetry center of the assembled motif and stays fixed. Coordinates and lengths are dimensionless logical units. The reference cube is centered at its own origin with coordinates in [−1,1]³. Angles, pixels, viewport, DPR, camera and device coordinates are absent from the contract.

## 4. Supported numerical domains

**M-DOM.** All ranges are closed. Geometric scalar interpolation endpoints and each position endpoint component lie in [−8,8]. Unit parameters lie in [0,1]. h lies in [2⁻¹⁰,1], g in [0,4]. The point operation admits v in [−1,1]³, center C in [−5,5]³. Triples have exactly three finite numeric components. Inputs are numbers of the stated kind, without string or Boolean coercion. NaNs and either infinity fail even if the corresponding argument would vanish at an endpoint. Negative zero is numerically zero. Zero gap is a valid static motif. Zero or undersized half-edge is invalid. The span allows an outer face at 6 units and room for signed position interpolation. These are proposal limits chosen for one normalized motif.

## 5. Precision and conversion semantics

**M-NUM.** External real scalars denote binary64 values. A decimal corpus token denotes its nearest binary64 value, ties to even. Time and sign identities are exact integers. The reference equations operate on the exact real values of these inputs. Finite subnormals are valid within domain. Gradual rounding to zero is permitted for a result below representable precision subject to §13. Preserve supplied endpoint values, including subnormal endpoints, up to zero canonicalization. Every observable numeric zero is +0. A non-finite intermediate cannot be masked by a clamp or published as a successful value. A numerical implementation may use a stable equivalent expression and different internal precision if every observable result meets this contract.

The host translates clock units before evaluation. Narrowing the pose for an upload, projection or display belongs after validation. Any loss or inability to display a distinction at that boundary belongs to presentation. A narrowed pose is never fed back as a rest pose or used as a Core conformance oracle.

## 6. Spatial transformations

**M-POINT.** Required composition is local positive uniform scale about the reference cube center, followed by translation into motif coordinates. For each axis, x = C + h·v. Inputs are C, h and v from §4, output is x in [−6,6]³. At v=0 the center is fixed exactly. At h=1 and C=0 the operation is identity exactly. No transform chain is implied. A translation can be represented by h=1, and a scale about the local center by C=0. h is constant during a traversal.

**M-POSE.** The real reference center magnitude is ρideal=h+g·E(p). Each successful candidate MUST contain exactly the eight distinct valid sign identities σ with the exact input half-edge h for every cube. Use a single finite binary64 magnitude ρ for all centers. Every coordinate must equal its axis sign times ρ exactly. Require h≤ρ≤ρmax, where ρmax=RN(h+g) and RN denotes round-to-nearest, ties-to-even binary64 of the exact sum. Compare the represented values exactly. A correctly rounded binary64 addition of h and g produces ρmax. It can lie on either side of the exact sum.

For p=0 or g=0 require ρ=h exactly. For p=1 require ρ=ρmax exactly. Both conditions agree when g=0. At other phases compare the center with the real reference under M-CMP as well as enforcing the hard bounds. Monotonicity of RN implies h≤RN(ρideal)≤ρmax, so every valid configuration admits a result meeting the exact requirements and the coordinate budget. An implementation may compute one magnitude using a stable equivalent form and enforce the interval on a finite intermediate, provided the final candidate passes M-CMP. A positive ideal displacement may produce ρ=h, including when ρmax=h. Positivity of the ideal displacement does not by itself require a representable gap.

The logical solid for identity σ is the exact closed box ∏ᵢ[Cσ,ᵢ−h,Cσ,ᵢ+h], using the real values denoted by the returned binary64 data. Each box lies in its signed closed octant. Any pair differs on an axis where its interiors are disjoint. The face-to-face gap on each differing axis is exactly 2(ρ−h) in this logical model. Contact is exactly ρ=h and the union is then [−2h,2h]³. Exact common magnitude and sign correspondence give axial and central symmetry. All centers have magnitude ≤5 and the outer logical extent is bounded by h+ρmax≤6. M-POINT approximates point queries under its own contract. Its rounded coordinates and subsequent presentation coordinates do not define the logical solid. Identities are independent of enumeration, colors and draw order.

## 7. Time and duration semantics

**M-TIME.** One tick is one microsecond. Supply t as an integer in [0,2⁵³−1] and D as an integer in [1,2³²−1]. An integer-valued numeric input qualifies regardless of storage type. Zero marks the chosen start of the visual traversal. Negative elapsed values, fractional ticks or invalid durations fail. These bounds permit exact transport as a Web Number and exact calculation of 2D. Acquisition, origin selection and conversion from a host clock are external. Separate calls may repeat, skip or decrease t, including seeking to zero.

## 8. Playback mappings

**M-PLAY.** The required timed mode is ping-pong. Form the *exact integer* remainder s = t mod (2D). If s < D, direction is outward, r=s and the folded numerator is r. Otherwise direction is return, r=s−D and the folded numerator is D−r. Report q=r/D and p=folded numerator/D. The integer decision precedes division. In particular, a floating quotient t/D rounded before parity extraction is insufficient. q is traversal-local, starts at 0 on every new leg and p identifies a point along the outward path. At t=k·2D the result is (outward,0,0). At t=k·2D+D it is (return,0,1). Ordered triples are (direction,q,p). At D=1 only boundary samples exist. No completion or cancellation event follows from any time.

| t (ticks), D=4 | Direction | q | p |
| ---: | --- | ---: | ---: |
| 0 | outward | 0 | 0 |
| 3 | outward | 3/4 | 3/4 |
| 4 | return | 0 | 1 |
| 5 | return | 1/4 | 3/4 |
| 7 | return | 3/4 | 1/4 |
| 8 | outward | 0 | 0 |
| 9 | outward | 1/4 | 1/4 |

**M-PHASE.** Direct evaluation at a supplied p in [0,1] is required for static poses and seekable evaluation. It begins at §9, returns no inferred direction or time and has no association with application progress. Once and wraparound loop are possible extensions without v0.1.0 semantics.

## 9. Easing functions

**M-EASE.** Accept Linear and EaseInOutSine. Linear(p)=p, exactly. EaseInOutSine(p)=(1−cos(πp))/2=sin²(πp/2), with angles in radians inside this formula only. Return 0 and 1 exactly at the corresponding endpoints and 1/2 exactly at the sine midpoint. Both real functions are continuous, strictly increasing on [0,1], map onto [0,1], and satisfy E(1−p)=1−E(p). Rounded results may tie. Out-of-domain inputs fail. Evaluate E(p) after folding the leg, so equal folded positions describe the same geometry on both traversals.

For the continuous-time extension used to discuss smoothness, p has one-sided slopes ±1/D per microsecond. Linear gives a velocity jump on reversal if g>0. Sine has derivative (π/2)sin(πp) with zero endpoint slopes, hence the one-sided velocities of all translated points meet at zero. Actual observations are discrete samples. No renderer cadence or measured frame-to-frame velocity is prescribed.

## 10. Interpolation functions

**M-LERP.** Scalar L(a,b,u)=(1−u)a+ub for a,b in [−8,8], u in [0,1]. The output lies in the closed hull of the two endpoints. At u=0 return a exactly, at u=1 return b exactly, and for a=b return that value exactly at every u (zero rules apply). Vector and position interpolation apply this operation independently on three coordinates using the same u. Reject an entire operation for any invalid component. Extrapolation and automatic input clamping are excluded.

The weighted formula avoids forming a large difference in a wider domain, while a+(b−a)u avoids a second weighted product. At u=1 the latter can lose a tiny b when a dominates. Both can suffer cancellation near a sign crossing. In this bounded domain |b−a|≤16. Short-circuit endpoints *after* validation, enforce the hull, and use §13 for interior values. Exact scale interpolation and rotation interpolation have no separate operation in this profile.

## 11. Evaluation ordering

**M-EVAL.** Validate every supplied semantic input, including the selected easing. For timed evaluation perform M-PLAY, then apply M-EASE to p and M-POSE to the rest geometry. Direct phase starts with the supplied p. The real displacement g·E(p) is L(0,g,E(p)). M-POINT gives approximate locations when required. Validate the entire candidate against M-POSE and the other exact requirements before applying the numerical comparison and exposing success. The same inputs are independent of earlier calls, number of frames, host cadence, resources and application state. A cache may change execution cost only. No prior pose is required. An inactive host can omit evaluation entirely.

## 12. Invalid-input and invalid-result semantics

**M-FAIL.** An invalid external argument yields invalid-input and no successful output, including for a multi-component pose. For valid inputs, an exact mathematical result outside the finite output representation would yield unrepresentable-result. The specified domains bound every result, so this category has no reachable external example in this profile. Underflow rounded within the comparison rules does not trigger it. A non-finite candidate, impossible direction, wrong identity set, out-of-range candidate or breach of any hard predicate (including M-POSE) from valid inputs is an internal-invariant failure. Never substitute a previous pose, partial output, fabricated zero or a renderer-side fallback as a successful evaluation. These are semantic categories only. Storage rollback, diagnostic encoding and use of a previous successful pose are separate host/binding questions.

## 13. Numerical conformance rules

**M-CMP.** Compare in logical space before presentation. Check success/failure, category, structure, identities, direction, time ticks, signed-zero normalization, domains and hull exactly, independently of numerical distance. Compare exact identities in §§5–10 by numeric equality and the +0 rule. For other components compare finite candidate x to the nearest-even binary64 oracle y for the real formula:

| Quantity | Allowed absolute error |
| --- | --- |
| q, p, eased u (dimensionless) | 8·2⁻⁵² |
| Interpolated scalar/position, transformed point or center (logical units) | 64·2⁻⁵² + 8·2⁻⁵²·max(abs(x),abs(y)) |

The unit interval needs only an absolute allowance. The geometric floor allows bounded cancellation near zero and propagation of easing error through a displacement of at most four. The relative term scales with a coordinate near the outer faces. Both budgets are proposal acceptance envelopes for these domains, not measured worst-case platform errors. For composite operations compare to the end-to-end oracle as well. Budgets are not added per stage. Real monotonicity describes the reference function and rounded samples may tie. The common magnitude, sign correspondence, extent, symmetry, disjoint interiors and exact contact classification under M-POSE are hard predicates on the returned pose. Compare its centers to the end-to-end oracle only after those predicates and the endpoint identities hold. Sign identities remain discrete even when two surfaces touch. No tolerances apply to invalid inputs or convert an out-of-range value into a valid one. No general guarantee of cross-platform bit identity, libm accuracy, or pixel-equivalent projection follows.

## 14. Representative worked examples

With D=1,500,000, h=0.5 and g=0.75, t=750,000 and 2,250,000 have opposite directions but the same p=0.5. Sine gives u=0.5 and d=0.375. The (+,−,+) cube center is (0.875,−0.875,0.875). Its (+1,+1,−1) reference corner is (1.375,−0.375,0.375). At the turn its center is (1.25,−1.25,1.25). Disposing the loader at either instant has no mathematical effect on a request.

At t=2⁵³−1, D=3, the exact remainder modulo 6 is 1, so the direction is outward and q=p=1/3. At D=1 the same t gives the start of a return. Each result is obtained directly from the supplied time. Invalidating h at an exact endpoint still invalidates the full pose.

## 15. Deferred mathematical capabilities

Arbitrary pivots, matrices, non-uniform or animated scale, rotation conventions, transform hierarchies, animation graphs, unrestricted coordinate magnitudes, one-sided sine variants, overshoot, springs, custom curves and blending need separate use cases. The eight sign triples describe geometric identity only. Tessellation, projected coordinates, camera, buffer order, memory layout, timing API, scheduling and Wasm delivery are outside this specification.

### Corpus notation

The historical paired JSON documents the schema, operations and comparison profiles of LM-MATH-0.1-proposal.1. The 103 vectors and their verifier remain fixture-reproduction evidence. Qualify proposal.2 with a candidate harness that enforces the exact structural and endpoint checks and subsequent numerical comparisons. The Phase 2D-R1 supplementary calculations exercise selected changes and add no public interfaces.
