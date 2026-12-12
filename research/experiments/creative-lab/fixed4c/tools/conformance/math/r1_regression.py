"""Replay the pinned Phase 3A-Q adapters and the targeted R1 regressions."""

import argparse
import hashlib
import math
import subprocess
import sys
from collections import Counter
from fractions import Fraction
from pathlib import Path

import protocol
import reference_candidate
import verifier

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
AUDIT_ADAPTER = "a61af93fc16f1fcf0c7f602f3a6f7810071de73d0617752f9a82f91cb840ad91"
EPSILON = 2**-52
COUNTS = Counter()


def check(condition, name, family, detail):
    if not condition:
        raise AssertionError(f"{name} {detail}")
    COUNTS[family] += 1
    print(f"PASS {name} {detail}")


def adapter(mode):
    requests = protocol.read_requests(sys.stdin.buffer.read(protocol.MAX_BYTES + 1))
    replies = []
    for request in requests:
        identifier, op, args = request["id"], request["op"], request["args"]
        reply = {"id": identifier}
        try:
            value = reference_candidate.evaluate(op, args)
        except reference_candidate.Failure as error:
            reply.update(status="failure", category=str(error))
        else:
            if mode == "three-observations" and identifier == "P2.history.seek":
                value[1]["p"] -= 6*EPSILON
                value[5]["p"] += 6*EPSILON
            elif mode == "play-samples":
                if op == "samples" and args["D"] == 7:
                    for tick, play in zip(args["ticks"], value):
                        if tick == 13:
                            play["p"] -= 6*EPSILON
                if op == "play" and args["D"] == 7 and args["t"] == 13:
                    value["p"] += 6*EPSILON
            elif mode == "within-repeatability":
                if identifier in ("repeat.P2.phase.quarter", "repeat.P2.timed.return"):
                    for cube in value:
                        cube["center"] = [math.copysign(math.nextafter(abs(x), math.inf), x)
                                          for x in cube["center"]]
                    value.reverse()
                if identifier == "R1.play.shared-tick":
                    value["p"] += 8*EPSILON
            reply.update(status="success", value=value)
        replies.append(reply)
    raw = protocol.dumps(protocol.batch("responses", replies))
    sys.stdout.buffer.write(raw)


def cli(name, command, expected_code, family, diagnostic="", fragments=()):
    execution = subprocess.run(
        [sys.executable, "-B", str(HERE / "run.py"), "candidate", "--", *command],
        cwd=ROOT, capture_output=True, text=True, timeout=20,
    )
    stderr = execution.stderr.strip()
    output = execution.stdout.splitlines()
    summary = next((line for line in output if line.startswith("candidate cases=")), "")
    all_conform = (
        "cases=261 corpus-evaluations=522 history-probes=1 evaluations=523" in summary
        and "success=393 invalid-input=120 internal-invariant=10" in summary
        and "success-rejected=0 category-errors=0 oracle-unresolved=0" in summary
    )
    detail = f"CLI exit={execution.returncode} stderr={stderr!r} {summary}"
    check(
        execution.returncode == expected_code and all_conform
        and (stderr.startswith(diagnostic) if diagnostic else not stderr)
        and all(fragment in stderr for fragment in fragments)
        and any(line.startswith("PASS history") for line in output) == (expected_code == 0),
        name, family, detail,
    )


def history_checks(audit_script):
    python = [sys.executable, "-B"]
    supplied = [*python, str(audit_script), str(ROOT), "--adapter"]
    local = [*python, str(Path(__file__).resolve()), "--adapter"]
    cli("R1-H01", [*supplied, "pose-history"], 1, "history-negative", "FAIL history/coordinate ",
        ("op=phasePose", "0x1.383c499904923p-1", "0x1.383c499904a03p-1"))
    cli("R1-H02", [*supplied, "sample-history"], 1, "history-negative", "FAIL history/unit ",
        ("op=play", "0x1.2492492492462p-3", "0x1.24924924924c2p-3"))

    first = Fraction(float(Fraction(1, 7)))
    left, right = (Fraction(float(first) + offset*EPSILON) for offset in (-6, 6))
    budget = Fraction(8, 2**52)
    check(first - left <= budget and right - first <= budget < right - left,
          "R1-H03 witness", "history-proof", "both extremes pass against first, extreme pair exceeds budget")
    cli("R1-H03", [*local, "three-observations"], 1, "history-negative", "FAIL history/unit ",
        ("P2.history.seek[1]", "P2.history.seek[5]"))
    cli("R1-H04", [*local, "play-samples"], 1, "history-negative", "FAIL history/unit ",
        ("history.", "R1.play.shared-tick"))
    cli("R1-HP01 reference", [*python, str(HERE / "reference_candidate.py")], 0, "history-positive")
    cli("R1-HP02 stable one-ULP radius and reversed enumeration",
        [*supplied, "stable-alternative"], 0, "history-positive")
    cli("R1-HP03 repeated poses and shared ticks within budget",
        [*local, "within-repeatability"], 0, "history-positive")
    cli("R1-WP01 supplied wide output zero", [*supplied, "wide-output-zero"], 0, "wire-cli-positive")


