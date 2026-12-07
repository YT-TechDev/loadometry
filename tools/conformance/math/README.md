# Loadometry mathematical conformance candidate

Phase 3A implements the author-verified candidate for G5b against [LM-MATH-0.1-proposal.2](../../../docs/architecture/mathematical-motion-semantics.md). The test adapter and reference use Python 3.10+ and the standard library on POSIX. The adapter protocol is language neutral. Phase 3A-Q owns independent qualification. [Phase 3A evidence](../../../docs/architecture/evidence/phase-3a/report.md)

From the repository root:

```sh
python3 -B tools/conformance/math/corpus.py
python3 -B tools/conformance/math/run.py selfcheck
python3 -B tools/conformance/math/run.py candidate -- python3 -B tools/conformance/math/reference_candidate.py
```

Replace the executable and arguments after `--` to run another local candidate. The command is an argument vector and runs directly as the local user. Use a trusted executable. The runner sends the forward corpus, the same cases in reverse with distinct request IDs, and a standalone `play(13,7)` request shared with the sample schedules. It checks each evaluation against its input-derived reference before comparing repeated observations. The self-check compares rerun bytes of the supplied reference candidate on the same runtime. [Phase 3A-R1 evidence](../../../docs/architecture/evidence/phase-3a-r1/report.md) · [Original coverage and rejection stages](../../../docs/architecture/evidence/phase-3a/coverage.md)

## Protocol `loadometry-math/1`

The candidate reads one UTF-8 JSON document from standard input until EOF and writes one UTF-8 JSON document to standard output, then exits with status 0. Whitespace and member order are immaterial. Array order carries meaning except for pose cube enumeration. The process evaluates requests in array order using the supplied arguments. Each request receives exactly one response in that order with the same ID. An ID matches `[A-Za-z0-9][A-Za-z0-9._-]{0,95}` and is unique within a batch. Envelope and record field sets are exact.

A request:

```json
{"protocol":"loadometry-math/1","specification":"LM-MATH-0.1-proposal.2","requests":[{"id":"turn","op":"play","args":{"t":4,"D":4}}]}
```

Its response:

```json
{"protocol":"loadometry-math/1","specification":"LM-MATH-0.1-proposal.2","responses":[{"id":"turn","status":"success","value":{"direction":"return","q":0,"p":1}}]}
```

A mathematical failure record has exactly `id`, `status: "failure"` and `category`. The three categories are `invalid-input`, `internal-invariant` and `unrepresentable-result`. The last category is reserved for an exact finite-representation overflow. The accepted external domains make it unreachable in this profile.

| Operation | Exact argument keys | Success value |
| --- | --- | --- |
| `ease` | `p, curve` | A unit value |
| `lerp` | `a, b, u` | A scalar |
| `vlerp` | `a, b, u` | An XYZ triple |
| `point` | `h, C, v` | An XYZ triple after local scale and translation |
| `play` | `t, D` | An object with `direction` (`outward` or `return`), `q`, `p` |
| `phasePose` | `p, h, g, curve` | An array of eight cubes |
| `timedPose` | `t, D, h, g, curve` | An array of eight cubes |
| `samples` | `ticks, D` | An ordered array of play records, one per tick, for the test-only sequence |
| `faultPose` | `p, h, g, curve, injectedPose` | The admitted injected pose for the test-only exact success guard |

`curve` is `Linear` or `EaseInOutSine`. Each cube is `{"sign":"+-+","halfEdge":0.5,"center":[0.875,-0.875,0.875]}` in the logical, right-handed XYZ basis. The three characters encode exact ±1 identities as signs along +X right, +Y up and +Z toward the reference observer. All lengths and geometric values are dimensionless logical units.

`samples` groups regular play evaluations and validates the complete tick list. `faultPose` validates the ordinary phase arguments first, then supplies `injectedPose` directly to the exact pose guard. A corrupt injection yields `internal-invariant`. An admitted injection preserves its represented cube values. This test mechanism exercises admission independently of the ability to calculate the ideal radius. The normal phase and timed operations additionally undergo end-to-end distance checks.

### Numeric representation and errors

- JSON number tokens are decimal. For real scalars the decoder rounds to nearest-even binary64. It retains the sign of zero in `-0`, `-0.0` and equivalent tokens. Every successful numeric zero must be positive.
- A zero coefficient denotes signed zero for every exponent within the token limit. For extreme nonzero exponents, the decoder retains a bounded nonzero decimal on the same side of the binary64 and tick range limits. Tiny nonzero reals can round to signed zero while those same decimal values remain invalid as exact ticks.
- For `t`, `D` and `ticks`, the decimal number must denote an exact integer in the required range. Integral decimal or exponent forms qualify. A fractional token just above an integer remains fractional at the wire boundary.
- The only special encoding is a singleton object such as `{"$binary64":"NaN"}`, with `NaN`, `+Infinity` and `-Infinity` as tag values. Tags allow controlled semantic failures. A decimal real that overflows to infinity also fails the finite domain. A Boolean, null, string or wrong-shaped value in a declared argument fails semantic validation.
- Malformed JSON, bare non-JSON number constants, duplicate keys at any depth, invalid UTF-8, unpaired surrogates, a malformed reserved tag, unknown operations and wrong envelope fields fail framing. A well-framed success whose payload violates its mathematical structure is rejected at the hard-predicate stage. A failure envelope with a successful payload is a framing failure.
- A batch contains 1–1024 records. A sample list contains 1–128 ticks. A larger list exceeds the protocol limit, and an empty list fails input validation. The JSON nesting limit is 24, and number tokens are limited to 2048 characters. Request and stdout have a 4 MiB limit each, stderr has a 64 KiB limit, and each invocation has a 10-second deadline. Stdout contains the response document, while diagnostics may use stderr.
- Launch, exit, deadline and stream-size failures are transport errors. Transport and framing errors return runner exit code 2. The runner returns 1 for discrepant results, unresolved oracle rounds or a repeatability failure. Repeatability failures use the `history/unit` or `history/coordinate` diagnostic and identify the observations that exceed the budget. A verified run returns 0.

