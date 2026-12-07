# ADR-0004 — Time, Playback and Easing Semantics

Status: Accepted

YT-TechDev accepted this design for v0.1.0. [R2-qualified source](evidence/README.md#accepted-design-digests) SHA-256 `36a9e8d9e1a1efa476620f43955dda5e26a8531ed1a28820d640d68b57cde294`.

Decision owner: YT-TechDev · Target milestone: v0.1.0

## Context

A loading operation may finish halfway through a traversal. A visual can also be redrawn at the same supplied time, seek backward, or skip several traversals. Counting callbacks or integrating from a previous pose gives those events unintended mathematical significance. The initial motif needs a reproducible separation distance at any supported time and a standalone way to evaluate a static phase.

## Decision

Use elapsed integer microseconds and define duration as **one directional traversal**. A complete separation and reassembly takes 2D. Reduce time in exact integer arithmetic before forming normalized fractions. At a boundary, report the direction of the leg beginning there. Fold onto the outward path, ease that position, interpolate one per-axis displacement, then evaluate the eight logical cubes. Use a supplied phase directly for an untimed pose. The equations, endpoints and order are specified in [§§7–11](mathematical-motion-semantics.md).

| Capability | Disposition | Product use |
| --- | --- | --- |
| Ping-pong | Required | Retrace the same geometry across any number of traversals. |
| Direct phase | Required | Evaluate a static or sought pose without a clock or direction. |
| Once and repeating sawtooth loop | Proposed extensions | A single traversal or discontinuous restart may suit another motif. Boundary and holding policies need their own proposal. |
| Linear and EaseInOutSine | Required | A transparent timing baseline and a separation/reassembly curve with zero speed at both turns. |
| Scalar and component-wise position/vector interpolation | Required | Evaluate a displacement or reusable intermediate logical position, independently of time. |
| EaseInSine, EaseOutSine, animated scale, rotation interpolation | Deferred | The motif needs neither asymmetric turns nor changing orientation or size. |

## Rationale

A traversal is a natural unit for configuring how long it takes to open the cube. If a caller intends a three-second round trip, 1,500,000 ticks is its leg duration. Integer microseconds provide sub-millisecond timing and allow exact divisibility decisions on native and Web paths. The upper bounds give roughly 285 years of elapsed time and 71.6 minutes per leg. The former accommodates replay and long-lived instances. The latter is a generous configuration limit for one movement of a loader. Neither bound describes host timer resolution.

The return leg progresses in time while geometry moves back along the outward path. With D=4, t=3 and t=5 both give p=3/4 even though local leg progress is 3/4 and 1/4. Easing the folded value keeps those poses equal. For sine easing the real derivative at each endpoint is zero. With linear easing a non-static cube reverses velocity abruptly. Implementations that use sin² or a reflected formula may avoid subtracting two nearly equal numbers near zero. Endpoints and the sine midpoint have explicit identities regardless of libm rounding.

## Alternatives Considered

| Alternative | Benefit | Reason for the adopted choice |
| --- | --- | --- |
| Floating millisecond timestamps or epoch times | Can directly accept a browser timestamp | Epoch subtraction and division at large quotients may discard phase information. An elapsed integer input keeps origin and clock precision with the host. |
| Increment by frame delta or frame count | Convenient for simulations with integration state | The pose here has a direct formula. Incremental state makes retries, seeking and irregular samples depend on history. |
| Define D as the entire cycle | Convenient if authors think in repeat periods | Cost is a different meaning at D and half-leg handling for odd D. A traversal duration matches the initial outward-motion control. |
| Only EaseInOutSine | Small preset surface | Linear costs little conceptually and provides an independent baseline for interpolation and validating turns. |
| Expose independent return curves or arbitrary easing registry | Could avoid symmetry or add expressive effects | A recognizable reassembly uses a retraced path. Additional domains, overshoot and extensibility need a concrete motif. |

## Architectural Invariants

Supplied time, folded phase, real work progress and presentation are distinct. The host owns clock selection, conversion, scheduling, lifecycle and reduced-motion preference. Core evaluation requires no OS clock, DOM, window, renderer or prior call. Explicit phase has no direction and may be used in a static presentation. No phase transition completes, fails or cancels application work.

## Consequences

A host with fractional timestamps must decide how to produce elapsed integer ticks. Two hosts emitting the same tick and configuration get conforming results even with different rendering schedules. Two different quantization policies can generate different ticks. An integer tick domain makes the nearest samples to a boundary unambiguous. At very short durations visual aliasing can occur if the host samples sparsely. The Core cannot guarantee that a frame is shown at the mathematical turning point.

## Validation and Evidence

The PoC uses elapsed milliseconds, a default 1,500 ms leg, a folded floating quotient and a polynomial approximation of reflected sine. Its validation compares several sample rates and expects an invalid call to leave the previous buffer intact. Those records support time-based motion as a viable fixture. They do not define time limits or host recovery.

At t=9,007,199,254,740,991 and D=3, binary64 division rounds the quotient so naive folding gives 1/2. Exact reduction gives remainder 1 modulo 6 and p=1/3. Both time operands are admissible and exactly representable. The corpus also checks one-tick neighbors of the turn and cycle, repeated and reversed time, two schedules meeting at the same time, non-finite inputs, and equal full poses on opposite legs. See the [historical test vectors](evidence/legacy-proposal.1/mathematical-test-vectors.json) and [Phase 2B verification report](evidence/legacy-proposal.1/summary.md).

## Deferred Decisions

Once/loop contracts, pause/resume, user-facing units and defaults, time acquisition and rounding, public TypeScript API, asynchronous host transitions, spring or elastic motion, advanced composition and release packaging remain open. A host can terminate a visual immediately when the application finishes. No lifecycle mechanism is prescribed here.

## Reconsideration Conditions

Reopen the time domain if a real consumer requires sub-microsecond precision, longer traversals or precise reporting of timestamps outside the chosen range. Reopen playback semantics if a second motif requires asymmetric return timing, overshoot, discontinuous restart, an explicit hold or direction-sensitive interpolation.

## References

- Phase 2A ADR-0001, *Product Scope and Engine Principles*, and ADR-0002, *Platform-Independent Rust Core*. Input identities appear in the [report](evidence/legacy-proposal.1/summary.md).
- Phase 1 PoC archive, src/math.ts, rust/src/lib.rs and bench/validation.js. Phase 1 comparative report, numerical qualification.
- Phase 2B source companions. [Original ADR-0003](evidence/legacy-proposal.1/ADR-0003-numerical-precision-and-mathematical-conventions.md) · [Proposal.1 mathematical motion semantics](evidence/legacy-proposal.1/mathematical-motion-semantics.md)
