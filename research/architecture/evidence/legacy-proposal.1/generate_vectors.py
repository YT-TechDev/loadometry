"""Generate reference fixtures (Python standard library). Output JSON on stdout."""
import itertools
import json
import math
from decimal import Decimal, localcontext
from fractions import Fraction as F

SPEC = "LM-MATH-0.1-proposal.1"
MAX_T = 2**53 - 1
MAX_D = 2**32 - 1
PI = Decimal("3.141592653589793238462643383279502884197169399375105820974944592307816406286208998628034825342117068")
SIGNS = list(itertools.product((-1, 1), repeat=3))
nan = {"number": "NaN"}
inf = {"number": "+Infinity"}
ninf = {"number": "-Infinity"}
vectors = []


def encode(x):
    if isinstance(x, F):
        return float(x) or 0.0
    if isinstance(x, list):
        return [encode(v) for v in x]
    if isinstance(x, dict):
        return {k: encode(v) for k, v in x.items()}
    return x


def add(name, op, refs, inputs, profile, *, value=None, reject=None):
    record = {"id": name, "op": op, "requirements": refs.split(), "inputs": inputs,
              "comparison": profile}
    record["reject" if reject else "expected"] = reject or encode(value)
    vectors.append(record)


def sine(p):
    """Cosine Taylor series at reflected input; 96 decimal digits for fixture values."""
    p = F(p)
    if p in (0, F(1, 2), 1):
        return p
    if p > F(1, 2):
        return 1 - sine(1 - p)
    with localcontext() as ctx:
        ctx.prec = 96
        z = PI * Decimal(p.numerator) / Decimal(p.denominator)
        term = total = Decimal(1)
        for k in range(1, 150):
            term *= -z*z / ((2*k-1)*(2*k))
            total += term
            if abs(term) < Decimal("1e-91"):
                break
        return F((1-total)/2)


def mapped(t, D):
    s = t % (2*D)
    back = s >= D
    return {"direction": "return" if back else "outward", "q": F(s % D, D),
            "p": F(min(s, 2*D-s), D)}


def key(signs):
    return "".join("+" if s == 1 else "-" for s in signs)


def pose(p, curve, h, g):
    u = sine(p) if curve == "EaseInOutSine" else F(p)
    radius = F(h) + F(g)*u
    return {"halfEdge": F(h), "centers": {key(signs): [s*radius for s in signs]
                                           for signs in SIGNS}}


def bad(name, op, args, refs="M-DOM M-FAIL"):
    add(name, op, refs, args, "rejection", reject="invalid-input")


for label, D, t in [
    ("initial", 4, 0), ("interior", 4, 1), ("turn-left", 4, 3), ("turn", 4, 4),
    ("turn-right", 4, 5), ("cycle-left", 4, 7), ("cycle", 4, 8), ("cycle-right", 4, 9),
    ("later-turn", 4, 20), ("last-tick", 3, MAX_T), ("unit-duration", 1, MAX_T),
    ("max-duration", MAX_D, MAX_T), ("wide-turn-left", MAX_D, MAX_D-1),
    ("wide-turn-right", MAX_D, MAX_D+1), ("last-even", 1, MAX_T-1),
    ("negative-zero-time", 3, -0.0),
]:
    add("play-"+label, "play", "M-TIME M-PLAY M-CMP", {"t": t, "D": D},
        "play", value=mapped(int(t), D))

for label, ticks in [("repeat-seek", [13, 13, 3, 21, 0, 13]),
                     ("dense", [0, 1, 2, 3, 4, 9, 13]), ("sparse", [0, 9, 13])]:
    add("samples-"+label, "samples", "M-TIME M-PLAY M-EVAL", {"ticks": ticks, "D": 7},
        "samples", value=[mapped(t, 7) for t in ticks])

for label, t, D in [("zero-duration", 0, 0), ("negative-duration", 1, -1),
                    ("fraction-duration", 0, .5), ("negative-time", -1, 2),
                    ("fraction-time", .25, 2), ("time-over", 2**53, 1),
                    ("duration-over", 0, 2**32), ("nan-time", nan, 4),
                    ("inf-time", inf, 2), ("inf-duration", 2, ninf), ("bool-time", True, 4)]:
    bad("play-"+label, "play", {"t": t, "D": D}, "M-TIME M-FAIL")

