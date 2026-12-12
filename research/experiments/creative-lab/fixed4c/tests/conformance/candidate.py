"""Bridge the frozen JSON codec to the prebuilt Rust test worker."""

import math
import struct
import subprocess
import sys
from decimal import Decimal
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/conformance/math"))
import protocol


class UnrepresentableArgument(ValueError):
    """A wire argument has no corresponding Rust input type."""


def real(value):
    decoded = protocol.binary64(value)
    if decoded is None:
        raise UnrepresentableArgument()
    return struct.pack(">d", decoded).hex()


def triple(value):
    if type(value) is not list or len(value) != 3:
        raise UnrepresentableArgument()
    return [real(component) for component in value]


def tick(value):
    if (type(value) is not Decimal or not -(2**63) <= value < 2**63
            or value != value.to_integral_value()):
        raise UnrepresentableArgument()
    return str(int(value))


def curve(value):
    if value not in ("Linear", "EaseInOutSine"):
        raise UnrepresentableArgument()
    return value


def injected_pose(value):
    try:
        if type(value) is not list:
            raise UnrepresentableArgument()
        fields = []
        for cube in value:
            if type(cube) is not dict or cube.keys() != {"sign", "halfEdge", "center"}:
                raise UnrepresentableArgument()
            sign = cube["sign"]
            if type(sign) is not str or len(sign) != 3 or any(s not in "+-" for s in sign):
                raise UnrepresentableArgument()
            fields.extend((sign, real(cube["halfEdge"]), *triple(cube["center"])))
        return fields
    except UnrepresentableArgument:
        # A malformed structure has no typed representation. An empty slice
        # reaches the same admission guard after normal semantic validation.
        return []


def worker_request(op, arg):
    if op == "ease":
        return [real(arg["p"]), curve(arg["curve"])]
    if op == "lerp":
        return [real(arg[key]) for key in ("a", "b", "u")]
    if op == "vlerp":
        return [*triple(arg["a"]), *triple(arg["b"]), real(arg["u"])]
    if op == "point":
        return [*triple(arg["C"]), real(arg["h"]), *triple(arg["v"])]
    if op == "play":
        return [tick(arg["t"]), tick(arg["D"])]
    if op == "samples":
        if type(arg["ticks"]) is not list:
            raise UnrepresentableArgument()
        return [tick(arg["D"]), *(tick(value) for value in arg["ticks"])]
    if op == "timedPose":
        prefix = [tick(arg["t"]), tick(arg["D"])]
    else:
        prefix = [real(arg["p"])]
    fields = [*prefix, real(arg["h"]), real(arg["g"]), curve(arg["curve"])]
    if op == "faultPose":
        fields.extend(injected_pose(arg["injectedPose"]))
    return fields


def wire_real(token):
    value, = struct.unpack(">d", bytes.fromhex(token))
    if math.isfinite(value):
        return value
    tag = "NaN" if math.isnan(value) else ("+Infinity" if value > 0 else "-Infinity")
    return {"$binary64": tag}


def wire_play(fields):
    direction, q, p = fields
    return {"direction": direction, "q": wire_real(q), "p": wire_real(p)}


def groups(fields, width):
    return zip(*[iter(fields)] * width, strict=True)


def wire_value(op, fields):
    if op in ("ease", "lerp"):
        value, = fields
        return wire_real(value)
    if op in ("vlerp", "point"):
        return [wire_real(token) for token in fields]
    if op == "play":
        return wire_play(fields)
    if op == "samples":
        return [wire_play(group) for group in groups(fields, 3)]
    return [
        {"sign": sign, "halfEdge": wire_real(h), "center": [wire_real(x), wire_real(y), wire_real(z)]}
        for sign, h, x, y, z in groups(fields, 5)
    ]


def evaluate(worker, requests):
    responses = [{"id": request["id"]} for request in requests]
    pending = []
    for request, response in zip(requests, responses, strict=True):
        op = request["op"]
        try:
            line = " ".join([op, *worker_request(op, request["args"])])
        except UnrepresentableArgument:
            response.update(status="failure", category="invalid-input")
        else:
            pending.append((op, response, line))
    if pending:
        payload = "".join(line + "\n" for _, _, line in pending)
        completed = subprocess.run([worker], input=payload, stdout=subprocess.PIPE,
                                   encoding="ascii", check=True)
        for (op, response, _), line in zip(pending, completed.stdout.splitlines(), strict=True):
            status, *fields = line.split()
            if status == "success":
                response.update(status=status, value=wire_value(op, fields))
            elif status == "failure":
                category, = fields
                response.update(status=status, category=category)
            else:
                raise ValueError(f"invalid worker status: {status}")
    return responses


def main(worker):
    try:
        requests = protocol.read_requests(sys.stdin.buffer.read(protocol.MAX_BYTES + 1))
    except protocol.ProtocolError as error:
        print(error, file=sys.stderr)
        return 2
    responses = evaluate(worker, requests)
    sys.stdout.buffer.write(protocol.dumps(protocol.batch("responses", responses)))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1]))
