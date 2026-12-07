"""Exact input semantics, dyadic rounding and rational enclosures of the real oracle."""

import math
from decimal import Decimal
from fractions import Fraction
from functools import lru_cache

from protocol import binary64

MIN_H = Fraction(1, 1024)
MAX_T = 2**53 - 1
MAX_D = 2**32 - 1
UNIT_BUDGET = Fraction(8, 2**52)
GEOMETRY_FLOOR = Fraction(64, 2**52)
CURVES = ("Linear", "EaseInOutSine")


class InvalidInput(ValueError):
    pass


class UnresolvedRounding(ArithmeticError):
    pass


def real(value, low, high):
    number = binary64(value)
    if number is None or not math.isfinite(number) or not low <= number <= high:
        raise InvalidInput("real domain")
    return Fraction(number)


def triple(value, low, high):
    if type(value) is not list or len(value) != 3:
        raise InvalidInput("triple")
    return tuple(real(item, low, high) for item in value)


def tick(value, low, high):
    if type(value) is not Decimal or not low <= value <= high or value != int(value):
        raise InvalidInput("integer tick")
    return int(value)


def semantic_inputs(op, args):
    """Keep external invalid arguments separate from post-evaluation fault data."""
    data = {}
    if op in ("play", "samples", "timedPose"):
        data["D"] = tick(args["D"], 1, MAX_D)
        if op == "samples":
            if type(args["ticks"]) is not list or not args["ticks"]:
                raise InvalidInput("sample list")
            data["ticks"] = tuple(tick(t, 0, MAX_T) for t in args["ticks"])
        else:
            data["t"] = tick(args["t"], 0, MAX_T)
    if op in ("ease", "faultPose", "phasePose", "timedPose"):
        if args["curve"] not in CURVES:
            raise InvalidInput("easing")
        data["curve"] = args["curve"]
        if op != "timedPose":
            data["p"] = real(args["p"], 0, 1)
        if op != "ease":
            data["g"] = real(args["g"], 0, 4)
    if op in ("point", "faultPose", "phasePose", "timedPose"):
        data["h"] = real(args["h"], MIN_H, 1)
    if op == "point":
        data["C"] = triple(args["C"], -5, 5)
        data["v"] = triple(args["v"], -1, 1)
    if op in ("lerp", "vlerp"):
        convert = real if op == "lerp" else triple
        data["a"] = convert(args["a"], -8, 8)
        data["b"] = convert(args["b"], -8, 8)
        data["u"] = real(args["u"], 0, 1)
    return data


def playback(t, D):
    s = t % (2 * D)
    if s < D:
        phase = Fraction(s, D)
        return "outward", phase, phase
    return "return", Fraction(s - D, D), Fraction(2 * D - s, D)


def blend(a, b, u):
    return (1 - u) * a + u * b


def point(C, h, v):
    return tuple(c + h * x for c, x in zip(C, v))


def rn(value):
    """Round a bounded rational to binary64 via integer quotient and tie parity."""
    if not value:
        return 0.0
    numerator, denominator = abs(value.numerator), value.denominator
    exponent = numerator.bit_length() - denominator.bit_length()
    if (Fraction(2) ** exponent) > abs(value):
        exponent -= 1
    quantum = max(exponent - 52, -1074)
    scaled = abs(value) / (Fraction(2) ** quantum)
    units, remainder = divmod(scaled.numerator, scaled.denominator)
    twice = 2 * remainder
    if twice > scaled.denominator or (twice == scaled.denominator and units % 2):
        units += 1
    rounded = math.ldexp(units, quantum)
    return -rounded if rounded and value < 0 else rounded


def ru(value):
    """Return the least binary64 upper bound for the bounded rational."""
    nearest = rn(value)
    if Fraction(nearest) < value:
        return math.nextafter(nearest, math.inf)
    return nearest


def _atan_bounds(inverse, terms):
    total = sum(
        (Fraction((-1)**k, (2*k + 1) * inverse**(2*k + 1)) for k in range(terms)),
        Fraction(),
    )
    adjacent = total + Fraction((-1)**terms, (2*terms + 1) * inverse**(2*terms + 1))
    return min(total, adjacent), max(total, adjacent)


@lru_cache(maxsize=4)
def pi_bounds(terms):
    """Machin's identity, with alternating-series bounds rounded out to a dyadic grid."""
    a_lo, a_hi = _atan_bounds(5, 2 * terms)
    b_lo, b_hi = _atan_bounds(239, terms)
    lo, hi = 16*a_lo - 4*b_hi, 16*a_hi - 4*b_lo
    scale = 1 << (8 * terms)
    return Fraction(math.floor(lo * scale), scale), Fraction(math.ceil(hi * scale), scale)


def _sin_bounds(x, terms):
    total = term = x
    for k in range(1, terms):
        term *= -x*x / ((2*k) * (2*k + 1))
        total += term
    adjacent = total - term*x*x / ((2*terms) * (2*terms + 1))
    return min(total, adjacent), max(total, adjacent)


def sine_bounds(p, terms):
    """Enclose sin²(πp/2), reflecting about 1/2 to keep the argument small."""
    reflected = p > Fraction(1, 2)
    x = (1 - p if reflected else p) / 2
    pi_lo, pi_hi = pi_bounds(terms)
    lo = _sin_bounds(x * pi_lo, terms)[0] ** 2
    hi = _sin_bounds(x * pi_hi, terms)[1] ** 2
    return (1 - hi, 1 - lo) if reflected else (lo, hi)


SINE_ANCHORS = {
    Fraction(0): Fraction(0),
    Fraction(1, 3): Fraction(1, 4),
    Fraction(1, 2): Fraction(1, 2),
    Fraction(2, 3): Fraction(3, 4),
    Fraction(1): Fraction(1),
}


def rounded_eased_affine(p, curve, offset=Fraction(0), scale=Fraction(1)):
    """Round offset + scale*E(p) once, with nonnegative scale."""
    if not scale:
        return rn(offset)
    if curve == "Linear":
        return rn(offset + scale*p)
    if p in SINE_ANCHORS:
        return rn(offset + scale*SINE_ANCHORS[p])
    for terms in (12, 24, 48, 96):
        low, high = sine_bounds(p, terms)
        low_round = rn(offset + scale*low)
        if low_round == rn(offset + scale*high):
            return low_round
    raise UnresolvedRounding(f"interval crosses binary64 rounding boundary at p={p}")


def within(actual, reference, *, unit=False):
    """M-CMP with exact arithmetic on the two represented binary64 values."""
    x, y = Fraction(actual), Fraction(reference)
    budget = UNIT_BUDGET
    if not unit:
        budget = GEOMETRY_FLOOR + UNIT_BUDGET * max(abs(x), abs(y))
    return abs(x - y) <= budget
