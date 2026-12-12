"""Use the frozen wire codec and native adapter's exact typed transport in Chromium."""

import json
import os
from pathlib import Path
import subprocess
import sys

web = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(web.parents[1] / "tests/conformance"))
from candidate import UnrepresentableArgument, protocol, wire_value, worker_request


def main(backend):
    try:
        requests = protocol.read_requests(sys.stdin.buffer.read(protocol.MAX_BYTES + 1))
    except protocol.ProtocolError as error:
        print(error, file=sys.stderr)
        return 2

    responses = [{"id": request["id"]} for request in requests]
    pending = []
    screened = {}
    for request, response in zip(requests, responses, strict=True):
        op = request["op"]
        try:
            args = worker_request(op, request["args"])
        except UnrepresentableArgument:
            response.update(status="failure", category="invalid-input")
            screened[op] = screened.get(op, 0) + 1
        else:
            pending.append((op, args, response))

    execution = subprocess.run(
        ["node", web / "test/browser/run.mjs", "conformance", backend],
        input=json.dumps([(op, args) for op, args, _ in pending]),
        text=True, stdout=subprocess.PIPE, check=True,
    )
    result = json.loads(execution.stdout)
    metadata = json.dumps({"backend": backend, "typedBoundary": screened,
                           **{key: value for key, value in result.items() if key != "results"}})
    print(metadata, file=sys.stderr)
    if log := os.environ.get("LOADOMETRY_BROWSER_LOG"):
        Path(log).write_text(metadata + "\n", encoding="utf-8")
    for (op, _, response), (status, *fields) in zip(pending, result["results"], strict=True):
        if status == "success":
            response.update(status=status, value=wire_value(op, fields))
        elif status == "failure":
            category, = fields
            response.update(status=status, category=category)
        else:
            raise ValueError(f"Unexpected browser worker status {status}")
    sys.stdout.buffer.write(protocol.dumps(protocol.batch("responses", responses)))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1]))
