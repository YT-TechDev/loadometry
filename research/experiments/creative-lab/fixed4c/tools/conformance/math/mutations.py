"""Predeclared mathematical mutations and admissible output variations."""

import copy
import math
from dataclasses import dataclass
from typing import Callable

import protocol
from verifier import Rejected, verify_reply


def put(path, value):
    def change(reply, _originals):
        target = reply
        for key in path[:-1]:
            target = target[key]
        target[path[-1]] = value
    return change


def success(value):
    def change(reply, _originals):
        reply.pop("category", None)
        reply.update(status="success", value=value)
    return change


def set_center(reply, sign, axis, value):
    next(cube for cube in reply["value"] if cube["sign"] == sign)["center"][axis] = value


def radius(value):
    def change(reply, _originals):
        for cube in reply["value"]:
            cube["center"] = [value if ch == "+" else -value for ch in cube["sign"]]
    return change


def overlap(reply, _originals):
    delta = 2**-48
    h = 0.5
    m = h - delta
    for cube in reply["value"]:
        if cube["sign"] == "-++":
            cube["center"] = [-m, m + delta, m + 2*delta]
        elif cube["sign"] == "+++":
            cube["center"] = [m, m, m]


def quotient(reply, _originals):
    leg = (2**53 - 1) / 3
    q = leg - math.floor(leg)
    back = math.floor(leg) % 2 == 1
    reply["value"] = {"direction": "return" if back else "outward", "q": q, "p": 1-q if back else q}


def previous(case_id):
    def change(reply, originals):
        reply.pop("category", None)
        reply.update(status="success", value=originals[case_id]["value"])
    return change


@dataclass(frozen=True)
class Mutation:
    id: str
    requirement: str
    clause: str
    control: str
    transformation: str
    difference: str
    reason: str
    change: Callable
    category: str = "internal-invariant"


