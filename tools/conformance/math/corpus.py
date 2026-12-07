"""Build the reviewed proposal.2 inputs and the explicit proposal.1 crosswalk."""

import argparse
import itertools
import json
import math
from pathlib import Path

from protocol import PROTOCOL, SPECIFICATION

DIRECTORY = Path(__file__).resolve().parent
MIN_H = 2**-10
MAX_T = 2**53 - 1
MAX_D = 2**32 - 1
TINY = math.ulp(0.0)
STEP = math.ulp(1.0)
NAN = {"$binary64": "NaN"}
INF = {"$binary64": "+Infinity"}
NEG_INF = {"$binary64": "-Infinity"}

# These are the nine independently reported R2 G10 input pairs. The audit
# checks the rounded results from its own fixed anchors in selfcheck.py.
R2_CONFIGS = (
    (1, 3*STEP/4, "up"),
    (1, 5*STEP/4, "down"),
    (1, STEP/2, "tie-even-lower"),
    (1, 3*STEP/2, "tie-even-upper"),
    (1, 5*STEP/2, "tie-even-lower"),
    (1, TINY, "smallest-gap"),
    (MIN_H, 4, "minimum-half-edge"),
    (1, 4, "maximum-extent"),
    (math.nextafter(1.0, 0.0), STEP/4, "binade-tie"),
)


def injected_pose(h, radius):
    return [{"sign": "".join(signs), "halfEdge": h,
             "center": [radius if sign == "+" else -radius for sign in signs]}
            for signs in itertools.product("+-", repeat=3)]