for curve in ["Linear", "EaseInOutSine"]:
    for i, p in enumerate([0, .125, .25, .5, .75, .875, 1, math.nextafter(1, 0)]):
        exact = curve == "Linear" or p in [0, .5, 1]
        add(f"ease-{curve}-{i}", "ease", "M-EASE M-CMP", {"curve": curve, "p": p},
            "exact" if exact else "unit", value=sine(p) if curve != "Linear" else F(p))
for label, p in [("negative", -0.01), ("over", math.nextafter(1, 2)), ("nan", nan)]:
    bad("ease-"+label, "ease", {"curve": "Linear", "p": p}, "M-EASE M-FAIL")
bad("ease-unknown", "ease", {"curve": "spring", "p": 0}, "M-EASE M-FAIL")

tiny = math.ulp(0.0)
for name, a, b, u in [
    ("left", -8, 8, 0), ("right", 8, tiny, 1), ("mid", -8, 8, .5),
    ("interior", -3, 5, .25), ("equal", -4, -4, .73), ("descending", 6, -8, .9),
    ("crossing", -8, 8, math.nextafter(.5, 1)), ("near-end", 8, tiny, math.nextafter(1, 0)),
    ("subnormal-left", tiny, 8, 0), ("underflow", 0, tiny, .25),
    ("minus-zero", -0.0, 8, 0), ("adjacent", math.nextafter(8, 0), 8, .61),
]:
    value = (1-F(u))*F(a) + F(u)*F(b)
    add("lerp-"+name, "lerp", "M-NUM M-LERP M-CMP", dict(a=a, b=b, u=u),
        "exact" if u in (0, 1) or a == b else "coord", value=value)

for label, a, b, u in [("outside", -8, 8, 1.25), ("infinite-unused", 1, inf, 0),
                        ("overflow-pair", -1.7976931348623157e308, 1.7976931348623157e308, .5),
                        ("invalid-end", -8.01, 0, 1)]:
    bad("lerp-"+label, "lerp", dict(a=a, b=b, u=u), "M-DOM M-LERP M-FAIL")
a, b = [-8, 4, -1], [8, 4, 3]
for u in [0, .25, 1]:
    add("vector-"+str(u), "vlerp", "M-LERP M-NUM", dict(a=a, b=b, u=u),
        "exact" if u in (0, 1) else "coord", value=[F(x)+(y-x)*F(u) for x,y in zip(a,b)])
bad("vector-partial", "vlerp", dict(a=a, b=[3,nan,1], u=0), "M-LERP M-FAIL")

for name, h, C, v in [
    ("identity", 1, [0,0,0], [.25,-1,1]), ("translate", 1, [-3,2,.25], [1,-1,0]),
    ("scale", .25, [0,0,0], [1,-1,.5]), ("scale-then-translate", .5, [2,-1,3], [-1,1,.5]),
    ("center", .5, [1.125,-2,5], [0,0,0]), ("outer-face", 1, [5,-5,5], [1,-1,1]),
    ("min-scale", 2**-10, [0,0,0], [1,-1,1]),
]:
    add("point-"+name, "point", "M-SPACE M-POINT M-CMP", dict(h=h,C=C,v=v),
        "exact" if name in ("identity","center") else "coord", value=[F(c)+F(h)*F(x) for c,x in zip(C,v)])
for name, h, C, v in [
    ("zero-edge",0,[0]*3,[0]*3), ("negative-scale",-1,[0]*3,[0]*3),
    ("small-edge",2**-11,[0]*3,[0]*3), ("oversize",1.01,[0]*3,[0]*3),
    ("bad-center",.5,[6,0,0],[0]*3), ("outside-cube",1,[0]*3,[1,2,1]),
    ("bad-shape",1,[0,1],[0]*3),
]:
    bad("point-"+name, "point", dict(h=h,C=C,v=v), "M-DOM M-POINT M-FAIL")

