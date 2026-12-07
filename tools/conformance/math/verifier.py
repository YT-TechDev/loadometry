"""Verify returned values, with hard predicates ahead of M-CMP distances."""

from collections import defaultdict
import itertools
import math

import oracle
from protocol import binary64

SIGNS = frozenset("".join(signs) for signs in itertools.product("-+", repeat=3))


class Rejected(ValueError):
    """A well-framed candidate response that violates the mathematical contract."""

    def __init__(self, reason, category="internal-invariant"):
        super().__init__(reason)
        self.reason = reason
        self.category = category


class HistoryMismatch(ValueError):
    """Individually conforming responses vary too much for the same input."""


def require(condition, reason):
    if not condition:
        raise Rejected(reason)


def fields(value, names):
    require(type(value) is dict and value.keys() == set(names.split()), "hard/output-shape")


def number(value):
    actual = binary64(value)
    require(actual is not None, "hard/output-type")
    require(math.isfinite(actual), "hard/nonfinite")
    require(actual != 0 or math.copysign(1, actual) == 1, "hard/negative-zero")
    return actual


def triple(value):
    require(type(value) is list and len(value) == 3, "hard/output-shape")
    return tuple(number(item) for item in value)


def unit(value):
    actual = number(value)
    require(0 <= actual <= 1, "hard/unit-domain")
    return actual


def phase(data):
    if "t" in data:
        return oracle.playback(data["t"], data["D"])[2]
    return data["p"]


def pose(value, p, h, g):
    """The checked values imply exact symmetry, octant containment and disjoint interiors."""
    require(type(value) is list, "hard/output-shape")
    require(len(value) == 8, "hard/pose-count")
    seen = set()
    magnitude = None
    for cube in value:
        fields(cube, "sign halfEdge center")
        sign = cube["sign"]
        require(type(sign) is str and sign in SIGNS, "hard/pose-identity")
        require(sign not in seen, "hard/pose-duplicate")
        seen.add(sign)
        require(number(cube["halfEdge"]) == h, "hard/pose-half-edge")
        center = triple(cube["center"])
        for axis, coordinate in zip(sign, center):
            require(-5 <= coordinate <= 5, "hard/coordinate-domain")
            require(coordinate > 0 if axis == "+" else coordinate < 0, "hard/pose-sign")
            if magnitude is None:
                magnitude = abs(coordinate)
            require(abs(coordinate) == magnitude, "hard/pose-common")
    maximum = oracle.rn(h + g)
    require(magnitude >= h, "hard/pose-lower")
    require(magnitude <= maximum, "hard/pose-upper")
    if p == 0 or g == 0:
        require(magnitude == h, "hard/pose-rest")
    if p == 1:
        require(magnitude == maximum, "hard/pose-turn")
    return magnitude


def expectation(request):
    """Determine the required outcome without inspecting a candidate response."""
    op, args = request["op"], request["args"]
    try:
        data = oracle.semantic_inputs(op, args)
    except oracle.InvalidInput:
        return "invalid-input", None, None
    injected = None
    if op == "faultPose":
        try:
            injected = pose(args["injectedPose"], data["p"], data["h"], data["g"])
        except Rejected:
            return "internal-invariant", data, None
    return "success", data, injected


def hard_play(value, t, D):
    fields(value, "direction q p")
    direction, q, p = oracle.playback(t, D)
    require(value["direction"] == direction, "hard/play-direction")
    actual = unit(value["q"]), unit(value["p"])
    for observed, ideal in zip(actual, (q, p)):
        if ideal in (0, 1):
            require(observed == ideal, "hard/play-exact")
    return list(zip(actual, (q, p)))


def approximately(observed, expected, *, dimensionless=False):
    code = "compare/unit" if dimensionless else "compare/coordinate"
    require(oracle.within(observed, expected, unit=dimensionless), code)


