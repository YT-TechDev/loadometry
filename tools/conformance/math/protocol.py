"""Strict JSON batch framing for an external mathematical test candidate."""

import json
import math
import os
import re
import selectors
import signal
import subprocess
import tempfile
import time
from decimal import Decimal, InvalidOperation

PROTOCOL = "loadometry-math/1"
SPECIFICATION = "LM-MATH-0.1-proposal.2"
OPERATIONS = {
    "ease": "p curve",
    "faultPose": "p h g curve injectedPose",
    "lerp": "a b u",
    "phasePose": "p h g curve",
    "play": "t D",
    "point": "h C v",
    "samples": "ticks D",
    "timedPose": "t D h g curve",
    "vlerp": "a b u",
}
CATEGORIES = frozenset(("invalid-input", "unrepresentable-result", "internal-invariant"))
SPECIALS = {"NaN": math.nan, "+Infinity": math.inf, "-Infinity": -math.inf}
IDENTIFIER = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]{0,95}")
MAX_BYTES = 4 * 1024 * 1024
MAX_BATCH = 1024
MAX_SAMPLES = 128


class ProtocolError(ValueError):
    pass


class TransportError(RuntimeError):
    pass


def _object(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ProtocolError("duplicate-key")
        result[key] = value
    return result


def _decimal(token):
    if len(token) > 2048:
        raise ProtocolError("number-length")
    coefficient, separator, exponent = token.lower().partition("e")
    if not separator:
        return Decimal(token)

    significand = Decimal(coefficient)
    if significand.is_zero():
        return Decimal("-0" if significand.is_signed() else "0")

    # Even a 2048-character coefficient at these exponents is beyond both
    # binary64's nonzero finite range and the admitted exact-integer range.
    # Preserve a nonzero Decimal for ticks that underflow in binary64.
    digits = exponent.lstrip("+-").lstrip("0") or "0"
    if len(digits) > 4:
        digits = "10000"
    sign = "-" if exponent.startswith("-") else ""
    return Decimal(f"{coefficient}e{sign}{digits}")


def _illegal_constant(_token):
    raise ProtocolError("non-json-number")


def _inspect_json(value, depth=0):
    if depth > 24:
        raise ProtocolError("nesting-limit")
    if type(value) is str and any(0xD800 <= ord(ch) <= 0xDFFF for ch in value):
        raise ProtocolError("unpaired-surrogate")
    if type(value) is dict:
        if "$binary64" in value:
            tag = value["$binary64"]
            if set(value) != {"$binary64"} or type(tag) is not str or tag not in SPECIALS:
                raise ProtocolError("number-tag")
        for key, item in value.items():
            _inspect_json(key, depth + 1)
            _inspect_json(item, depth + 1)
    if type(value) is list:
        for item in value:
            _inspect_json(item, depth + 1)


def loads(raw):
    if len(raw) > MAX_BYTES:
        raise ProtocolError("byte-limit")
    try:
        data = json.loads(
            raw.decode("utf-8"), object_pairs_hook=_object,
            parse_int=_decimal, parse_float=_decimal, parse_constant=_illegal_constant,
        )
    except (UnicodeError, json.JSONDecodeError, InvalidOperation, RecursionError) as error:
        raise ProtocolError("json") from error
    _inspect_json(data)
    return data


def dumps(data):
    return (json.dumps(data, ensure_ascii=True, allow_nan=False, sort_keys=True,
                       separators=(",", ":")) + "\n").encode("ascii")


def _keys(value, keys, error):
    if type(value) is not dict or value.keys() != set(keys.split()):
        raise ProtocolError(error)


def _batch(raw, field):
    data = loads(raw)
    _keys(data, f"protocol specification {field}", "envelope")
    if data["protocol"] != PROTOCOL or data["specification"] != SPECIFICATION:
        raise ProtocolError("identity")
    entries = data[field]
    if type(entries) is not list or not 1 <= len(entries) <= MAX_BATCH:
        raise ProtocolError("batch-size")
    ids = []
    for entry in entries:
        identifier = entry.get("id") if type(entry) is dict else None
        if type(identifier) is not str or IDENTIFIER.fullmatch(identifier) is None:
            raise ProtocolError("request-id")
        ids.append(identifier)
    if len(set(ids)) != len(ids):
        raise ProtocolError("duplicate-id")
    return entries, ids


def read_requests(raw):
    requests, _ = _batch(raw, "requests")
    for request in requests:
        _keys(request, "id op args", "request-fields")
        op = request["op"]
        if type(op) is not str or op not in OPERATIONS:
            raise ProtocolError("operation")
        args = request["args"]
        _keys(args, OPERATIONS[op], "arguments")
        if op == "samples" and type(args["ticks"]) is list and len(args["ticks"]) > MAX_SAMPLES:
            raise ProtocolError("sample-limit")
    return requests


def read_responses(raw, request_ids):
    responses, ids = _batch(raw, "responses")
    if ids != request_ids:
        raise ProtocolError("response-order")
    for response in responses:
        if response.get("status") == "success":
            _keys(response, "id status value", "success-fields")
        elif response.get("status") == "failure":
            _keys(response, "id status category", "failure-fields")
            category = response["category"]
            if type(category) is not str or category not in CATEGORIES:
                raise ProtocolError("category")
        else:
            raise ProtocolError("status")
    return responses


def batch(field, entries):
    return {"protocol": PROTOCOL, "specification": SPECIFICATION, field: entries}


def binary64(value):
    """Decode a wire real; None denotes a wrongly typed argument or result."""
    if type(value) is Decimal:
        return float(value)
    if type(value) is dict and "$binary64" in value:
        return SPECIALS[value["$binary64"]]
    return None


def invoke(command, raw, timeout=10):
    """Run a trusted adapter with a finite request, deadline and stream limits (POSIX)."""
    if len(raw) > MAX_BYTES:
        raise ProtocolError("byte-limit")
    with tempfile.TemporaryFile() as request_file:
        request_file.write(raw)
        request_file.seek(0)
        try:
            process = subprocess.Popen(
                command, stdin=request_file, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                start_new_session=True,
            )
        except (OSError, ValueError) as error:
            raise TransportError("spawn") from error
        deadline = time.monotonic() + timeout
        output = bytearray()
        stderr = bytearray()
        try:
            with process.stdout, process.stderr, selectors.DefaultSelector() as selector:
                selector.register(process.stdout, selectors.EVENT_READ, (output, MAX_BYTES))
                selector.register(process.stderr, selectors.EVENT_READ, (stderr, 65536))
                while selector.get_map():
                    remaining = deadline - time.monotonic()
                    if remaining <= 0:
                        raise TransportError("timeout")
                    for key, _ in selector.select(remaining):
                        block = os.read(key.fd, 65536)
                        if not block:
                            selector.unregister(key.fd)
                        else:
                            contents, limit = key.data
                            if len(contents) + len(block) > limit:
                                raise TransportError("byte-limit")
                            contents.extend(block)
                if process.wait(timeout=max(0, deadline - time.monotonic())) != 0:
                    raise TransportError(f"exit-{process.returncode}")
        except (TransportError, OSError, subprocess.TimeoutExpired) as error:
            try:
                os.killpg(process.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
            process.wait()
            if isinstance(error, TransportError):
                raise
            code = "timeout" if isinstance(error, subprocess.TimeoutExpired) else "io"
            raise TransportError(code) from error
        return bytes(output)
