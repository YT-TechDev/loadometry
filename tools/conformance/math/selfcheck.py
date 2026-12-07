"""Reproduce bounded Phase 3A author evidence on the pinned inputs."""

import copy
import hashlib
import json
import math
import re
import shutil
import struct
import sys
import tempfile
from collections import Counter
from fractions import Fraction as F
from itertools import combinations
from pathlib import Path
from unittest.mock import patch

import corpus
import mutations
import oracle
import protocol
import verifier

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
ARCHITECTURE = ROOT / "docs/architecture"
LEGACY = ARCHITECTURE / "evidence/legacy-proposal.1"
INSTALLED_SPEC = "c9a9d6d505a2413c1b604e34c34524d85cf1435bec4e08b78f8803f9dc33e89f"
AUDITED_SOURCE = "efa7fa6dc422287d899d5833ddbcebf7f32117b467f30baa69a6dd259be7539b"
LEGACY_HASHES = {
    "ADR-0003-numerical-precision-and-mathematical-conventions.md": "adbc7751b60adeba1e7f23fc13d4c066769f2d58098f46651b5df011f7a6d6db",
    "ADR-0004-time-playback-and-easing-semantics.md": "36a9e8d9e1a1efa476620f43955dda5e26a8531ed1a28820d640d68b57cde294",
    "README.md": "d5970c442bbd0a4feadcde7dd87f46034f6fd5cb2d911807558bf8f525e0bb24",
    "generate_vectors.py": "58902ac92a349cb026c07933e38b8b21b09820055c3c719f2e7c8186ecb5998e",
    "mathematical-motion-semantics.md": "77a605ad0abc1c13c79a39877eba25711d92337a322fa948a17f97a3c9a7d8f5",
    "mathematical-test-vectors.json": "cd6b9f53c442a5b0a8d63508de758130a44439e7b42f060f055a75f5aa5aa8ad",
    "summary.md": "c4ab7dbcbd3f303e0207a9365f756a38e330334515cd5cb66ac5e8dd6b61b8c8",
    "verify_vectors.py": "2febbdedac917b0be206dc33a2cf62e20c247fce331926014f9ea5055ab9cc13",
}


def confirm(condition, name):
    if not condition:
        raise RuntimeError(name)
    print(f"PASS {name}")


def rejects(name, error_type, reason, call):
    try:
        call()
    except error_type as error:
        confirm(str(error) == reason, name)
    else:
        raise RuntimeError(f"{name}: expected {error_type.__name__}/{reason}")


def normalize_legacy_tags(value):
    if type(value) is list:
        return [normalize_legacy_tags(item) for item in value]
    if type(value) is dict:
        if set(value) == {"number"}:
            return {"$binary64": value["number"]}
        return {key: normalize_legacy_tags(item) for key, item in value.items()}
    return value