for name, p, h, g, curve in [
    ("assembled",0,.5,.75,"EaseInOutSine"), ("split",1,.5,.75,"EaseInOutSine"),
    ("quarter",.25,.5,.75,"EaseInOutSine"), ("static",.31,2**-10,0,"Linear"),
    ("max-span",1,1,4,"Linear"),
]:
    add("pose-"+name, "phasePose", "M-PHASE M-EASE M-LERP M-POSE M-EVAL", dict(p=p,h=h,g=g,curve=curve),
        "pose", value=pose(p,curve,h,g))
for name, t in [("outward",750000),("return",2250000),("turn",1500000),("cycle",3000000),
                ("large", MAX_T)]:
    arg=dict(t=t,D=1500000,h=.5,g=.75,curve="EaseInOutSine")
    p=mapped(t,arg["D"])["p"]
    add("timed-"+name,"timedPose","M-TIME M-PLAY M-EASE M-LERP M-POSE M-EVAL",arg,
        "pose",value=pose(p,arg["curve"],arg["h"],arg["g"]))
for name, patch in [("gap-negative",{"g":-.125}),("gap-too-large",{"g":4.01}),
                    ("phase-invalid",{"p":inf}),("edge-nan",{"h":nan})]:
    bad("pose-"+name,"phasePose",dict({"p":0,"h":.5,"g":1,"curve":"Linear"},**patch),
        "M-DOM M-PHASE M-POSE M-FAIL")
bad("timed-degenerate", "timedPose", dict(t=0,D=4,h=0,g=0,curve="Linear"), "M-EVAL M-FAIL")
for field, replacement in [("center-x",inf), ("center-y",6), ("halfEdge",0), ("missing-identity","+++")]:
    add("fault-"+field, "faultPose", "M-FAIL M-EVAL M-POSE",
        dict(p=0,h=.5,g=1,curve="Linear",fault=field,replacement=replacement),
        "rejection",reject="internal-invariant")

corpus = {
    "schemaVersion": 1, "specification": SPEC,
    "units": {"time":"integer microseconds", "geometry":"model-local dimensionless units",
              "axes":"right-handed, +X right, +Y up, +Z toward reference observer"},
    "schema": {
        "record":"id (unique string), op, requirements (nonempty ID array), inputs (object), comparison (profile), exactly one of expected or reject. Array order is sample order. Object member order is immaterial.",
        "numbers":"Numbers denote nearest-even binary64 or exact integer ticks. Tagged input objects with sole member number name NaN, +Infinity or -Infinity. A successful expected zero denotes positive zero.",
        "operations":{"play":"t,D -> {direction,q,p}", "samples":"ticks[],D -> play result per tick",
            "ease":"p,curve -> eased unit parameter", "lerp":"a,b,u -> scalar", "vlerp":"a[3],b[3],u -> triple",
            "point":"h,C[3],v[3] -> C+h*v", "phasePose":"p,h,g,curve -> {halfEdge,centers}",
            "timedPose":"t,D,h,g,curve -> same pose; play supplies p",
            "faultPose":"Test-only injection after valid phasePose. Replace the x or y component at +++ or halfEdge, or remove the named identity, as specified by fault and replacement. Require failure and no successful pose."},
        "centers":"Map from an XYZ sign word (for example +-+) to its center triple. Serialize in any order.",
        "oracle":"Exact fractions of input binary64 values and integer remainders. Sine uses a reflected 96-decimal-digit cosine series for these fixtures. Round the ideal final quantity to binary64 for interchange.",
        "comparison":"Compare each field with its named profile and always check all exact domain, hull, identity, finiteness and +0 requirements in M-CMP. No error allowance across rejection outcomes."
    },
    "rules":{
        "exact":{"kind":"numeric equality or exact discrete identity"},
        "unit":{"kind":"abs","absolute":8*2**-52},
        "coord":{"kind":"absPlusRelativeMax","absolute":64*2**-52,"relative":8*2**-52},
        "play":{"direction":"exact","q,p":"unit; endpoints exact"},
        "samples":{"items":"play"},
        "pose":{"halfEdge":"exact","sign keys":"exact","centers":"coord; assembled centers exact"},
        "rejection":{"kind":"category exact, no output"}
    },
    "vectors":vectors}
print(json.dumps(corpus, indent=2, allow_nan=False))
