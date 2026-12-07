"""Standalone binary64 positive control. For conformance tests only."""

import math
import sys
from decimal import Decimal
from itertools import product

from protocol import MAX_BYTES, ProtocolError, batch, binary64, dumps, read_requests

OCTANTS = ["".join(word) for word in product("+-", repeat=3)]


class Failure(Exception):
    pass


def needs_input(condition):
    if not condition:
        raise Failure("invalid-input")


def finite_in(raw, lower, upper):
    x = binary64(raw)
    needs_input(x is not None and lower <= x <= upper)
    return x


def ticks(raw, maximum, minimum=0):
    needs_input(type(raw) is Decimal and minimum <= raw <= maximum
                and raw == raw.to_integral_value())
    return int(raw)


def vec(raw, limit):
    needs_input(type(raw) is list and len(raw) == 3)
    return [finite_in(x, -limit, limit) for x in raw]


def positive_zero(x):
    return 0.0 if x == 0 else x


def blend(a, b, u):
    if u == 0 or a == b:
        return positive_zero(a)
    if u == 1:
        return positive_zero(b)
    x = a + (b - a)*u
    if not math.isfinite(x):
        raise Failure("internal-invariant")
    return positive_zero(max(min(a, b), min(max(a, b), x)))


def play(t, D):
    leg, r = divmod(t, D)
    if leg & 1:
        return {"direction": "return", "q": r / D, "p": (D - r) / D}
    progress = r / D
    return {"direction": "outward", "q": progress, "p": progress}


def ease(p, curve):
    needs_input(curve in ("Linear", "EaseInOutSine"))
    if curve == "Linear" or p in (0, 0.5, 1):
        return positive_zero(p)
    return (1 - math.cos(math.pi * p)) * 0.5


def cubes(h, radius):
    return [{"sign": sign, "halfEdge": h,
             "center": [radius if ch == "+" else -radius for ch in sign]}
            for sign in OCTANTS]


def checked_injection(payload, h, cap, p, g):
    """Exercise the success guard on an injected value in test-only faultPose."""
    if type(payload) is not list or len(payload) != len(OCTANTS):
        raise Failure("internal-invariant")
    observed = {}
    for cube in payload:
        if type(cube) is not dict or cube.keys() != {"sign", "halfEdge", "center"}:
            raise Failure("internal-invariant")
        identity = cube["sign"]
        if (type(identity) is not str or identity not in OCTANTS or identity in observed
                or binary64(cube["halfEdge"]) != h):
            raise Failure("internal-invariant")
        center = cube["center"]
        if type(center) is not list or len(center) != 3:
            raise Failure("internal-invariant")
        observed[identity] = [binary64(component) for component in center]

    radius = observed["+++"][0]
    if radius is None or not h <= radius <= cap or (p == 1 and radius != cap):
        raise Failure("internal-invariant")
    if (p == 0 or g == 0) and radius != h:
        raise Failure("internal-invariant")
    guarded = cubes(h, radius)
    if any(cube["center"] != observed[cube["sign"]] for cube in guarded):
        raise Failure("internal-invariant")
    return guarded


def evaluate(op, arg):
    if op in ("play", "samples", "timedPose"):
        D = ticks(arg["D"], 2**32 - 1, 1)
        if op == "samples":
            sequence = arg["ticks"]
            needs_input(type(sequence) is list and len(sequence) > 0)
            sequence = [ticks(t, 2**53 - 1) for t in sequence]
            return [play(t, D) for t in sequence]
        state = play(ticks(arg["t"], 2**53 - 1), D)
        if op == "play":
            return state
    if op in ("lerp", "vlerp"):
        u = finite_in(arg["u"], 0, 1)
        if op == "lerp":
            return blend(finite_in(arg["a"], -8, 8), finite_in(arg["b"], -8, 8), u)
        a, b = vec(arg["a"], 8), vec(arg["b"], 8)
        return [blend(start, end, u) for start, end in zip(a, b)]
    if op == "point":
        h = finite_in(arg["h"], 2**-10, 1)
        center, local = vec(arg["C"], 5), vec(arg["v"], 1)
        return [positive_zero(c + h*v) for c, v in zip(center, local)]

    p = state["p"] if op == "timedPose" else finite_in(arg["p"], 0, 1)
    if op == "ease":
        return ease(p, arg["curve"])
    h, g = finite_in(arg["h"], 2**-10, 1), finite_in(arg["g"], 0, 4)
    u = ease(p, arg["curve"])
    cap = h + g
    if op == "faultPose":
        return checked_injection(arg["injectedPose"], h, cap, p, g)
    radius = h + g*u
    if not math.isfinite(radius):
        raise Failure("internal-invariant")
    return cubes(h, max(h, min(cap, radius)))


def main():
    try:
        requests = read_requests(sys.stdin.buffer.read(MAX_BYTES + 1))
    except ProtocolError as error:
        print(error, file=sys.stderr)
        return 2
    responses = []
    for request in requests:
        response = {"id": request["id"]}
        try:
            result = evaluate(request["op"], request["args"])
        except Failure as error:
            response.update(status="failure", category=str(error))
        else:
            response.update(status="success", value=result)
        responses.append(response)
    sys.stdout.buffer.write(dumps(batch("responses", responses)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