def input_checks(cases):
    specification = (ARCHITECTURE / "mathematical-motion-semantics.md").read_bytes()
    confirm(hashlib.sha256(specification).hexdigest() == INSTALLED_SPEC, "installed specification SHA-256")
    provenance = (ARCHITECTURE / "evidence/README.md").read_text(encoding="utf-8")
    confirm(protocol.SPECIFICATION.encode() in specification
            and AUDITED_SOURCE.encode() in specification
            and AUDITED_SOURCE in provenance, "specification identity and recorded original source")
    ids = set(re.findall(rb"^\*\*(M-[A-Z]+)\.\*\*", specification, re.M))
    requirements = {identifier.decode("ascii") for identifier in ids}
    confirm({path.name for path in LEGACY.iterdir()} == LEGACY_HASHES.keys(), "fixture-reproduction historical directory inventory")
    for name, digest in sorted(LEGACY_HASHES.items()):
        actual = hashlib.sha256((LEGACY / name).read_bytes()).hexdigest()
        confirm(actual == digest, f"fixture-reproduction legacy hash {name} {actual}")

    old = json.loads((LEGACY / "mathematical-test-vectors.json").read_bytes())
    legacy = {case["id"]: case for case in old["vectors"]}
    by_id = {case["id"]: case for case in cases}
    crosswalk = json.loads((HERE / "legacy-mapping.json").read_bytes())["mappings"]
    confirm(len(old["vectors"]) == len(legacy) == len(crosswalk) == 103
            and {row["legacy"] for row in crosswalk} == legacy.keys()
            and old["specification"] == "LM-MATH-0.1-proposal.1", "legacy mapping completeness")
    confirm(len(by_id) == len(cases)
            and {case["op"] for case in cases} == protocol.OPERATIONS.keys()
            and all(case["justification"] and case["requirements"]
                    and set(case["requirements"]) <= requirements for case in cases),
            "corpus identities, all nine operations and fixture rationales")
    used = {identifier for case in cases for identifier in case["requirements"]}
    confirm(used == requirements and len(used) == 13, "all 13 normative IDs traced")
    dispositions = Counter()
    for row in crosswalk:
        source = legacy[row["legacy"]]
        replacement = by_id[row["replacement"]]
        disposition = row["disposition"]
        valid = (
            disposition in ("applicable", "revised") and row["justification"]
            and set(source["requirements"]) <= set(row["requirements"]) <= requirements
            and source["op"] == replacement["op"]
            and source.get("reject", "success") == replacement["outcome"]
        )
        if disposition == "applicable":
            valid = valid and protocol.dumps(normalize_legacy_tags(source["inputs"])) == protocol.dumps(replacement["args"])
        if not valid:
            raise RuntimeError(f"invalid historical mapping {row['legacy']}")
        dispositions[disposition] += 1
    confirm(len({row["replacement"] for row in crosswalk}) == len(crosswalk),
            "each legacy record resolves to a distinct proposal.2 control")
    print("mapping " + " ".join(f"{name}={dispositions[name]}" for name in ("applicable", "revised", "inapplicable")))
    print(f"fixture-reproduction historical-replay=NOT-RUN hashed-files={len(LEGACY_HASHES)}")
    confirm(len({baseline.id for baseline in mutations.MUTATIONS}) == len(mutations.MUTATIONS)
            and all(m.control in by_id and set(m.requirement.split("/")) <= requirements
                    for m in mutations.MUTATIONS), "mutation registry identities, controls and normative tags")