MUTATIONS = (
    Mutation("K01", "M-PLAY/M-CMP", "Exact folded origin", "P2.play.origin",
             "Replace p=0 by 2^-52.", "An exact cycle origin now reports an interior position.",
             "hard/play-exact", put(("value", "p"), 2**-52)),
    Mutation("K02", "M-LERP/M-CMP", "Exact equal vector component", "P2.vector.equal-component",
             "Replace Y=4 by 4+2^-50.", "The singleton hull and unchanged component no longer equal four.",
             "hard/lerp-exact", put(("value", 1), 4 + 2**-50)),
    Mutation("K03", "M-POSE/M-EVAL/M-FAIL", "Exact sign correspondence", "P2.fault.valid",
             "Replace +++ Y by -.5.", "The result stays in range but changes the cube's signed octant.",
             "hard/pose-sign", lambda r, _: set_center(r, "+++", 1, -0.5)),
    Mutation("K04", "M-POINT/M-CMP", "Closed point result domain", "P2.point.outer-face",
             "Replace X=6 by nextUp(6).", "A point one ULP outside the domain is invalid even within budget.",
             "hard/point-domain", put(("value", 0), math.nextafter(6, math.inf))),
    Mutation("N01", "M-PLAY", "Exact turn direction", "P2.play.turn",
             "Return outward at t=D.", "The leg beginning at the turn is return.",
             "hard/play-direction", put(("value", "direction"), "outward")),
    Mutation("N02", "M-PLAY", "Reduce integer time before division", "P2.play.large-quotient",
             "Fold the binary64 quotient t/D.", "The reported 1/2 differs from the exact folded 1/3 by more than the unit budget.",
             "compare/unit", quotient),
    Mutation("N03", "M-PLAY/M-CMP", "Exact local progress at cycle boundary", "P2.play.cycle",
             "Replace q=0 by 2^-52.", "Local progress must reset to zero.",
             "hard/play-exact", put(("value", "q"), 2**-52)),
    Mutation("N04", "M-PLAY/M-CMP", "Discrete direction", "P2.play.origin",
             "Return direction sideways.", "The output is not an enumerated leg.",
             "hard/play-direction", put(("value", "direction"), "sideways")),
    Mutation("N05", "M-FAIL/M-LERP", "Validate operands before endpoint shortcut", "P2.blend.invalid.infinite-unused",
             "Report success with the left operand.", "The right operand is infinite even though u=0.",
             "hard/failure-required", success(1), "invalid-input"),
    Mutation("N06", "M-LERP/M-FAIL", "Validate whole vector at endpoint", "P2.vector.invalid.unused-component",
             "Report the valid left vector as success.", "The unused right vector contains NaN.",
             "hard/failure-required", success([-8, 4, -1]), "invalid-input"),
    Mutation("N07", "M-POINT", "Scale before translation", "P2.point.scale-then-translate",
             "Return h(C+v).", "The nonzero translation is incorrectly scaled.",
             "compare/coordinate", put(("value",), [0.5, 0, 1.75])),
    Mutation("N08", "M-POINT/M-CMP", "Output is a triple", "P2.point.scale-then-translate",
             "Return only two point coordinates.", "A successful point requires all three coordinates.",
             "hard/output-shape", put(("value",), [1.5, -0.5])),
    Mutation("N09", "M-POSE/M-FAIL", "Exactly eight identities", "P2.phase.assembled",
             "Drop the last cube.", "The success is a partial pose.",
             "hard/pose-count", lambda r, _: r["value"].pop()),
    Mutation("N10", "M-POSE", "Distinct identities", "P2.phase.assembled",
             "Duplicate the first cube in the last slot.", "Cardinality stays eight but the identity set shrinks.",
             "hard/pose-duplicate", lambda r, _: r["value"].__setitem__(-1, r["value"][0])),
    Mutation("N11", "M-POSE", "Valid discrete identities", "P2.phase.assembled",
             "Rename one sign to ?++.", "One identity is outside the sign alphabet.",
             "hard/pose-identity", put(("value", 0, "sign"), "?++")),
    Mutation("N12", "M-POSE", "Exact h per cube", "P2.phase.assembled",
             "Replace one h by nextUp(h).", "The half-edge of one cube differs by one ULP.",
             "hard/pose-half-edge", put(("value", 0, "halfEdge"), math.nextafter(0.5, math.inf))),
    Mutation("N13", "M-POSE/M-CMP", "Exact common magnitude (R2 G06)", "P2.r2.separated",
             "Replace +++ X by nextUp(3/4).", "The coordinates retain their signs and pass the budget but break symmetry.",
             "hard/pose-common", lambda r, _: set_center(r, "+++", 0, math.nextafter(0.75, math.inf))),
    Mutation("N14", "M-POSE", "Exact lower bound", "P2.r2.overlap-control",
             "Set all magnitudes to nextDown(h).", "The symmetric boxes now cross their signed octants.",
             "hard/pose-lower", radius(math.nextafter(0.5, 0))),
    Mutation("N15", "M-POSE", "Exact upper bound RN(h+g)", "P2.r2.rn-cap-interior",
             "Set all magnitudes to nextUp(RN(h+g)).", "The common magnitude exceeds a rounded-down cap by one ULP.",
             "hard/pose-upper", radius(math.nextafter(1.0, math.inf))),
    Mutation("N16", "M-POSE/M-CMP", "Disjoint logical interiors (R2 G01)", "P2.r2.overlap-control",
             "Install the original -++ and +++ centers from LM-2D-F01.", "The two boxes overlap by 2^-47 but all coordinates pass the old budget.",
             "hard/pose-common", overlap),
    Mutation("N17", "M-POSE", "Exact assembled magnitude", "P2.phase.assembled",
             "Drift all centers outward by one ULP of h.", "This creates an inadmissible gap at the assembled phase.",
             "hard/pose-rest", radius(math.nextafter(0.5, math.inf))),
    Mutation("N18", "M-POSE", "Exact maximum-separation magnitude", "P2.phase.split",
             "Use one ULP below RN(h+g).", "The radius is inside the bounds but wrong at the turn.",
             "hard/pose-turn", radius(math.nextafter(1.25, 0))),
    Mutation("N19", "M-LERP/M-CMP", "Scalar interpolation hull before tolerance", "P2.blend.adjacent",
             "Return nextDown(the lower endpoint).", "A result outside the narrow scalar hull is invalid.",
             "hard/lerp-hull", put(("value",), math.nextafter(math.nextafter(8.0, 0), 0))),
    Mutation("N20", "M-LERP/M-CMP", "Check the whole vector hull before distance", "P2.vector.hull",
             "Put Y too far from its oracle within the hull and Z above its hull.",
             "The later hard hull violation must take precedence over Y's approximate error.",
             "hard/lerp-hull", put(("value",), [8, 0.95, math.nextafter(7.0, math.inf)])),
    Mutation("N21", "M-NUM/M-CMP", "Canonical positive zero", "P2.blend.minus-zero",
             "Return JSON -0.0.", "Negative zero has the wrong binary64 sign even when numeric equality holds.",
             "hard/negative-zero", put(("value",), -0.0)),
    Mutation("N22", "M-NUM/M-FAIL", "No nonfinite success", "P2.point.outer-face",
             "Return the +Infinity tag in X.", "A valid point input cannot publish a nonfinite coordinate.",
             "hard/nonfinite", put(("value", 0), {"$binary64": "+Infinity"})),
    Mutation("N23", "M-NUM/M-FAIL", "No nonfinite success", "P2.ease.sine.quarter",
             "Return the NaN tag.", "A tagged nonfinite is a mathematical failure, not a JSON parse error.",
             "hard/nonfinite", put(("value",), {"$binary64": "NaN"})),
    Mutation("N24", "M-FAIL/M-CMP", "Internal invariant classification", "P2.fault.nonfinite",
             "Return unrepresentable-result instead of internal-invariant.", "The configured ideal pose is representable.",
             "hard/failure-category", put(("category",), "unrepresentable-result")),
    Mutation("N25", "M-FAIL/M-CMP", "Invalid external input classification", "P2.time.string",
             "Return internal-invariant.", "The input string must fail before evaluation.",
             "hard/failure-category", put(("category",), "internal-invariant"), "invalid-input"),
    Mutation("N26", "M-FAIL/M-EVAL", "Do not return a previous successful pose on invalid input", "P2.timed.invalid.degenerate",
             "Publish the previous full-separation pose.", "Invalid h requires failure and no pose even if one was available earlier.",
             "hard/failure-required", previous("P2.timed.turn"), "invalid-input"),
    Mutation("N27", "M-EVAL/M-CMP", "No previous pose on return", "P2.timed.return",
             "Return the turn pose at an interior return tick.", "The prior pose passes hard bounds but has the wrong end-to-end radius.",
             "compare/coordinate", previous("P2.timed.turn")),
    Mutation("N28", "M-EASE/M-CMP", "Exact sine midpoint", "P2.ease.sine.middle",
             "Replace one half by its successor.", "The exact midpoint cannot use the unit allowance.",
             "hard/ease-exact", put(("value",), math.nextafter(0.5, 1))),
    Mutation("N29", "M-EASE/M-CMP", "Exact sine endpoint", "P2.ease.sine.end",
             "Replace one by its predecessor.", "The exact end cannot use the unit allowance.",
             "hard/ease-exact", put(("value",), math.nextafter(1.0, 0))),
    Mutation("N30", "M-EASE/M-NUM", "Linear preserves a subnormal phase", "P2.ease.linear.min-positive",
             "Flush the minimum subnormal phase to zero.", "Linear returns its binary64 argument exactly.",
             "hard/ease-exact", put(("value",), 0)),
    Mutation("N31", "M-NUM/M-LERP", "Preserve a subnormal endpoint", "P2.blend.right",
             "Round the selected right endpoint to zero.", "Endpoint evaluation cannot discard a representable input.",
             "hard/lerp-exact", put(("value",), 0)),
    Mutation("N32", "M-NUM/M-POINT", "Exact point identity", "P2.point.identity-subnormal",
             "Flush the minimum positive subnormal X to zero.", "A local point must be returned unchanged at the identity transform.",
             "hard/point-exact", put(("value", 0), 0)),
    Mutation("N33", "M-POINT", "Exact fixed center", "P2.point.center",
             "Move center X by one ULP at v=0.", "Scaling the local zero must not move the center.",
             "hard/point-exact", put(("value", 0), math.nextafter(1.125, math.inf))),
    Mutation("N34", "M-EASE/M-CMP", "Eased result domain", "P2.ease.sine.below-end",
             "Return nextUp(1) for the interior phase below one.", "The result breaches the unit domain regardless of distance.",
             "hard/unit-domain", put(("value",), math.nextafter(1.0, math.inf))),
    Mutation("N35", "M-CMP", "Unit comparison limit", "P2.play.outward-interior",
             "Add just over 8*2^-52 to q.", "The result is inside the unit domain but beyond its budget.",
             "compare/unit", put(("value", "q"), math.nextafter(0.25 + 8*2**-52, math.inf))),
    Mutation("N36", "M-EVAL/M-CMP", "End-to-end geometric limit", "P2.timed.frac-end-to-end",
             "Add 96*2^-52 to every center magnitude.", "The symmetric in-bounds pose exceeds the one composite budget.",
             "compare/coordinate", radius(1.5 + 96*2**-52)),
    Mutation("N37", "M-EVAL/M-EASE", "Ease folded p rather than local q", "P2.timed.return-before-ease",
             "Use the outward pose for a tick with q=1/4 instead of p=3/4.",
             "An in-range sine pose for the wrong leg differs from the composed reference.",
             "compare/coordinate", radius(0.5 + 4*(1-math.cos(math.pi/4))/2)),
    Mutation("N38", "M-TIME/M-EVAL", "Honor supplied order and stateless seeking", "P2.history.seek",
             "Give the preceding return state for a backward seek.",
             "At tick 3 the result must be outward regardless of the preceding return tick.",
             "hard/play-direction", lambda r, _: r["value"].__setitem__(2, r["value"][1])),
    Mutation("N39", "M-POSE/M-FAIL", "Reject sign fault at candidate guard", "P2.fault.sign",
             "Expose the injected +++ Y=-.5 pose as successful.", "The candidate must classify the sign-corrupt pose as internal-invariant.",
             "hard/failure-required", lambda r, originals: _publish_sign_fault(r, originals)),
    Mutation("N40", "M-NUM/M-CMP", "Numeric type is exact at the protocol boundary", "P2.ease.linear.middle",
             "Return true as the easing result.", "A Boolean success value is not a binary64 number.",
             "hard/output-type", put(("value",), True)),
    Mutation("N41", "M-FAIL/M-PLAY", "No partial sequence success", "P2.history.invalid-tick",
             "Publish the valid first tick only.", "The invalid remaining tick fails the whole test sequence.",
             "hard/failure-required", success([{"direction": "outward", "q": 0, "p": 0}]), "invalid-input"),
)