def build():
    cases, mapping = [], []

    def add(name, op, args, requirements, rationale, outcome="success", *, legacy=None, revision=None):
        identifier = "P2." + name
        ids = requirements.split()
        cases.append({"id": identifier, "op": op, "args": args, "requirements": ids,
                      "justification": rationale, "outcome": outcome})
        if legacy is not None:
            mapping.append({"legacy": legacy, "replacement": identifier, "requirements": ids,
                            "disposition": "revised" if revision else "applicable",
                            "justification": revision or rationale})

    play_ids = "M-TIME M-PLAY M-CMP"
    for name, old, t, D, why in (
        ("origin", "initial", 0, 4, "The origin starts outward with two exact zeros."),
        ("outward-interior", "interior", 1, 4, "The first outward tick has q=p=1/4."),
        ("before-turn", "turn-left", 3, 4, "One tick before the turn is outward with p=3/4."),
        ("turn", "turn", 4, 4, "The new return leg has q=0 and p=1 exactly."),
        ("after-turn", "turn-right", 5, 4, "One return tick has q=1/4 and folded p=3/4."),
        ("before-cycle", "cycle-left", 7, 4, "One tick before the cycle is return with p=1/4."),
        ("cycle", "cycle", 8, 4, "A full period starts a new outward leg with exact zeros."),
        ("after-cycle", "cycle-right", 9, 4, "One tick after a period repeats the first interior sample."),
        ("later-turn", "later-turn", 20, 4, "The turn identity repeats after two full periods."),
        ("large-quotient", "last-tick", MAX_T, 3, "The remainder is 1 modulo 6 even when binary64 t/D loses thirds."),
        ("unit-return", "unit-duration", MAX_T, 1, "Odd maximum tick and unit duration give the exact return start."),
        ("wide", "max-duration", MAX_T, MAX_D, "Both integer maxima are admissible and folding still uses integer reduction."),
        ("wide-before-turn", "wide-turn-left", MAX_D-1, MAX_D, "The last outward sample at maximum D remains below 1."),
        ("wide-after-turn", "wide-turn-right", MAX_D+1, MAX_D, "The first return step at maximum D remains above zero."),
        ("unit-outward", "last-even", MAX_T-1, 1, "The largest even tick starts an outward leg for D=1."),
        ("signed-zero", "negative-zero-time", -0.0, 3, "Numeric negative zero is an admissible elapsed tick."),
    ):
        add(f"play.{name}", "play", {"t": t, "D": D}, play_ids, why, legacy=f"play-{old}")

    for name, t, D, why in (
        ("zero-duration", 0, 0, "Duration zero is below the integer lower bound."),
        ("negative-duration", 1, -1, "Negative duration is outside the integer domain."),
        ("fraction-duration", 0, 0.5, "A fractional duration is invalid at the origin too."),
        ("negative-time", -1, 2, "Negative elapsed ticks fail."),
        ("fraction-time", 0.25, 2, "Elapsed time must be an integral number of ticks."),
        ("time-over", 2**53, 1, "The integer successor of the largest elapsed tick fails."),
        ("duration-over", 0, 2**32, "The integer successor of the largest duration fails."),
        ("nan-time", NAN, 4, "A NaN tag is an invalid elapsed time."),
        ("inf-time", INF, 2, "Positive infinity is outside the time domain."),
        ("inf-duration", 2, NEG_INF, "Negative infinity is outside the duration domain."),
        ("bool-time", True, 4, "A Boolean is not an integer tick."),
    ):
        add(f"time.{name}", "play", {"t": t, "D": D}, "M-TIME M-FAIL", why,
            "invalid-input", legacy=f"play-{name}")

    for old, name, ticks, purpose in (
        ("repeat-seek", "seek", [13, 13, 3, 21, 0, 13], "repeat, seek backward, skip and seek to the origin"),
        ("dense", "dense", [0, 1, 2, 3, 4, 9, 13], "reach the final tick after a dense prefix"),
        ("sparse", "sparse", [0, 9, 13], "reach the same final tick after a sparse prefix"),
    ):
        add(f"history.{name}", "samples", {"ticks": ticks, "D": 7},
            "M-TIME M-PLAY M-EVAL", f"Supply exact ticks to {purpose}.",
            legacy=f"samples-{old}",
            revision=f"Exercise actual candidate outputs for a sequence that can {purpose}.")

    for curve, label in (("Linear", "linear"), ("EaseInOutSine", "sine")):
        for i, (name, p, location) in enumerate((
            ("start", 0, "zero"),
            ("eighth", 0.125, "the first eighth"),
            ("quarter", 0.25, "the first quarter"),
            ("middle", 0.5, "the midpoint"),
            ("three-quarters", 0.75, "the reflected quarter"),
            ("seven-eighths", 0.875, "the reflected eighth"),
            ("end", 1, "one"),
            ("below-end", math.nextafter(1.0, 0.0), "the largest binary64 below one"),
        )):
            rule = ("must preserve p exactly" if curve == "Linear" or p in (0, 0.5, 1)
                    else "uses the unit budget even when the oracle rounds to an endpoint")
            add(f"ease.{label}.{name}", "ease", {"p": p, "curve": curve},
                "M-EASE M-CMP", f"At {location}, {curve} {rule}.", legacy=f"ease-{curve}-{i}")
    for name, p, curve, why in (
        ("negative", -0.01, "Linear", "Negative phases are outside the unit interval."),
        ("over", math.nextafter(1.0, 2.0), "Linear", "The immediate successor of one is invalid."),
        ("nan", NAN, "Linear", "A NaN phase must fail."),
        ("unknown", 0, "spring", "The curve selector still matters at an exact endpoint."),
    ):
        add(f"ease.invalid.{name}", "ease", {"p": p, "curve": curve}, "M-EASE M-FAIL",
            why, "invalid-input", legacy=f"ease-{name}")

    for name, a, b, u, why in (
        ("left", -8, 8, 0, "Return the supplied lower endpoint exactly."),
        ("right", 8, TINY, 1, "The small right endpoint survives cancellation and must be preserved."),
        ("mid", -8, 8, 0.5, "The symmetric interpolation crosses zero with canonical output."),
        ("interior", -3, 5, 0.25, "The weighted interior value is compared under the geometric budget."),
        ("equal", -4, -4, 0.73, "The closed hull is a singleton and the component is exact."),
        ("descending", 6, -8, 0.9, "A descending interpolation lies between the two endpoints."),
        ("crossing", -8, 8, math.nextafter(0.5, 1), "A tickless interior near cancellation uses the geometric budget."),
        ("near-end", 8, TINY, math.nextafter(1.0, 0.0), "The predecessor of u=1 is still an interior interpolation."),
        ("subnormal-left", TINY, 8, 0, "The smallest positive binary64 endpoint must remain nonzero."),
        ("underflow", 0, TINY, 0.25, "A positive ideal result below half a subnormal may round to positive zero."),
        ("minus-zero", -0.0, 8, 0, "A negative-zero endpoint is exposed as positive zero."),
        ("adjacent", math.nextafter(8.0, 0.0), 8, 0.61, "The result must stay in a one-ULP endpoint hull."),
    ):
        add(f"blend.{name}", "lerp", {"a": a, "b": b, "u": u},
            "M-NUM M-LERP M-CMP", why, legacy=f"lerp-{name}")

    for name, a, b, u, why in (
        ("outside", -8, 8, 1.25, "Interpolation cannot extrapolate outside the unit domain."),
        ("infinite-unused", 1, INF, 0, "The unused right operand is still validated at u=0."),
        ("overflow-pair", -float.fromhex("0x1.fffffffffffffp+1023"), float.fromhex("0x1.fffffffffffffp+1023"),
         0.5, "Finite but unadmitted endpoints are invalid input before subtraction."),
        ("invalid-end", -8.01, 0, 1, "The unused left endpoint is still validated at u=1."),
    ):
        add(f"blend.invalid.{name}", "lerp", {"a": a, "b": b, "u": u},
            "M-DOM M-LERP M-FAIL", why, "invalid-input", legacy=f"lerp-{name}")
    for name, old, u, why in (
        ("left", "0", 0, "Every component preserves its left endpoint."),
        ("equal-component", "0.25", 0.25, "Only the unchanged middle component is exact at this interior parameter."),
        ("right", "1", 1, "Every component preserves its right endpoint."),
    ):
        add(f"vector.{name}", "vlerp", {"a": [-8, 4, -1], "b": [8, 4, 3], "u": u},
            "M-LERP M-NUM M-CMP", why, legacy=f"vector-{old}",
            revision="Enforce the equal middle component before comparing any distances." if u == 0.25 else None)
    add("vector.invalid.unused-component", "vlerp", {"a": [-8, 4, -1], "b": [3, NAN, 1], "u": 0},
        "M-LERP M-FAIL", "One invalid component fails the whole result at u=0.",
        "invalid-input", legacy="vector-partial")

    for name, h, C, v, why in (
        ("identity", 1, [0, 0, 0], [0.25, -1, 1], "Unit scale at the origin preserves the local point exactly."),
        ("translate", 1, [-3, 2, 0.25], [1, -1, 0], "Unit scale exposes the translation on three distinct coordinates."),
        ("scale", 0.25, [0, 0, 0], [1, -1, 0.5], "Positive uniform scale applies separately on each axis."),
        ("scale-then-translate", 0.5, [2, -1, 3], [-1, 1, 0.5], "Translation follows scale about the local center."),
        ("center", 0.5, [1.125, -2, 5], [0, 0, 0], "The local origin returns the input center exactly."),
        ("outer-face", 1, [5, -5, 5], [1, -1, 1], "The Cartesian point result reaches both closed ±6 faces."),
        ("min-scale", MIN_H, [0, 0, 0], [1, -1, 1], "Minimum admitted half-edge scales a signed corner."),
    ):
        add(f"point.{name}", "point", {"h": h, "C": C, "v": v},
            "M-SPACE M-POINT M-CMP", why, legacy=f"point-{name}",
            revision="The point result must stay in the exact ±6 domain before applying the geometric budget."
            if name == "outer-face" else None)
    for name, h, C, v, why in (
        ("zero-edge", 0, [0, 0, 0], [0, 0, 0], "Zero half-edge is invalid even at the local origin."),
        ("negative-scale", -1, [0, 0, 0], [0, 0, 0], "Negative uniform scale is outside the profile."),
        ("small-edge", MIN_H/2, [0, 0, 0], [0, 0, 0], "A positive but undersized half-edge fails."),
        ("oversize", 1.01, [0, 0, 0], [0, 0, 0], "Half-edge above one fails."),
        ("bad-center", 0.5, [6, 0, 0], [0, 0, 0], "Even the fixed-center identity requires an admitted center."),
        ("outside-cube", 1, [0, 0, 0], [1, 2, 1], "A local coordinate outside [-1,1] fails the point."),
        ("bad-shape", 1, [0, 1], [0, 0, 0], "The center must have exactly three components."),
    ):
        add(f"point.invalid.{name}", "point", {"h": h, "C": C, "v": v},
            "M-DOM M-POINT M-FAIL", why, "invalid-input", legacy=f"point-{name}")

    direct_ids = "M-PHASE M-EASE M-LERP M-POSE M-EVAL M-CMP"
    timed_ids = "M-TIME M-PLAY M-EASE M-LERP M-POSE M-EVAL M-CMP"
    for name, p, h, g, curve, why in (
        ("assembled", 0, 0.5, 0.75, "EaseInOutSine", "At phase zero all signed centers have magnitude h exactly."),
        ("split", 1, 0.5, 0.75, "EaseInOutSine", "At one the common magnitude equals RN(h+g) exactly."),
        ("quarter", 0.25, 0.5, 0.75, "EaseInOutSine", "Interior sine centers obey the hard pose envelope and the end-to-end budget."),
        ("static", 0.31, MIN_H, 0, "Linear", "Zero gap gives exact contact at every phase."),
        ("max-span", 1, 1, 4, "Linear", "The maximum extent reaches six logical units exactly."),
    ):
        add(f"phase.{name}", "phasePose", {"p": p, "h": h, "g": g, "curve": curve},
            direct_ids, why, legacy=f"pose-{name}",
            revision=f"Proposal.2 requires eight per-cube half-edges and exact common signed magnitude. {why}")
    for name, t, why in (
        ("outward", 750000, "The worked outward sample folds to the exact sine midpoint."),
        ("return", 2250000, "The worked return sample retraces the same half-phase geometry."),
        ("turn", 1500000, "The start of the return requires exact maximum separation."),
        ("cycle", 3000000, "Integer folding at the full cycle gives exact contact."),
        ("large", MAX_T, "Compose the exact large-tick fraction with the real sine and displacement before rounding."),
    ):
        add(f"timed.{name}", "timedPose", {"t": t, "D": 1500000, "h": 0.5, "g": 0.75, "curve": "EaseInOutSine"},
            timed_ids, why, legacy=f"timed-{name}",
            revision=f"Apply the proposal.2 pose predicates before the end-to-end distance. {why}")
    for name, override, why in (
        ("gap-negative", {"g": -0.125}, "A negative gap fails even though phase zero would mask it."),
        ("gap-too-large", {"g": 4.01}, "The gap upper bound applies at rest as well."),
        ("phase-invalid", {"p": INF}, "Direct phase is finite even though there is no timed input."),
        ("edge-nan", {"h": NAN}, "An invalid half-edge cannot yield an assembled pose."),
    ):
        args = {"p": 0, "h": 0.5, "g": 1, "curve": "Linear"} | override
        add(f"phase.invalid.{name}", "phasePose", args, "M-DOM M-PHASE M-POSE M-FAIL",
            why, "invalid-input", legacy=f"pose-{name}")
    add("timed.invalid.degenerate", "timedPose", {"t": 0, "D": 4, "h": 0, "g": 0, "curve": "Linear"},
        "M-EVAL M-FAIL", "Valid starting time does not mask an invalid half-edge.",
        "invalid-input", legacy="timed-degenerate")

    def fault(name, payload, why, old=None, outcome="internal-invariant", **override):
        args = {"p": 0, "h": 0.5, "g": 1, "curve": "Linear", "injectedPose": payload} | override
        add(f"fault.{name}", "faultPose", args, "M-FAIL M-EVAL M-POSE M-CMP", why,
            outcome, legacy=old, revision=f"Inject an eight-cube payload at the proposal.2 success guard. {why}" if old else None)

    payload = injected_pose(0.5, 0.5)
    payload[0]["center"][0] = INF
    fault("nonfinite", payload, "A nonfinite center from otherwise valid semantics is an internal invariant failure.",
          "fault-center-x")
    payload = injected_pose(0.5, 0.5)
    payload[0]["center"][1] = 6
    fault("coordinate", payload, "A center outside the logical domain is an internal invariant failure.", "fault-center-y")
    payload = injected_pose(0.5, 0.5)
    payload[0]["halfEdge"] = 0
    fault("half-edge", payload, "A per-cube size change cannot publish a successful pose.", "fault-halfEdge")
    fault("missing", injected_pose(0.5, 0.5)[1:], "Removing the +++ cube breaches the identity set.",
          "fault-missing-identity")
    payload = injected_pose(0.5, 0.5)
    payload[0]["center"][1] = -0.5
    fault("sign", payload, "The former in-range +++ Y sign escape is rejected before pose publication.")
    fault("valid", injected_pose(0.5, 0.5), "An intact injected assembled pose passes the exact admission hook.",
          outcome="success")
    fault("invalid-semantic-first", [], "An invalid semantic argument takes precedence over injected output faults.",
          g=-1, outcome="invalid-input")

    def grid(name, op, low, high, make_args, ids, description):
        for edge, value, acceptable, why in (
            ("below-low", math.nextafter(low, -math.inf), False, "is below the closed lower bound"),
            ("low", low, True, "equals the included lower bound"),
            ("inside-low", math.nextafter(low, math.inf), True, "is the first binary64 above the lower bound"),
            ("inside-high", math.nextafter(high, -math.inf), True, "is the last binary64 below the upper bound"),
            ("high", high, True, "equals the included upper bound"),
            ("above-high", math.nextafter(high, math.inf), False, "is above the closed upper bound"),
        ):
            add(f"domain.{name}.{edge}", op, make_args(value), ids,
                f"The {description} {why}.", "success" if acceptable else "invalid-input")

    grid("edge", "point", MIN_H, 1, lambda x: {"h": x, "C": [0, 0, 0], "v": [1, 1, 1]},
         "M-DOM M-POINT M-FAIL", "half-edge")
    grid("gap", "phasePose", 0.0, 4, lambda x: {"h": MIN_H, "g": x, "p": 1, "curve": "Linear"},
         "M-DOM M-POSE M-FAIL M-CMP", "gap")
    grid("phase", "phasePose", 0.0, 1, lambda x: {"h": 1, "g": 1, "p": x, "curve": "EaseInOutSine"},
         "M-DOM M-PHASE M-EASE M-POSE M-FAIL M-CMP", "direct phase")
    grid("unit", "lerp", 0.0, 1, lambda x: {"a": -1, "b": 2, "u": x},
         "M-DOM M-LERP M-FAIL M-CMP", "interpolation weight")
    grid("scalar", "lerp", -8, 8, lambda x: {"a": x, "b": 0, "u": 0},
         "M-DOM M-NUM M-LERP M-FAIL", "scalar endpoint")
    grid("vector", "vlerp", -8, 8, lambda x: {"a": [x, 4, -1], "b": [0, 4, 1], "u": 1},
         "M-DOM M-LERP M-FAIL", "unused vector endpoint component")
    grid("local", "point", -1, 1, lambda x: {"h": 0.5, "C": [2, -1, 3], "v": [0, x, 0]},
         "M-DOM M-SPACE M-POINT M-FAIL", "reference cube coordinate")
    grid("center", "point", -5, 5, lambda x: {"h": 0.5, "C": [0, 0, x], "v": [0, 0, 1]},
         "M-DOM M-SPACE M-POINT M-FAIL", "motif center coordinate")

    for name, t, D, why, accepted in (
        ("positive-neighbor-zero", TINY, 1, "The next binary64 above zero is fractional.", False),
        ("negative-neighbor-zero", -TINY, 1, "The previous binary64 below zero is negative.", False),
        ("first-tick", 1, 2, "The first positive integral elapsed tick is admitted.", True),
        ("duration-below-one", 0, math.nextafter(1.0, 0.0), "The real predecessor of duration one is invalid.", False),
        ("duration-above-one", 0, math.nextafter(1.0, 2.0), "The real successor of duration one is fractional.", False),
        ("duration-second", 1, 2, "The next integral duration above one is valid.", True),
        ("duration-penultimate", MAX_T, MAX_D-1, "The integer predecessor of maximum duration is valid.", True),
        ("duration-near-max-inside", 1, math.nextafter(MAX_D, 0.0), "A fractional duration below the maximum is invalid.", False),
        ("duration-near-max-outside", 1, math.nextafter(MAX_D, math.inf), "The binary64 above maximum duration is invalid.", False),
        ("wide-exact-turn", float(MAX_D), float(MAX_D), "Integral-valued real storage still gives the exact turn.", True),
        ("wide-cycle-left", 2*MAX_D-1, MAX_D, "The last tick of the wide return leg has a positive folded phase.", True),
        ("wide-cycle", 2*MAX_D, MAX_D, "The wide period fits in exact tick arithmetic.", True),
        ("wide-cycle-right", 2*MAX_D+1, MAX_D, "The first tick after the wide cycle is outward.", True),
    ):
        add(f"domain.time.{name}", "play", {"t": t, "D": D}, "M-TIME M-PLAY M-FAIL M-CMP",
            why, "success" if accepted else "invalid-input")

    for name, p, why in (
        ("negative-zero", -0.0, "The sine endpoint canonicalizes negative zero."),
        ("min-positive", TINY, "The first positive phase produces easing too small to represent."),
        ("below-underflow-midpoint", 2**-539, "The exact positive eased value rounds to zero."),
        ("above-underflow-midpoint", 2**-538, "The exact positive eased value rounds to the minimum subnormal."),
        ("underflow-tie-left", float.fromhex("0x1.ccf6429be6621p-539"), "The last phase below the half-subnormal threshold rounds to zero."),
        ("underflow-tie-right", float.fromhex("0x1.ccf6429be6622p-539"), "The adjacent phase above the half-subnormal threshold rounds to a subnormal."),
        ("below-midpoint", math.nextafter(0.5, 0.0), "The phase below the midpoint still uses the unit budget."),
        ("above-midpoint", math.nextafter(0.5, 1.0), "The phase above the midpoint still uses the unit budget."),
    ):
        add(f"ease.sine.{name}", "ease", {"p": p, "curve": "EaseInOutSine"}, "M-NUM M-EASE M-CMP", why)
    add("ease.invalid.adjacent-negative", "ease", {"p": -TINY, "curve": "EaseInOutSine"},
        "M-DOM M-EASE M-FAIL", "The adjacent binary64 below zero fails before easing.", "invalid-input")
    add("ease.linear.min-positive", "ease", {"p": TINY, "curve": "Linear"}, "M-NUM M-EASE M-CMP",
        "Linear must preserve a positive subnormal phase exactly.")
    add("vector.subnormal-endpoints", "vlerp",
        {"a": [8, 0, 4], "b": [TINY, -TINY, -0.0], "u": 1},
        "M-NUM M-LERP M-CMP", "Preserve both signs of minimum subnormal and canonicalize the zero endpoint.")
    add("vector.hull", "vlerp", {"a": [math.nextafter(8.0, 0), -1, 5], "b": [8, 1, 7], "u": 0.25},
        "M-LERP M-CMP", "A narrow first hull cannot hide a larger approximate error on another component.")
    add("point.identity-subnormal", "point", {"h": 1, "C": [0, -0.0, 0], "v": [TINY, -TINY, -0.0]},
        "M-NUM M-POINT M-CMP", "Point identity preserves subnormal coordinates and canonicalizes zero.")
    add("point.center-subnormal", "point", {"h": MIN_H, "C": [TINY, -TINY, -0.0], "v": [0, -0.0, 0]},
        "M-NUM M-POINT M-CMP", "At v=0 the supplied signed subnormal center is fixed exactly.")
    add("point.negative-outer-face", "point", {"h": 1, "C": [-5, 5, -5], "v": [-1, 1, -1]},
        "M-SPACE M-POINT M-CMP", "The opposite outer point reaches -6 and +6 in axis order.")
    add("time.string", "play", {"t": "0", "D": 4}, "M-TIME M-NUM M-FAIL",
        "A numeric-looking string cannot be used as a tick.", "invalid-input")
    add("blend.boolean", "lerp", {"a": 0, "b": True, "u": 0}, "M-DOM M-LERP M-FAIL",
        "An unused Boolean endpoint cannot be coerced to one.", "invalid-input")
    add("history.invalid-tick", "samples", {"ticks": [0, 2, 1.25, 0], "D": 2},
        "M-TIME M-EVAL M-FAIL", "A sequence with a fractional tick cannot publish partial playback results.", "invalid-input")
    add("timed.invalid.easing-at-turn", "timedPose", {"t": 4, "D": 4, "h": 0.5, "g": 0, "curve": "spring"},
        "M-EASE M-EVAL M-FAIL", "An exact turn and zero gap cannot hide an invalid easing.", "invalid-input")
    add("timed.return-before-ease", "timedPose", {"t": 5, "D": 4, "h": 0.5, "g": 4, "curve": "EaseInOutSine"},
        timed_ids, "On return, ease p=3/4 instead of local progress q=1/4.")
    add("timed.frac-end-to-end", "timedPose", {"t": 1, "D": 3, "h": 0.5, "g": 4, "curve": "EaseInOutSine"},
        timed_ids, "The exact rational fold has sine easing 1/4 and end-to-end radius 3/2.")
    add("timed.one-rounding", "timedPose", {"t": 1, "D": 4, "h": 0.5, "g": 4, "curve": "EaseInOutSine"},
        timed_ids, "The real radius 5/2-sqrt(2) rounds differently if easing is rounded before displacement.")
    add("timed.rational-tie", "timedPose", {"t": 1, "D": 3, "h": 1, "g": 2*STEP, "curve": "EaseInOutSine"},
        timed_ids, "The exact rational sine anchor makes the real center a nearest-even midpoint.")
    add("timed.adopted-elapsed-turn", "timedPose", {"t": 10000, "D": 10000, "h": 0.5, "g": 1, "curve": "Linear"},
        timed_ids, "The exact elapsed tick in R2 T01 is a pure return turn at maximum separation.")

    for index, (h, g, name) in enumerate(R2_CONFIGS, 1):
        add(f"r2.rn.{index}", "phasePose", {"p": 1, "h": h, "g": g, "curve": "Linear"},
            "M-NUM M-POSE M-CMP",
            f"R2 G10.{index} ({name}) requires RN(h+g) at the turn and exact logical extent h+rho.")
    for name, h, g, p, why in (
        ("rounded-contact", 1, STEP, 0.25, "Positive ideal motion below the nearest-even threshold can be contact."),
        ("separated", 0.5, 0.5, 0.5, "The interior radius 3/4 gives an exact half-unit gap."),
        ("first-separated", 1, STEP, 1, "The immediate successor of h is already logically separated."),
        ("narrowed-separation", 1, 2**-30, 1, "Binary64 separation is admissible even if binary32 would erase it."),
        ("overlap-control", 0.5, 2**-47, 0.5, "The original LM-2D-F01 ideal pose has radius h+2^-48."),
        ("rn-cap-interior", 1, STEP/2, 0.5, "When RN(h+g)=h, an interior pose must still have exactly that common magnitude."),
        ("signed-zero-gap", 0.5, -0.0, 0.75, "A negative-zero gap is static and requires exact contact."),
    ):
        add(f"r2.{name}", "phasePose", {"h": h, "g": g, "p": p, "curve": "Linear"},
            "M-NUM M-DOM M-POSE M-EVAL M-CMP", why)

    for edges, gaps, phases in itertools.product(
        (("min", MIN_H), ("half", 0.5), ("max", 1)),
        (("static", 0), ("ulp", STEP), ("wide", 4)),
        (("start", 0), ("min-phase", TINY), ("quarter", 0.25), ("midpoint", 0.5),
         ("before-turn", math.nextafter(1.0, 0.0)), ("turn", 1)),
    ):
        edge_label, h = edges
        gap_label, g = gaps
        phase_label, p = phases
        add(f"r2.witness.{edge_label}.{gap_label}.{phase_label}", "phasePose",
            {"h": h, "g": g, "p": p, "curve": "Linear"}, "M-NUM M-POSE M-CMP",
            f"Check R2 G11's representable Linear witness with {edge_label} edge, {gap_label} gap and {phase_label} phase.")

    return cases, sorted(mapping, key=lambda item: item["legacy"])


