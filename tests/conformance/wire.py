"""Exercise the compiled candidate at the frozen protocol boundary."""

import math
import subprocess
import sys
import unittest
from pathlib import Path

from candidate import protocol, wire_real


class WireTests(unittest.TestCase):
    def batch(self, records):
        payload = ('{"protocol":"loadometry-math/1","specification":"LM-MATH-0.1-proposal.2",'
                   f'"requests":[{",".join(records)}]}}').encode("ascii")
        return subprocess.run(COMMAND, input=payload, capture_output=True, check=False)

    def test_exact_decimal_time_and_atomic_samples(self):
        completed = self.batch([
            '{"id":"first","op":"play","args":{"t":9007199254740991.0,"D":3e0}}',
            '{"id":"fraction","op":"play","args":{"t":9007199254740990.0000000001,"D":3}}',
            '{"id":"zero","op":"play","args":{"t":-0e9999999999999999999,"D":1}}',
            '{"id":"underflow","op":"play","args":{"t":1e-9999999999999999999,"D":1}}',
            '{"id":"samples","op":"samples","args":{"ticks":[13,0,13],"D":7}}',
            '{"id":"empty","op":"samples","args":{"ticks":[],"D":7}}',
            '{"id":"invalid","op":"samples","args":{"ticks":[13,-1],"D":7}}',
        ])
        self.assertEqual(completed.returncode, 0, completed.stderr)
        a, b, c, d, e, f, g = protocol.read_responses(
            completed.stdout, ["first", "fraction", "zero", "underflow", "samples", "empty", "invalid"])
        self.assertEqual(a["value"]["direction"], "outward")
        self.assertEqual(float(a["value"]["p"]), 1 / 3)
        self.assertFalse(c["value"]["q"].is_signed())
        self.assertEqual([e["value"][i]["direction"] for i in range(3)], ["return", "outward", "return"])
        self.assertEqual(e["value"][0], e["value"][2])
        for failed in (b, d, f, g):
            self.assertEqual(failed["category"], "invalid-input")

    def test_real_tokens_tags_and_signed_zero(self):
        completed = self.batch([
            '{"id":"tie","op":"ease","args":{"p":0.500000000000000055511151231257827021181583404541015625,"curve":"Linear"}}',
            '{"id":"zero","op":"ease","args":{"p":-1e-9999999999999999999,"curve":"Linear"}}',
            '{"id":"tag","op":"lerp","args":{"a":4,"b":{"$binary64":"+Infinity"},"u":0}}',
            '{"id":"huge","op":"ease","args":{"p":1e9999999999999999999,"curve":"Linear"}}',
            '{"id":"shape","op":"vlerp","args":{"a":[0,0,0],"b":[0,false,0],"u":0}}',
        ])
        self.assertEqual(completed.returncode, 0, completed.stderr)
        a, b, *invalid = protocol.read_responses(completed.stdout, ["tie", "zero", "tag", "huge", "shape"])
        self.assertEqual(float(a["value"]), 0.5)
        self.assertEqual(b["value"], 0)
        self.assertFalse(b["value"].is_signed())
        self.assertTrue(all(record["category"] == "invalid-input" for record in invalid))
        self.assertEqual(math.copysign(1.0, wire_real("8000000000000000")), -1.0)

    def test_fault_admission_and_precedence(self):
        completed = self.batch([
            '{"id":"broken","op":"faultPose","args":{"p":0,"h":0.5,"g":1,"curve":"Linear","injectedPose":[]}}',
            '{"id":"bad-input","op":"faultPose","args":{"p":0,"h":0,"g":1,"curve":"Linear","injectedPose":[]}}',
        ])
        self.assertEqual(completed.returncode, 0, completed.stderr)
        a, b = protocol.read_responses(completed.stdout, ["broken", "bad-input"])
        self.assertEqual(a["category"], "internal-invariant")
        self.assertEqual(b["category"], "invalid-input")

    def test_malformed_tag_is_a_framing_error(self):
        completed = self.batch([
            '{"id":"tag","op":"ease","args":{"p":{"$binary64":"invalid"},"curve":"Linear"}}'
        ])
        self.assertEqual(completed.returncode, 2)
        self.assertEqual(completed.stdout, b"")
        self.assertEqual(completed.stderr.strip(), b"number-tag")


if __name__ == "__main__":
    worker = sys.argv.pop(1)
    COMMAND = [sys.executable, "-B", str(Path(__file__).with_name("candidate.py")), worker]
    unittest.main(verbosity=2)