def _publish_sign_fault(reply, originals):
    pose = copy.deepcopy(originals["P2.fault.valid"]["value"])
    reply.pop("category")
    reply.update(status="success", value=pose)
    set_center(reply, "+++", 1, -0.5)


ADMISSIBLE = (
    ("A01", "P2.r2.separated", "Reverse cube enumeration with identical geometry for each sign.",
     lambda r, _: r["value"].reverse()),
    ("A02", "P2.r2.separated", "Shift the entire pose one ULP, preserving all hard predicates and the budget.",
     radius(math.nextafter(0.75, math.inf))),
    ("A03", "P2.play.outward-interior", "Return q exactly at the inclusive unit error budget.",
     put(("value", "q"), 0.25 + 8*2**-52)),
    ("A04", "P2.ease.sine.below-end", "Return the predecessor of the oracle's rounded 1 at a nonexact phase.",
     put(("value",), math.nextafter(1.0, 0))),
)


def run(requests, originals, emit):
    def changed_reply(control, transformation):
        changed = copy.deepcopy(originals[control])
        transformation(changed, originals)
        raw = protocol.dumps(protocol.batch("responses", [changed]))
        return protocol.read_responses(raw, [control])[0]

    def verify_control(control):
        baseline = protocol.loads(protocol.dumps(originals[control]))
        verify_reply(requests[control], baseline)

    failed = 0
    for mutation in MUTATIONS:
        verify_control(mutation.control)
        expected = f"{mutation.reason}/{mutation.category}"
        try:
            reply = changed_reply(mutation.control, mutation.change)
            verify_reply(requests[mutation.control], reply)
        except Rejected as result:
            actual = f"{result.reason}/{result.category}"
        except protocol.ProtocolError as error:
            actual = f"protocol/{error}"
        else:
            actual = "accepted"
        passed = actual == expected
        failed += not passed
        emit(f"{'PASS' if passed else 'FAIL'} mutation {mutation.id} {mutation.control} expected={expected} actual={actual}")
    emit(f"mutations detected={len(MUTATIONS)-failed}/{len(MUTATIONS)} incorrect_or_surviving={failed}")
    for name, control, _, transformation in ADMISSIBLE:
        verify_control(control)
        verify_reply(requests[control], changed_reply(control, transformation))
        emit(f"PASS admissible {name} {control}")
    if failed:
        raise RuntimeError("mutation expectations differ")