def _rows(identity, key, entries):
    compact = lambda value: json.dumps(value, allow_nan=False, sort_keys=True, ensure_ascii=True)
    header = ",\n".join(f"  {compact(name)}: {compact(value)}" for name, value in identity.items())
    data = ",\n".join("    " + compact(entry) for entry in entries)
    return ("{\n" + header + f',\n  "{key}": [\n' + data + "\n  ]\n}\n").encode("ascii")


def artifacts():
    cases, mapping = build()
    identity = {"schema": "loadometry-math-corpus/1", "protocol": PROTOCOL, "specification": SPECIFICATION}
    return {
        "corpus.json": _rows(identity, "cases", cases),
        "legacy-mapping.json": _rows(
            {"source": "LM-MATH-0.1-proposal.1", "target": SPECIFICATION}, "mappings", mapping,
        ),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write", action="store_true", help="regenerate the two checked-in JSON artifacts")
    options = parser.parse_args()
    for name, content in artifacts().items():
        path = DIRECTORY / name
        if options.write:
            path.write_bytes(content)
        elif path.read_bytes() != content:
            raise SystemExit(f"FAIL {name}: regeneration differs")
        print(f"{'WROTE' if options.write else 'PASS byte reproduction'} {name}")


if __name__ == "__main__":
    main()