def protocol_checks(command):
    play = {"id": "play", "op": "play", "args": {"t": 0, "D": 4}}
    origin = protocol.dumps(protocol.batch("requests", [play]))
    req_failures = (
        ("duplicate nested key", "duplicate-key", origin.replace(b'"t":0', b'"t":0,"t":0')),
        ("invalid UTF-8", "json", origin + b"\xff"),
        ("trailing document", "json", origin + b"{}"),
        ("bare NaN", "non-json-number", origin.replace(b'"t":0', b'"t":NaN')),
        ("bare infinity", "non-json-number", origin.replace(b'"t":0', b'"t":Infinity')),
        ("unknown number tag", "number-tag", origin.replace(b'"t":0', b'"t":{"$binary64":"nan"}')),
        ("extra number tag field", "number-tag", origin.replace(b'"t":0', b'"t":{"$binary64":"NaN","x":0}')),
        ("unpaired surrogate", "unpaired-surrogate", origin.replace(b'"t":0', b'"t":"\\ud800"')),
        ("invalid identifier", "request-id", origin.replace(b'"id":"play"', b'"id":" ../play"')),
        ("unknown operation", "operation", origin.replace(b'"op":"play"', b'"op":"unknown"')),
        ("unknown argument", "arguments", origin.replace(b'"t":0', b'"t":0,"clock":4')),
        ("wrong protocol identity", "identity", origin.replace(b"loadometry-math/1", b"loadometry-math/0")),
        ("wrong specification", "identity", origin.replace(b"proposal.2", b"proposal.1")),
        ("duplicate identifier", "duplicate-id", protocol.dumps(protocol.batch("requests", [play, play]))),
        ("sample limit", "sample-limit", protocol.dumps(protocol.batch("requests", [
            {"id": "samples", "op": "samples", "args": {"ticks": [0] * (protocol.MAX_SAMPLES + 1), "D": 1}},
        ]))),
        ("request size", "byte-limit", b" " * (protocol.MAX_BYTES + 1)),
    )
    for name, reason, raw in req_failures:
        rejects("protocol request " + name, protocol.ProtocolError, reason, lambda: protocol.read_requests(raw))

    success = {"id": "play", "status": "success", "value": {"direction": "outward", "q": 0, "p": 0}}
    failure = {"id": "play", "status": "failure", "category": "invalid-input"}
    response_raw = protocol.dumps(protocol.batch("responses", [success]))
    response_failures = (
        ("duplicate output key", "duplicate-key", response_raw.replace(b'"q":0', b'"q":0,"q":0'), ["play"]),
        ("duplicate response id", "duplicate-id", protocol.dumps(protocol.batch("responses", [success, success])), ["play"]),
        ("unexpected response id", "response-order", response_raw.replace(b'"id":"play"', b'"id":"else"'), ["play"]),
        ("reordered response ids", "response-order", protocol.dumps(protocol.batch(
            "responses", [success | {"id": "other"}, success])), ["play", "other"]),
        ("mixed success envelope", "success-fields", protocol.dumps(protocol.batch(
            "responses", [success | {"category": "invalid-input"}])), ["play"]),
        ("failure with payload", "failure-fields", protocol.dumps(protocol.batch(
            "responses", [failure | {"value": 0}])), ["play"]),
        ("unknown failure category", "category", protocol.dumps(protocol.batch(
            "responses", [failure | {"category": "overflow"}])), ["play"]),
        ("invalid candidate JSON", "json", b"adapter chatter", ["play"]),
    )
    for name, reason, raw, order in response_failures:
        rejects("protocol response " + name, protocol.ProtocolError, reason,
                lambda: protocol.read_responses(raw, order))

    for name, token, expected in (
        ("integer-valued decimal time", b"1.0e0", "success"),
        ("exact fractional tick near an integer", b"1.000000000000000000000000001", "invalid-input"),
        ("integer spelling of negative zero", b"-0", "success"),
        ("Boolean tick", b"true", "invalid-input"),
        ("unadmitted finite decimal time", b"1e400", "invalid-input"),
    ):
        raw = origin.replace(b'"t":0', b'"t":' + token)
        request = protocol.read_requests(raw)[0]
        actual = protocol.read_responses(protocol.invoke(command, raw), ["play"])[0]
        confirm(verifier.verify_reply(request, actual) == expected, f"external protocol {name} {expected}")

    for name, mutation, expected in (
        ("negative zero from integer lexeme", b"-0", "hard/negative-zero"),
        ("number encoded as a string", b'"0"', "hard/output-type"),
        ("overflowed decimal real", b"1e400", "hard/nonfinite"),
    ):
        data = protocol.read_responses(response_raw.replace(b'"q":0', b'"q":' + mutation), ["play"])[0]
        rejects(f"wire math {name}", verifier.Rejected, expected,
                lambda: verifier.verify_reply(protocol.read_requests(origin)[0], data))

    for name, source, code, timeout in (
        ("crash", "raise SystemExit(7)", "exit-7", 2),
        ("deadline", "import time; time.sleep(10)", "timeout", 0.25),
        ("stdout limit", f"print('a' * {protocol.MAX_BYTES})", "byte-limit", 2),
        ("stderr limit", "import sys; print('a' * 65536, file=sys.stderr)", "byte-limit", 2),
    ):
        rejects("transport " + name, protocol.TransportError, code,
                lambda: protocol.invoke([sys.executable, "-I", "-c", source], origin, timeout=timeout))
    malformed = protocol.invoke([sys.executable, "-I", "-c", "print('junk')"], origin)
    rejects("transport success with malformed stdout", protocol.ProtocolError, "json",
            lambda: protocol.read_responses(malformed, ["play"]))


