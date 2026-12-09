"""Regression check for D4 workload classification. Run from the repository root:
python3 -B research/experiments/renderer-d4/test_summarize.py
"""
import json
import sys
import unittest
from pathlib import Path

here = Path(__file__).resolve().parent
sys.path.insert(0, str(here))
import summarize  # noqa: E402

raw = here.parents[1] / "evidence" / "phase-4d-d4" / "raw"


class WorkloadClassification(unittest.TestCase):
    def test_schema_cases(self):
        cases = [
            ({"count": 0}, "empty"),
            ({"count": 1, "only": "particle"}, "single:particle"),
            ({"count": 8, "only": "particle", "particleCount": 64, "size": [160, 160]}, "single:particle"),
            ({"count": 32, "only": "wave", "still": True}, "single:wave"),
            ({"count": 8, "catalog": True}, "catalog4"),
            ({"count": 32, "catalog": True, "size": [160, 160]}, "catalog4"),
            ({"count": 8, "catalog": True, "size": [160, 160], "dpr": 2}, "catalog4"),
            ({"count": 6}, "mixed6"),
            ({"count": 32, "camera": "right"}, "mixed6"),
            ({"count": 2}, "partial:block+orbit"),
        ]
        for workload, expected in cases:
            with self.subTest(workload=workload):
                self.assertEqual(summarize.workload_class(workload), expected)

    def test_labels_keep_other_dimensions(self):
        self.assertEqual(summarize.label({"count": 8, "catalog": True, "size": [160, 160], "dpr": 2}), "8× catalog4 160x160 DPR2")
        self.assertEqual(summarize.label({"count": 32, "camera": "right"}), "32× mixed6 48x48 camera=right")
        self.assertEqual(summarize.label({"count": 8, "only": "particle", "particleCount": 64, "size": [160, 160]}), "8× particle 160x160 particleCount=64")
        self.assertEqual(summarize.label({"count": 32, "only": "wave", "still": True}), "32× wave 48x48 still")
        self.assertEqual(summarize.label({"count": 0}), "empty control 48x48")

    def test_recorded_catalog_and_mixed_workloads(self):
        # The CPU comparison matrix has both catalog-only and six-preset rows.
        rows = [json.loads(line) for line in (raw / "compare-canvas-cpu-chromium.jsonl").read_text().splitlines()]
        classes = [summarize.workload_class(r["workload"]) for r in rows if r["kind"] == "frame"]
        self.assertEqual(classes.count("catalog4"), 12)
        self.assertEqual(classes.count("mixed6"), 8)
        self.assertEqual(classes.count("empty"), 4)
        for r in rows:
            if r["kind"] == "frame" and r["workload"].get("catalog"):
                self.assertEqual(set(summarize.presets_of(r["workload"])), {"helix", "crystal", "wave", "particle"})


if __name__ == "__main__":
    unittest.main()
