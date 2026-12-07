# ADR-0003 — Numerical Precision and Mathematical Conventions

Status: Accepted

YT-TechDev accepted this design for v0.1.0. [R2-qualified source](evidence/README.md#accepted-design-digests) SHA-256 `4115b5b6806d3c3a38049605a721500834d80416363dce98a2244be1aec2b68a`.

Decision owner: YT-TechDev · Target milestone: v0.1.0

## Context

An eight-piece cube should keep the same shape in a button, panel or native host. The Phase 1 fixture emits already view-rotated XYZ vertices and places workload copies on a grid. Those choices let several renderers draw comparable pictures. They would also give a fixed view and benchmark layout authority over the Core if adopted wholesale. ADR-0001 and ADR-0002 authorize using a logical loading motif and platform-independent computation as working premises.

## Decision

Use a centered, right-handed model-local space measured in dimensionless units. The logical result identifies eight axis-aligned cubes by signed octant, center and a common positive half-edge. A renderer can recover any corner from this description. The normative equations and admissible ranges are in §§3–6 of [LM-MATH-0.1-proposal.2](mathematical-motion-semantics.md).

| Spatial capability | Disposition | v0.1.0 use |
| --- | --- | --- |
| Translation | Required | Each center moves along its signed diagonal. A scalar displacement is measured per axis. |
| Positive uniform scale and local center pivot | Required | A configurable half-edge sizes the reference cube, with scale fixed throughout a traversal. |
| Scale followed by translation | Required | Maps any reference corner to the appropriate face of the moving cube. Reversing the order would scale the gap and move the center. |
| Non-uniform scale and animated scale | Deferred | The motif preserves cube shape and size. |
| Rotation, arbitrary pivot and general transform composition | Deferred | The motif translates. View orientation is a presentation concern. |

Propose a binary64 real-valued contract at the computational boundary and exact integers for time and identity. The domains are deliberately small. Invalid input, an unrepresentable mathematical result and an implementation invariant failure have distinct meanings. A failure publishes no pose. The conformance rules use exact structural and endpoint checks, a normalized absolute phase error and a magnitude-aware spatial error. See §§12–13 of the specification. Require a common binary64 center magnitude with exact sign correspondence and h≤ρ≤RN(h+g) on every successful pose. At the assembled endpoint ρ=h, and at maximum separation ρ=RN(h+g). These bounds apply to represented centers before coordinate tolerances or renderer conversion.

## Rationale

Using an octant as identity allows a renderer to change enumeration and draw order independently. One half-edge fixes the local pivot, size and orientation of every component. A translation and a uniform scale suffice to express the vertices without transporting 192 scalar coordinates for every pose. This is a semantic reduction, with no prescribed encoding or transmission size.

Binary64 accommodates fractional inputs from JavaScript Number and direct Rust native or Wasm calculations. In the [−8,8] interpolation domain, the difference between endpoints is at most 16, and the result remains in their hull. A signed cancellation may have a large relative error around zero even when its absolute error is tiny. Comparison in logical units handles that case. Explicit endpoint branches preserve the small endpoint in L(8,2⁻¹⁰⁷⁴,1), where evaluating 8+(b−8) loses b. Direct pose evaluation avoids accumulating frame-wise translations. Rounding h+g to nearest-even gives a deterministic endpoint and permits the nearest-even ideal magnitude over the entire traversal. The renderer derives its envelope from h and that rounded maximum, allowing for vertex rounding. A small positive ideal displacement can round to contact, whose geometry is exactly the union of the eight touching cubes.

A binary32 value uses four bytes and binary64 uses eight. For example, 1+2⁻³⁰ is an admissible center distinguishable from 1 in binary64 but rounds to 1 in binary32. M-POSE can generate that center with h=1, g=2⁻³⁰ at full separation. Rendering both at the same device coordinate may be acceptable. Deciding their mathematical equality on that basis would make the Core contract renderer-dependent. The local fixture check does not establish runtime cost on any target.

## Alternatives Considered

| Policy | Benefit | Trade-off |
| --- | --- | --- |
| Binary32 throughout | Lower scalar storage and direct compatibility with some GPU buffers | Loses admitted input distinctions and would require looser geometric comparison. Long time also needs a separate exact domain. |
| Exact ticks, binary64 phase and binary32 geometry | Useful if measured bulk vertex processing dominates | Introduces a rounding boundary before geometry evaluation. The first motif has eight centers and no demonstrated need for this compromise. |
| Binary64 time quotient and binary64 geometry throughout | Simple-looking division and familiar Web scalar type | Rounding the quotient before playback reduction can change time semantics. ADR-0004 uses an exact remainder. |
| Arbitrary precision or bit-identical transcendental library | Could narrow differences between runtimes | Additional code and maintenance without a demonstrated visual or interoperability requirement. |
| Binary64 computation, optional later narrowing | Satisfies the shared numerical contract, leaving rendering choices local | Each evaluator must qualify its elementary functions, operation ordering and exceptional inputs. Selected. |

## Architectural Invariants

Coordinates do not acquire meaning from canvas size, CSS pixels, DPR, a clip volume, or a native window. Shape evaluation takes no renderer handles. Bindings preserve valid values, discrete identity and failure category. Renderers own projection and any narrowing. Host recovery after an evaluation failure remains a host policy. Finite domain checks precede endpoint shortcuts. Tolerance cannot license a changed identity, overlapping logical interiors, an asymmetric pose or an out-of-envelope magnitude. The exact logical boxes are derived from the represented centers and half-edge. Projection and narrowed coordinates have separate validity and qualification requirements.

## Consequences

Absolute-plus-relative spatial bounds can admit several representable coordinates close to zero. They are suitable for cross-runtime conformance of this normalized motif, not for classifying hits, joining meshes or assessing pixels. Signed zero is canonicalized on output. A subnormal can be a valid interpolation endpoint even though it is far smaller than a visible gap. A path that flushes it to zero fails exact endpoint tests. Fused and unfused multiply-adds can round differently, and elementary-function results can vary. Either path must meet the same observable criteria. Using f64 alone supplies no conformance certificate.

## Validation and Evidence

The Phase 1 source uses a fixed orthonormal view, a half-edge of 0.46, center distances 0.5→1.14, packed f64 vertices and an absolute-plus-relative comparator reused across groups. These are **verified facts about the fixture**. Its 0.08 assembled face gap (2·(0.5−0.46)) differs from the adopted touching rest cubes. Keeping a fine seam is a visual design question for the owner. Its appearance at button size is **not verified**.

The historical proposal.1 fixture corpus exercises signed-zero normalization, subnormal endpoint preservation, invalid unused operands, scale order, point bounds, eight identities and selected corrupt candidate checks. Candidate conformance requires independent exact-predicate checks under proposal.2. The source audit and disposable numerical verification are documented in the [historical Phase 2B report](evidence/legacy-proposal.1/summary.md).

## Deferred Decisions

General linear algebra, rotation representation, arbitrary pivots, scene graphs, buffer layout, renderer precision after conversion, fallback rendering, ABI, Web distribution and performance budgets remain open. The contract does not assign a matrix multiplication or storage convention.

## Reconsideration Conditions

Reopen the bounds or precision policy if a second loading motif exceeds the normalized envelope, if the rest silhouette needs a geometric seam, or if an actual target fails the conformance budget. Compare the cost and visual effect of candidate precision policies on the same workload before changing shared semantics.

## References

- Phase 2A ADR-0001, *Product Scope and Engine Principles*, and ADR-0002, *Platform-Independent Rust Core*. Input hashes are recorded in the historical Phase 2B report.
- Phase 1 archive, src/math.ts, src/mesh.ts, rust/src/lib.rs and bench/validation.js. The Phase 1 comparative report §§6–8 documents the fixture and measurements.
- [ECMAScript Number type](https://tc39.es/ecma262/multipage/ecmascript-data-types-and-values.html#sec-ecmascript-language-types-number-type) · [Rust f64, including elementary-function precision and fused operations](https://doc.rust-lang.org/std/primitive.f64.html)
- ADR-0004, *Time, Playback and Easing Semantics* (`phase-2B/ADR-0004-time-playback-and-easing-semantics.md` in the audit-input ZIP)