def oracle_checks():
    tiny = F(1, 2**1074)
    epsilon = F(1, 2**52)
    for name, value, rounded in (
        ("subnormal half tie", tiny/2, 0.0),
        ("negative subnormal half tie", -tiny/2, 0.0),
        ("subnormal odd half tie", 3*tiny/2, float(2*tiny)),
        ("normal boundary tie", F(1, 2**1022) - tiny/2, 2**-1022),
        ("lower binade tie", 1 - epsilon/4, 1.0),
        ("even lower tie", 1 + epsilon/2, 1.0),
        ("even upper tie", 1 + 3*epsilon/2, float(1 + 2*epsilon)),
        ("odd denominator", F(1, 3), float.fromhex("0x1.5555555555555p-2")),
    ):
        actual, upper = oracle.rn(value), oracle.ru(value)
        confirm(actual.hex() == rounded.hex()
                and F(math.nextafter(upper, -math.inf)) < value <= F(upper), f"oracle RN/RU {name}")
    decimal_tie = b"1.00000000000000011102230246251565404236316680908203125"
    confirm(protocol.binary64(protocol.loads(decimal_tie)) == 1, "decimal input rounds nearest-even at exact tie")
    confirm(protocol.binary64(protocol.loads(decimal_tie + b"1")) == math.nextafter(1, math.inf),
            "decimal input just above tie rounds upward")

    pi_lo, pi_hi = oracle.pi_bounds(12)
    pi = F("3.14159265358979323846264338327950288419716939937510")
    confirm(3 < pi_lo < pi < pi + F(1, 10**50) < pi_hi < 4 and pi_hi - pi_lo <= F(2, 2**96),
            "oracle Machin enclosure at starting precision")
    scale = 1 << 130
    sqrt_lo = F(math.isqrt(2*scale*scale), scale)
    sqrt_hi = sqrt_lo + F(1, scale)
    y_left, y_right = (2 - sqrt_hi)/4, (2 - sqrt_lo)/4
    quarter = oracle.rounded_eased_affine(F(1, 4), "EaseInOutSine")
    confirm(oracle.rn(y_left) == quarter == oracle.rn(y_right)
            and quarter.hex() == "0x1.2bec333018867p-3", "oracle sine quarter independently enclosed with sqrt(2)")
    sign_to_rn = (
        ("0x1.ccf6429be6621p-539", 0.0),
        ("0x1.ccf6429be6622p-539", float(tiny)),
        ("0x0.0000000000001p-1022", 0.0),
        ("0x1.fffffffffffffp-1", 1.0),
    )
    for hexadecimal, rounded in sign_to_rn:
        p = F(float.fromhex(hexadecimal))
        result = oracle.rounded_eased_affine(p, "EaseInOutSine")
        confirm(result.hex() == rounded.hex(), f"oracle sine boundary p={hexadecimal} rn={result.hex()}")
    confirm(math.nextafter(float.fromhex(sign_to_rn[0][0]), math.inf) == float.fromhex(sign_to_rn[1][0]),
            "oracle half-subnormal threshold phases are adjacent")
    for p in (F(0), F(1, 3), F(1, 2), F(2, 3), F(1)):
        confirm(oracle.rounded_eased_affine(p, "EaseInOutSine") == oracle.SINE_ANCHORS[p],
                f"oracle sine analytic anchor p={p}")
    direct = oracle.rounded_eased_affine(F(1, 4), "EaseInOutSine", F(1, 2), F(4))
    staged = oracle.rn(F(1, 2) + 4*F(quarter))
    confirm(direct == oracle.rn(F(5, 2) - sqrt_lo) == oracle.rn(F(5, 2) - sqrt_hi)
            and direct.hex() == "0x1.15f619980c433p+0"
            and staged == math.nextafter(direct, math.inf),
            f"oracle composite single rounding {direct.hex()} staged={staged.hex()}")
    confirm(oracle.rounded_eased_affine(F(1, 3), "EaseInOutSine", F(1), 2*epsilon) == 1,
            "oracle composite exact nearest-even tie at a rational sine anchor")

    original_sine_bounds = oracle.sine_bounds
    with patch.object(oracle, "sine_bounds", side_effect=lambda p, n: (F(0), F(1)) if n == 12 else original_sine_bounds(p, n)) as bounds:
        confirm(oracle.rounded_eased_affine(F(1, 4), "EaseInOutSine") == quarter
                and bounds.call_count == 2, "oracle increases precision for an unresolved interval")
    with patch.object(oracle, "sine_bounds", return_value=(F(0), F(1))) as bounds:
        rejects("oracle bounded rounding ambiguity is explicit", oracle.UnresolvedRounding,
                "interval crosses binary64 rounding boundary at p=1/4",
                lambda: oracle.rounded_eased_affine(F(1, 4), "EaseInOutSine"))
        confirm(bounds.call_count == 4, "oracle checks all four precision levels before declining a result")

    limit = oracle.GEOMETRY_FLOOR / (1 - oracle.UNIT_BUDGET)
    rounded = oracle.rn(limit)
    last = rounded if F(rounded) <= limit else math.nextafter(rounded, 0)
    confirm(oracle.within(last, 0) and not oracle.within(math.nextafter(last, math.inf), 0),
            "oracle adjacent sides of the exact geometric comparison budget")


