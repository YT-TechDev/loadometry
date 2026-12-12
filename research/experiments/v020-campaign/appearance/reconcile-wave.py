"""Compare local Wave results to the Owner-supplied independent evidence.
This reads JSON data from the archive. It does not extract or run its scripts.
"""
import hashlib
import itertools
import json
import math
from pathlib import Path
import sys
from zipfile import ZipFile

archive, local_numbers, local_hits = map(Path, sys.argv[1:4])
archive_sha = hashlib.sha256(archive.read_bytes()).hexdigest()
expected_sha = "6643f12bcf8c12bd4fe65efe5acc7f28a8ce43af12740acee2d3f8da71eb3e14"
assert archive_sha == expected_sha, "independent archive identity differs"
original = json.loads(Path(__file__).with_name("superseded").joinpath("numerical-evidence-original.json").read_bytes())
numbers = json.loads(local_numbers.read_bytes())
assert original["bounds"] == numbers["bounds"], "unaffected bounds changed"
direct = ("size", "phase", "total", "empty", "single", "tie", "overlap", "mismatch",
          "reversedMismatch", "edgeAffected", "edgeOverlap")
mapped = {"originalMismatch": "old", "originalReversedMismatch": "oldReverse",
          "originalNonpositiveIntersections": "negativeOld", "cleanMismatch": "cleanDiff"}

with ZipFile(archive) as reference:
    assert reference.testzip() is None
    source = json.loads(reference.read("results.json"))
    assert json.loads(reference.read("original.json")) == original["depth"]
    assert len(source["controls"]) == 10
    for local, independent in zip(numbers["depth"], source["rows"], strict=True):
        where = (local["size"], local["phase"])
        for field in direct:
            assert local[field] == independent[field], (where, field)
        for a, b in mapped.items():
            assert local[a] == independent[b], (where, a, b)
        assert local["cleanOverlap"] == independent["overlap"] - independent["edgeOverlap"]
        assert local["cleanReversedMismatch"] == local["cleanOverlap"]
    matched = 0
    max_t_error = max_margin_error = 0.0
    with local_hits.open("rb") as lhs, reference.open("hits.jsonl") as rhs:
        for a, b in itertools.zip_longest(lhs, rhs):
            assert a is not None and b is not None, "raw row counts differ"
            left, right = json.loads(a), json.loads(b)
            where = tuple(left[field] for field in ("size", "phase", "r", "c"))
            for field in ("size", "phase", "r", "c", "edge", "near", "paint", "reverse", "old"):
                assert left[field] == right[field], (where, field)
            for lh, rh in zip(left["hits"], right["hits"], strict=True):
                assert lh["id"] == rh["id"], (where, "face ID")
                dt, dm = abs(lh["t"]-rh["t"]), abs(lh["margin"]-rh["margin"])
                assert math.isfinite(dt) and dt <= 1e-10, (where, "ray t", dt)
                assert math.isfinite(dm) and dm <= 1e-9, (where, "outer margin", dm)
                max_t_error = max(max_t_error, dt)
                max_margin_error = max(max_margin_error, dm)
            matched += 1
    assert matched == numbers["sums"]["overlap"] == 59688
    print(json.dumps({
        "independentArchiveSHA256": archive_sha,
        "independentMarkdownSHA256": hashlib.sha256(reference.read("Wave-8C-Q-JA.md")).hexdigest(),
        "independentResultsSHA256": hashlib.sha256(reference.read("results.json")).hexdigest(),
        "independentConditionsMatched": len(source["rows"]),
        "priorDepthRowsMatched": len(original["depth"]),
        "unaffectedBoundsRowsMatched": len(original["bounds"]),
        "matchedRawOverlapSamples": matched,
        "maxRayParameterAbsoluteDifference": max_t_error,
        "maxOuterEdgeMarginAbsoluteDifference": max_margin_error,
        "independentRoundedPathCheck": {k: source["sums"][k] for k in
            ("edgeOverlap", "roundedDiff", "cleanDiff", "fullDiff", "fullRoundedDiff")},
        "independentExecutableNotRun": True
    }, indent=2))
