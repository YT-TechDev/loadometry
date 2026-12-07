"""Replay exact decimal tick spellings through the real browser test transport."""

import sys
from pathlib import Path

from conformance import protocol

backend = sys.argv[1]
batch = b"""{"protocol":"loadometry-math/1","specification":"LM-MATH-0.1-proposal.2","requests":[
  {"id":"wide","op":"play","args":{"t":9007199254740991.0,"D":3e0}},
  {"id":"fraction","op":"play","args":{"t":9007199254740990.99999,"D":3}},
  {"id":"signed-zero","op":"play","args":{"t":-0e9999999999999999999,"D":1}}
]}"""
responses = protocol.read_responses(
    protocol.invoke([sys.executable, "-B", str(Path(__file__).with_name("conformance.py")), backend], batch),
    ["wide", "fraction", "signed-zero"],
)
wide, fraction, zero = responses
assert wide["status"] == "success" and wide["value"]["direction"] == "outward"
assert protocol.binary64(wide["value"]["p"]) == 1 / 3
assert fraction["status"] == "failure" and fraction["category"] == "invalid-input"
assert zero["status"] == "success" and protocol.binary64(zero["value"]["p"]) == 0
print(f"PASS {backend}: widest exact tick, near-integer decimal rejection, extended signed zero")