R2_ROUNDING = (
    ("0x1.0000000000001p+0", "0x1.0000000000001p+1"),
    ("0x1.0000000000001p+0", "0x1.0000000000001p+1"),
    ("0x1.0000000000000p+0", "0x1.0000000000000p+1"),
    ("0x1.0000000000002p+0", "0x1.0000000000001p+1"),
    ("0x1.0000000000002p+0", "0x1.0000000000001p+1"),
    ("0x1.0000000000000p+0", "0x1.0000000000000p+1"),
    ("0x1.0010000000000p+2", "0x1.0020000000000p+2"),
    ("0x1.4000000000000p+2", "0x1.8000000000000p+2"),
    ("0x1.0000000000000p+0", "0x1.0000000000000p+1"),
)


def boxes(reply):
    return {
        cube["sign"]: [(F(x) - F(cube["halfEdge"]), F(x) + F(cube["halfEdge"])) for x in cube["center"]]
        for cube in reply["value"]
    }


def magnitude(reply):
    return next(cube["center"][0] for cube in reply["value"] if cube["sign"] == "+++")


def r2_checks(requests, replies):
    control = replies["P2.r2.overlap-control"]
    altered = copy.deepcopy(control)
    mutations.overlap(altered, replies)
    altered_boxes = boxes(altered)
    a, b = (altered_boxes[sign] for sign in ("-++", "+++"))
    overlap = [min(left[1], right[1]) - max(left[0], right[0]) for left, right in zip(a, b)]
    old = {cube["sign"]: cube["center"] for cube in control["value"]}
    within_old = all(oracle.within(x, y) for cube in altered["value"]
                     for x, y in zip(cube["center"], old[cube["sign"]]))
    confirm(overlap[0] == F(1, 2**47) and min(overlap) > 0 and within_old,
            f"R2 G01 original X overlap={overlap[0]} and positive Y/Z overlaps inside old tolerance")
    radius = magnitude(replies["P2.r2.separated"])
    confirm(radius == 0.75 and oracle.within(math.nextafter(radius, math.inf), radius),
            "R2 G06 one-ULP asymmetric corruption is within coordinate tolerance (see N13)")

    tiny_motion = oracle.semantic_inputs("phasePose", requests["P2.r2.rounded-contact"]["args"])
    radius = F(magnitude(replies["P2.r2.rounded-contact"]))
    confirm(tiny_motion["g"] * tiny_motion["p"] == F(1, 2**54) and radius == tiny_motion["h"],
            "R2 G09 positive ideal motion with candidate rounded contact")
    for index, (r_hex, ru_hex) in enumerate(R2_ROUNDING, 1):
        key = f"P2.r2.rn.{index}"
        h_raw, g_raw, p_raw = (requests[key]["args"][name] for name in ("h", "g", "p"))
        h, g = F(protocol.binary64(h_raw)), F(protocol.binary64(g_raw))
        actual = magnitude(replies[key])
        extent = h + F(actual)
        upper = oracle.ru(extent)
        confirm(p_raw == 1 and actual.hex() == r_hex and oracle.rn(h + g) == actual
                and upper.hex() == ru_hex and F(math.nextafter(upper, -math.inf)) < extent <= F(upper) <= 6,
                f"R2 G10.{index} rn={r_hex} ru={ru_hex}")

    witnesses = [name for name in requests if name.startswith("P2.r2.witness.")]
    for name in witnesses:
        args = oracle.semantic_inputs("phasePose", requests[name]["args"])
        h, g, p = (args[key] for key in ("h", "g", "p"))
        actual = magnitude(replies[name])
        if not h <= actual <= oracle.rn(h + g) or not oracle.within(actual, oracle.rn(h + g*p)):
            raise RuntimeError(f"R2 G11 witness {name}")
    confirm(bool(witnesses), f"R2 G11 binary64 Linear witnesses against actual candidate count={len(witnesses)}")

    for label, expected_gap in (("rounded-contact", F(0)), ("separated", F(1, 2)),
                                ("first-separated", F(1, 2**51)), ("narrowed-separation", F(1, 2**29))):
        poses = boxes(replies[f"P2.r2.{label}"])
        pairs = 0
        for left, right in combinations(poses, 2):
            for axis in range(3):
                if left[axis] != right[axis]:
                    negative, positive = (left, right) if left[axis] == "-" else (right, left)
                    gap = poses[positive][axis][0] - poses[negative][axis][1]
                    if gap != expected_gap:
                        raise RuntimeError(f"R2 exact gap {label}/{left}/{right}")
            pairs += 1
        confirm(pairs == 28, f"R2 G12 {label} exact gap={expected_gap} actual disjoint pairs={pairs}")

    narrowed = magnitude(replies["P2.r2.narrowed-separation"])
    confirm(narrowed == 1 + 2**-30 and struct.unpack(">f", struct.pack(">f", narrowed))[0] == 1,
            "R2 G15 actual logical separation survives independently of binary32 narrowing")
    rounded_extent = 1 + F(magnitude(replies["P2.r2.rn.1"]))
    g = F(protocol.binary64(requests["P2.r2.rn.1"]["args"]["g"]))
    confirm(rounded_extent > 2 + g and oracle.rn(rounded_extent) == 2 < oracle.ru(rounded_extent),
            "R2 G15 nearest rounded point extent cannot define the exact logical box")