## Repeatability

The runner groups successful observations by operation and the validated inputs. Real arguments use their represented binary64 values and times use exact integers. Each state in `samples` belongs to the same playback group as `play` at that tick and duration. Both pose operations group repeated requests by their own inputs. Each response already satisfies the exact direction, output identities, endpoints and positive-zero checks for its group. The fault-injection guard establishes exact agreement with the supplied pose for every successful `faultPose`.

For each approximate component, compare the smallest and largest observed binary64 values using one M-CMP budget. For unit values, the extrema maximize absolute distance. For coordinates, the pairwise excess over the budget is `y − x − A − B·max(abs(x),abs(y))` for `x ≤ y`. Moving either endpoint outward by `d` increases the distance by `d` and can increase the budget by at most `B·d`. Since `B = 8·2^-52 < 1`, the extrema maximize the excess. This checks the pairwise condition in a linear scan of the observations. For poses, the X coordinate identified by `+++` represents the common magnitude. Every other coordinate has that same magnitude with the fixed sign for its identity, so the distance and budget agree on every corresponding coordinate regardless of cube enumeration.

## Oracle and exact predicates

`oracle.py` validates and represents admitted reals as their exact binary64 fractions. It reduces ticks with integer remainder modulo `2D` and keeps the folded quotient rational through real easing and displacement. The oracle forms weighted interpolation and scale-then-translate in rational arithmetic. `reference_candidate.py` independently uses leg parity from integer division, binary64 difference-form interpolation, binary64 cosine easing and a separately implemented injection guard. The candidate shares the wire codec with the harness. Its isolated run has access to the candidate and codec files. [Recorded execution](../../../docs/architecture/evidence/phase-3a/verification.log)

### Binary64 rounding

For rational `x`, choose the dyadic quantum `2^max(floor(log2(abs(x)))−52, −1074)`. The oracle obtains the exponent from integer bit lengths and an exact comparison. Integer division yields the significand and remainder. Halfway remainders choose the even significand. Scaling the selected integer by its dyadic quantum reconstructs the result exactly, including at binade boundaries and in the subnormal range. Zero is canonicalized. For a directed upper bound, advance the nearest value by one binary64 step exactly when its represented value is below the rational. The predecessor test certifies that the directed result is the least upper representation.

### Sine enclosure and composed poses

Machin's identity gives π as `16 atan(1/5) − 4 atan(1/239)`. The tangent of `4 atan(1/5)` is `120/119`. Subtracting `atan(1/239)` gives tangent 1 at an angle in `(0,π/2)`, so the difference is π/4. The alternating arctangent sums enclose each value between consecutive partial sums. The arithmetic keeps rational endpoints and rounds the π enclosure outward onto a grid with spacing `2^(−8n)`.

Reflect `p` about 1/2 when needed and let `x = π min(p,1−p)/2`. Then `0 ≤ x ≤ π/4`. The sine series terms decrease in magnitude on this interval. Consecutive partial sums enclose sine with first omitted term at most `x^(2n+1)/(2n+1)!` after `n` terms. Sine is nonnegative and increasing on this interval, so applying the lower and upper sums to the corresponding argument endpoints and squaring gives an easing enclosure. Reflection exchanges the lower and upper bounds about 1. At the starting level `n=12`, the π enclosure is at most two grid steps wide and the Taylor truncation per endpoint is at most `(4/5)^25/25!`. The exact interval remains valid at subnormal-scale phases because there is no intermediate floating-point subtraction or underflow.

For an eased pose, multiply the enclosure by the exact nonnegative gap and add the exact half-edge before rounding. A common nearest-even answer at both bounds certifies the reference on the entire interval. Increase `n` through 12, 24, 48 and 96. If those enclosures still straddle a rounding boundary, report `UnresolvedRounding` and withhold a candidate verdict. Endpoints and the midpoint are closed forms. Rational phases 1/3 and 2/3 also have exact easing values 1/4 and 3/4. These five anchors include all rational easing values at rational phases. For rational `p`, `2 cos(πp)` is an algebraic integer as a sum of two roots of unity. If rational, it is an integer in [−2,2]. Thus an exact binary64 midpoint in the composed real formula with nonzero rational gap can only occur at a recognized rational easing anchor. The adaptive bound remains finite even when a non-anchor is very close to a midpoint.

The verifier derives exactness from the validated inputs. It verifies actual output structure, domain, finiteness, positive zero, identities and exact endpoint rules before distances. The logical box uses the exact reals represented by `center ± h`. Common magnitude and exact signs give axial and central symmetry. At `rho ≥ h` each cube lies in its signed closed octant, and distinct identities differ on an axis where their interiors are disjoint. The exact gap on that axis is `2(rho−h)`, including zero for contact. The outward extent follows `h + RN(h+g)` and its directed upper representation. Rounded point or display coordinates play no role in admission.

The unit budget is exactly `8·2^-52`. The geometric budget is exactly `64·2^-52 + 8·2^-52·max(abs(x),abs(y))` using the two represented values. Each composite coordinate uses its single end-to-end budget. [Phase 3A-Q handover](../../../docs/architecture/evidence/phase-3a/handover.md)