def wire_checks():
    reference = [sys.executable, "-B", str(HERE / "reference_candidate.py")]
    tick = protocol.dumps(protocol.batch("requests", [{"id": "a", "op": "play", "args": {"t": 0, "D": 4}}]))
    ease = protocol.dumps(protocol.batch("requests", [
        {"id": "a", "op": "ease", "args": {"p": 0, "curve": "Linear"}},
    ]))
    response = protocol.dumps(protocol.batch("responses", [
        {"id": "a", "status": "success", "value": {"direction": "outward", "q": 0, "p": 0}},
    ]))
    wide = b"9999999999999999999"
    midpoint = b"1.00000000000000011102230246251565404236316680908203125"
    for name, template, field, token, expected in (
        ("wide positive zero exponent", tick, b"t", b"0e" + wide, "success"),
        ("wide negative zero exponent", tick, b"t", b"0e-" + wide, "success"),
        ("signed zero positive exponent", tick, b"t", b"-0e" + wide, "success"),
        ("signed zero negative exponent", tick, b"t", b"-0.000E-" + wide, "success"),
        ("integral exponent", tick, b"t", b"100e-2", "success"),
        ("near-integer fractional above", tick, b"t", b"1.000000000000000000000001", "invalid-input"),
        ("near-integer fractional below maximum", tick, b"t", b"9007199254740990.99999", "invalid-input"),
        ("ordinary nonzero underflow tick", tick, b"t", b"1e-400", "invalid-input"),
        ("extreme nonzero underflow tick", tick, b"t", b"1e-" + wide, "invalid-input"),
        ("extreme nonzero overflow tick", tick, b"t", b"1e" + wide, "invalid-input"),
        ("extreme nonzero underflow real", ease, b"p", b"-1e-" + wide, "success"),
        ("extreme nonzero overflow real", ease, b"p", b"1e" + wide, "invalid-input"),
        ("below binary64 midpoint", ease, b"p", midpoint[:-1] + b"4", "success"),
        ("binary64 midpoint tie", ease, b"p", midpoint, "success"),
        ("above binary64 midpoint", ease, b"p", midpoint + b"1", "invalid-input"),
        ("tagged nonfinite input", tick, b"t", b'{"$binary64":"-Infinity"}', "invalid-input"),
        ("2048-character zero token", tick, b"t", b"0e" + b"9"*2046, "success"),
        ("2048-character padded exponent", tick, b"t", b"1e" + b"0"*2045 + b"1", "success"),
    ):
        prefix = b'"' + field + b'":'
        raw = template.replace(prefix + b"0", prefix + token)
        request = protocol.read_requests(raw)[0]
        reply = protocol.read_responses(protocol.invoke(reference, raw), ["a"])[0]
        observed = verifier.verify_reply(request, reply)
        sign_ok = (request["args"]["t"].is_signed()
                   if name.startswith("signed zero") else True)
        check(observed == expected and sign_ok, f"R1-W input {name}", "wire-input", f"actual={observed}")

    request = protocol.read_requests(tick)[0]
    for name, token, expected in (
        ("wide positive zero exponent", b"0e" + wide, "success"),
        ("wide negative zero exponent", b"0e-" + wide, "success"),
        ("signed zero positive exponent", b"-0e" + wide, "hard/negative-zero"),
        ("signed zero negative exponent", b"-0.000E-" + wide, "hard/negative-zero"),
        ("negative nonzero underflow", b"-1e-" + wide, "hard/negative-zero"),
        ("nonzero overflow", b"1e" + wide, "hard/nonfinite"),
        ("tagged nonfinite output", b'{"$binary64":"NaN"}', "hard/nonfinite"),
        ("2048-character zero token", b"0e" + b"9"*2046, "success"),
    ):
        raw = response.replace(b'"q":0', b'"q":' + token)
        parsed = protocol.read_responses(raw, ["a"])[0]
        try:
            observed = verifier.verify_reply(request, parsed)
        except verifier.Rejected as error:
            observed = error.reason
        check(observed == expected, f"R1-W output {name}", "wire-output", f"actual={observed}")

    for name, token, expected in (
        ("2049-character number", b"0e" + b"9"*2047, "number-length"),
        ("leading zero", b"01", "json"),
        ("missing fraction digits", b"1.", "json"),
        ("missing exponent digits", b"1e+", "json"),
        ("sign before coefficient", b"+0", "json"),
        ("multiple exponent signs", b"0e--1", "json"),
    ):
        for field, template, parse in (
            ("t", tick, protocol.read_requests),
            ("q", response, lambda raw: protocol.read_responses(raw, ["a"])),
        ):
            prefix = b'"' + field.encode() + b'":'
            try:
                parse(template.replace(prefix + b"0", prefix + token))
            except protocol.ProtocolError as error:
                observed = str(error)
            else:
                observed = "accepted"
            check(observed == expected, f"R1-W framing {field} {name}", "wire-framing", f"actual={observed}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_mutually_exclusive_group(required=True)
    modes.add_argument("--audit-dir", type=Path, help="verified extracted Phase 3A-Q archive")
    modes.add_argument("--adapter", choices=("three-observations", "play-samples", "within-repeatability"))
    arguments = parser.parse_args()
    if arguments.adapter:
        adapter(arguments.adapter)
        return
    audit_script = arguments.audit_dir.resolve() / "scripts/adversarial.py"
    if hashlib.sha256(audit_script.read_bytes()).hexdigest() != AUDIT_ADAPTER:
        raise SystemExit("FAIL Phase 3A-Q adapter digest")
    history_checks(audit_script)
    wire_checks()
    print("R1 totals " + " ".join(f"{family}={count}" for family, count in sorted(COUNTS.items())))


if __name__ == "__main__":
    main()