def check(cases, verify_session):
    print(f"verifier-qualification Phase 3A author self-check {protocol.PROTOCOL} {protocol.SPECIFICATION}")
    input_checks(cases)
    oracle_checks()
    with tempfile.TemporaryDirectory() as directory:
        for name in ("protocol.py", "reference_candidate.py"):
            shutil.copyfile(HERE / name, Path(directory) / name)
        command = [sys.executable, "-I", "-B", "-c",
                   "import runpy, sys; sys.path.insert(0, sys.argv[1]); "
                   "runpy.run_path(sys.argv[1] + '/reference_candidate.py', run_name='__main__')",
                   directory]
        protocol_checks(command)
        requests, replies, output = verify_session(command, cases)
        _, _, again = verify_session(command, cases, emit=lambda _: None)
        confirm(output == again, "external reference response bytes reproduce on the same runtime")
        confirm({file.name for file in Path(directory).iterdir()} == {"reference_candidate.py", "protocol.py"},
                "external reference runs with only the candidate and protocol files")

    for case in cases:
        identifier = case["id"]
        before, after = (replies[key].copy() for key in (identifier, "repeat." + identifier))
        before.pop("id")
        after.pop("id")
        if before != after:
            raise RuntimeError(f"reference repeat/reorder output drift: {identifier}")
    confirm(True, f"reference repeated and reordered actual responses count={len(cases)}")
    history = replies["P2.history.seek"]["value"]
    confirm(history[0] == history[1] == history[-1] == replies["P2.history.dense"]["value"][-1]
            == replies["P2.history.sparse"]["value"][-1], "actual same elapsed tick across playback histories")
    confirm(replies["P2.timed.outward"]["value"] == replies["P2.timed.return"]["value"],
            "actual reference pose retraces the worked half-phase")
    mutations.run(requests, replies, print)
    r2_checks(requests, replies)
    print("implementation-conformance G5c=NOT RUN")
