"""Read-only fixture qualification. Run with Python 3.10+ from any directory."""
import hashlib
import itertools
import json
import math
import pathlib
import re
import struct
import subprocess
import sys
from collections import Counter

ROOT = pathlib.Path(__file__).resolve().parent
SPEC = (ROOT / "mathematical-motion-semantics.md").read_text()
RAW = (ROOT / "mathematical-test-vectors.json").read_bytes()


def demand(ok, msg):
    if not ok:
        raise AssertionError(msg)


def strict_object(pairs):
    demand(len(pairs) == len(dict(pairs)), "duplicate JSON key")
    return dict(pairs)


def illegal(token):
    raise ValueError("non-JSON token: " + token)


class Failure(Exception):
    pass


def valid(ok):
    if not ok:
        raise Failure("invalid-input")


def real(x, lo, hi):
    valid(type(x) in (float, int) and math.isfinite(x) and lo <= x <= hi)
    return float(x) or 0.0


def tick(x, lo, hi):
    x = real(x, lo, hi)
    valid(x.is_integer())
    return int(x)


def triple(x, lo, hi):
    valid(type(x) is list and len(x) == 3)
    return [real(v, lo, hi) for v in x]


def playback(t, D):
    t, D = tick(t, 0, 9007199254740991), tick(D, 1, 4294967295)
    legs, rem = divmod(t, D)
    q = rem / D
    back = legs % 2 == 1
    return dict(q=q, p=(D-rem)/D if back else q, direction="return" if back else "outward")


def eased(name, p):
    p = real(p, 0, 1)
    valid(name in ("Linear", "EaseInOutSine"))
    if name == "Linear" or p in (0, .5, 1):
        return p
    return math.sin(math.pi*p/2)**2


def blend(a, b, u):
    a, b, u = real(a, -8, 8), real(b, -8, 8), real(u, 0, 1)
    if a == b or u == 0:
        return a
    if u == 1:
        return b
    # Weighted binary64 sum, unlike the exact fraction oracle.
    return min(max(a,b), max(min(a,b), (1-u)*a + u*b)) or 0.0


def decoded(x):
    if type(x) is dict and set(x) == {"number"}:
        return {"NaN": math.nan, "+Infinity": math.inf, "-Infinity": -math.inf}[x["number"]]
    if type(x) is dict:
        return {k:decoded(v) for k,v in x.items()}
    if type(x) is list:
        return [decoded(v) for v in x]
    return x


def evaluate(op, arg):
    if op == "play":
        return playback(**arg)
    if op == "samples":
        return [playback(t, arg["D"]) for t in arg["ticks"]]
    if op == "ease":
        return eased(arg["curve"], arg["p"])
    if op == "lerp":
        return blend(**arg)
    if op == "vlerp":
        a, b = [triple(arg[k], -8, 8) for k in ("a","b")]
        return [blend(x,y,arg["u"]) for x,y in zip(a,b)]
    h = real(arg["h"], 2**-10, 1)
    if op == "point":
        C, v = triple(arg["C"], -5,5), triple(arg["v"], -1,1)
        return [(c+h*x) or 0.0 for c,x in zip(C,v)]
    g = real(arg["g"], 0, 4)
    p = playback(arg["t"],arg["D"])["p"] if op == "timedPose" else arg["p"]
    u = eased(arg["curve"], p)
    # The alternative radius evaluates endpoints directly by weighted interpolation.
    radius = blend(h, h+g, u)
    centers = {}
    for i in range(8):
        word = "".join("+" if i & bit else "-" for bit in (4,2,1))
        centers[word] = [radius if s == "+" else -radius for s in word]
    candidate = {"centers":centers, "halfEdge":h}
    if op == "faultPose":
        fault, val = arg["fault"], arg["replacement"]
        if fault == "missing-identity":
            del centers[val]
        elif fault == "halfEdge":
            candidate["halfEdge"] = val
        else:
            centers["+++"][{"center-x":0, "center-y":1}[fault]] = val
    if (candidate["halfEdge"] != h or len(centers) != 8 or
            any(not math.isfinite(x) or abs(x)>5 for v in centers.values() for x in v)):
        raise Failure("internal-invariant")
    return candidate


def compare_scalar(x, y, profile):
    demand(type(y) in (int,float) and math.isfinite(y) and math.isfinite(x), "finite result")
    demand(all(n != 0 or math.copysign(1,n)>0 for n in (x,y)), "signed zero")
    if profile == "exact":
        demand(x == y, "exact")
    elif profile == "unit":
        demand(0 <= x <= 1 and 0 <= y <= 1 and abs(x-y)<=8*2**-52, "unit")
    else:
        demand(profile == "coord", "unknown comparison")
        demand(abs(x-y) <= (64+8*max(abs(x),abs(y)))*2**-52, "coordinate")


def compare(x,y,profile,arg):
    if profile == "play":
        demand(set(x)==set(y)=={"q","p","direction"} and x["direction"]==y["direction"], "leg")
        for k in ("q","p"):
            compare_scalar(x[k],y[k],"exact" if x[k] in (0,1) else "unit")
    elif profile == "samples":
        demand(len(x)==len(y)==len(arg["ticks"]), "sample count")
        for a,b in zip(x,y):
            compare(a,b,"play",arg)
    elif profile == "pose":
        demand(set(x)==set(y)=={"halfEdge","centers"}, "pose shape")
        compare_scalar(x["halfEdge"],y["halfEdge"],"exact")
        demand(set(x["centers"])==set(y["centers"]), "identities")
        p=arg.get("p")
        if "t" in arg:
            p=playback(arg["t"],arg["D"])["p"]
        for k, val in y["centers"].items():
            demand(len(val)==3 and all(abs(c)<=5 for c in val), "center range")
            compare(x["centers"][k],val,"exact" if p==0 or arg["g"]==0 else "coord",arg)
    elif isinstance(x,list):
        demand(type(y) is list and len(x)==len(y)==3, "triple")
        for a,b in zip(x,y):
            compare_scalar(a,b,profile)
    else:
        compare_scalar(x,y,profile)