def verify_reply(request, response):
    outcome, data, injected = expectation(request)
    if outcome != "success":
        if response["status"] == "success":
            raise Rejected("hard/failure-required", outcome)
        if response["category"] != outcome:
            raise Rejected("hard/failure-category", outcome)
        return outcome

    if response["status"] != "success":
        raise Rejected("hard/unexpected-failure")
    op, value = request["op"], response["value"]
    if op in ("play", "samples"):
        if op == "play":
            comparisons = hard_play(value, data["t"], data["D"])
        else:
            ticks = data["ticks"]
            require(type(value) is list and len(value) == len(ticks), "hard/sample-shape")
            comparisons = []
            for play, tick in zip(value, ticks):
                comparisons.extend(hard_play(play, tick, data["D"]))
        for actual, reference in comparisons:
            if reference not in (0, 1):
                approximately(actual, oracle.rn(reference), dimensionless=True)
    elif op == "ease":
        actual, p = unit(value), data["p"]
        curve = data["curve"]
        if curve == "Linear" or p in (0, 0.5, 1):
            require(actual == p, "hard/ease-exact")
        else:
            approximately(actual, oracle.rounded_eased_affine(p, curve), dimensionless=True)
    elif op in ("lerp", "vlerp"):
        a, b, u = data["a"], data["b"], data["u"]
        components = ([(a, b, number(value))] if op == "lerp"
                      else list(zip(a, b, triple(value))))
        approximate_components = []
        for start, end, actual in components:
            if u in (0, 1) or start == end:
                require(actual == (end if u == 1 else start), "hard/lerp-exact")
            else:
                require(min(start, end) <= actual <= max(start, end), "hard/lerp-hull")
                approximate_components.append((start, end, actual))
        for start, end, actual in approximate_components:
            approximately(actual, oracle.rn(oracle.blend(start, end, u)))
    elif op == "point":
        center, h, local = data["C"], data["h"], data["v"]
        actual = triple(value)
        require(all(-6 <= x <= 6 for x in actual), "hard/point-domain")
        if all(x == 0 for x in local):
            require(actual == center, "hard/point-exact")
        elif h == 1 and all(c == 0 for c in center):
            require(actual == local, "hard/point-exact")
        else:
            for observed, ideal in zip(actual, oracle.point(center, h, local)):
                approximately(observed, oracle.rn(ideal))
    else:
        p, h, g = phase(data), data["h"], data["g"]
        actual = pose(value, p, h, g)
        if op == "faultPose":
            require(actual == injected, "hard/fault-substitution")
        elif p not in (0, 1) and g:
            reference = oracle.rounded_eased_affine(p, data["curve"], h, g)
            approximately(actual, reference)
    return outcome


def _history_components(op, value):
    if op == "play":
        return number(value["q"]), number(value["p"])
    if op in ("phasePose", "timedPose"):
        # The exact pose guard fixes all signs and half-edges and gives every
        # coordinate the same absolute value. The +++ X coordinate suffices.
        return (number(next(cube["center"][0] for cube in value if cube["sign"] == "+++")),)
    if op in ("point", "vlerp"):
        return triple(value)
    return (number(value),)


def check_history(verified):
    """Compare observations after all their individual conformance checks."""
    groups = defaultdict(list)
    for request, inputs, value in verified:
        op, identifier = request["op"], request["id"]
        if op == "samples":
            for index, (tick, state) in enumerate(zip(inputs["ticks"], value)):
                groups["play", (tick, inputs["D"])].append((f"{identifier}[{index}]", state))
        elif op == "play":
            groups[op, (inputs["t"], inputs["D"])].append((identifier, value))
        elif op != "faultPose":  # The exact injection check already fixes the entire result.
            groups[op, tuple(sorted(inputs.items()))].append((identifier, value))

    repeated = 0
    for (op, _), observations in groups.items():
        if len(observations) < 2:
            continue
        repeated += 1
        # Each exact output field was checked against the same normalized input.
        # For the numeric budgets the smallest and largest represented values
        # have the greatest excess over budget among all pairs (see README).
        dimensionless = op in ("play", "ease")
        reason = "unit" if dimensionless else "coordinate"
        ids, values = zip(*observations)
        for component, column in enumerate(zip(*(_history_components(op, value) for value in values))):
            labelled = list(zip(column, ids))
            low, low_id = min(labelled)
            high, high_id = max(labelled)
            if not oracle.within(low, high, unit=dimensionless):
                raise HistoryMismatch(f"{reason} op={op} component={component}"
                                      f" low={low_id}:{low.hex()} high={high_id}:{high.hex()}")
    return repeated