def profile_for(op,a):
    if op in ("samples","play"):
        return op
    if op in ("phasePose","timedPose"):
        return "pose"
    if op == "ease":
        return "exact" if a["curve"]=="Linear" or a["p"] in (0,.5,1) else "unit"
    if op in ("vlerp","lerp"):
        return "exact" if a["u"] in (0,1) or a["a"]==a["b"] else "coord"
    return "exact" if a["v"]==[0,0,0] or (a["C"]==[0,0,0] and a["h"]==1) else "coord"


def main():
    corpus=json.loads(RAW, object_pairs_hook=strict_object, parse_constant=illegal)
    demand(corpus["schemaVersion"]==1 and corpus["specification"]=="LM-MATH-0.1-proposal.1"
           and corpus["specification"] in SPEC, "spec identity")
    req=set(re.findall(r'^\*\*(M-[A-Z]+)\.\*\*',SPEC,re.M))
    rules=corpus["rules"]
    demand(set(rules)=={"exact","unit","coord","pose","play","samples","rejection"}, "profiles")
    demand(rules["unit"]=={"kind":"abs","absolute":8*2**-52} and
           rules["coord"]=={"kind":"absPlusRelativeMax","absolute":64*2**-52,"relative":8*2**-52},
           "numerical rules")
    signatures={"play":"t D","samples":"ticks D","ease":"p curve","lerp":"a b u","vlerp":"a b u",
                "point":"h C v","phasePose":"p h g curve","timedPose":"t D h g curve",
                "faultPose":"p h g curve fault replacement"}
    demand(set(signatures)==set(corpus["schema"]["operations"]), "operations")
    used, seen, by_id = set(), set(), {}
    results, ops = Counter(),Counter()
    for v in corpus["vectors"]:
        name,op,a,profile=v["id"],v["op"],decoded(v["inputs"]),v["comparison"]
        try:
            rejection="reject" in v
            demand(set(v)=={"id","op","inputs","comparison","requirements","reject" if rejection else "expected"},
                   "fields")
            demand(isinstance(name,str) and name and name not in seen and profile in rules,"id/profile")
            seen.add(name)
            demand(v["requirements"] and set(v["requirements"])<=req, "references")
            used.update(v["requirements"])
            demand(set(a)==set(signatures[op].split()), "operation inputs")
            ops[op]+=1
            try:
                actual=evaluate(op,a)
            except Failure as err:
                demand(rejection and profile=="rejection" and str(err)==v["reject"],"rejection category")
                results[str(err)]+=1
                continue
            demand(not rejection and profile_for(op,a)==profile,"success/profile")
            y=v["expected"]
            compare(actual,y,profile,a)
            if op in ("vlerp","lerp"):
                triples=zip(a["a"],a["b"],y) if op=="vlerp" else [(a["a"],a["b"],y)]
                for l,r,val in triples:
                    demand(min(l,r)<=val<=max(l,r),"output hull")
                    if l==r:
                        compare_scalar(l,val,"exact")
            by_id[name]=y
            results["success"]+=1
        except Exception as err:
            raise AssertionError(f"{name}: {err}") from err
    demand(used==req,"requirement coverage")
    for boundary in ("turn","cycle"):
        L,mid,R=[by_id["play-"+boundary+s] for s in ("-left","","-right")]
        demand(L["p"]==R["p"] and mid["p"] in (0,1) and L["direction"]!=R["direction"],"boundary")
    for curve in ("Linear","EaseInOutSine"):
        vals=[by_id[f"ease-{curve}-{i}"] for i in range(7)]
        demand(vals==sorted(vals),"monotonic samples")
        demand(all(abs(x+y-1)<=8*2**-52 for x,y in zip(vals,reversed(vals))),"symmetry")
    demand(by_id["samples-repeat-seek"][0]==by_id["samples-repeat-seek"][1]
           ==by_id["samples-repeat-seek"][-1]==by_id["samples-dense"][-1]==by_id["samples-sparse"][-1],
           "sample history")
    demand(by_id["timed-outward"]==by_id["timed-return"],"retraced pose")
    demand(by_id["play-last-tick"]["p"]==1/3,"long-time known answer")
    demand(by_id["timed-outward"]["centers"]["+-+"]==[.875,-.875,.875],"worked center")
    demand(req and set(ops)==set(signatures), "coverage")
    # Closed-form anchors and precision counterexamples use no fixture generator.
    quarter = (2-math.sqrt(2))/4
    compare_scalar(quarter, by_id["ease-EaseInOutSine-2"], "unit")
    demand(1-abs(1-((9007199254740991/3) % 2)) == .5, "quotient-first counterexample")
    demand(struct.unpack("!f", struct.pack("!f", 1+2**-30))[0] == 1, "renderer narrowing")
    demand(blend(8, math.ulp(0.0), 1) == math.ulp(0.0)
           and 8+(math.ulp(0.0)-8) == 0, "endpoint cancellation")
    regenerated=subprocess.check_output([sys.executable,str(ROOT/"generate_vectors.py")])
    demand(regenerated==RAW,"byte-for-byte regeneration")
    print("PASS", len(seen),"vectors;",len(req),"requirement IDs;",dict(results))
    print(dict(sorted(ops.items())))
    print("Regenerated SHA-256", hashlib.sha256(RAW).hexdigest())


if __name__=="__main__":
    main()
