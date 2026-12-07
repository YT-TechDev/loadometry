"""Run the proposal.2 corpus against an external candidate or check the Phase 3A controls."""

import argparse
from collections import Counter
import json
import sys

import corpus
import oracle
import protocol
import verifier

# The frozen corpus exercises tick 13 at D=7 in three sample schedules. A
# single standalone play probe puts that same tick on the other wire path.
SHARED_TICK = {"id": "R1.play.shared-tick", "op": "play", "args": {"t": 13.0, "D": 7.0},
               "outcome": "success"}


def session(command, cases):
    entries = [{key: case[key] for key in ("id", "op", "args")} for case in cases]
    raw = protocol.dumps(protocol.batch("requests", entries))
    requests = protocol.read_requests(raw)
    output = protocol.invoke(command, raw)
    responses = protocol.read_responses(output, [entry["id"] for entry in entries])
    return requests, responses, output


def verify_session(command, cases, emit=print):
    repeated = [case | {"id": "repeat." + case["id"]} for case in reversed(cases)]
    expanded = cases + repeated + [SHARED_TICK]
    requests, responses, output = session(command, expanded)
    counts = Counter()
    verified = []
    for case, request, response in zip(expanded, requests, responses):
        expected = case["outcome"]
        outcome, inputs, _ = verifier.expectation(request)
        if outcome != expected:
            raise RuntimeError(f"{case['id']}: declared outcome {expected} differs from oracle {outcome}")
        try:
            result = verifier.verify_reply(request, response)
        except verifier.Rejected as error:
            counts["rejected"] += 1
            counts["success-rejected" if expected == "success" else "category-errors"] += 1
            emit(f"FAIL candidate {case['id']} expected={expected} response={response.get('category', response['status'])}"
                 f" reason={error.reason} category={error.category}")
        except oracle.UnresolvedRounding as error:
            counts["unresolved"] += 1
            emit(f"UNRESOLVED oracle {case['id']} {error}")
        else:
            counts[result] += 1
            if result == "success":
                verified.append((request, inputs, response["value"]))
            emit(f"PASS candidate {case['id']} {result}")
    emit(f"candidate cases={len(cases)} corpus-evaluations={len(cases) + len(repeated)}"
         f" history-probes=1 evaluations={len(expanded)} success={counts['success']}"
         f" invalid-input={counts['invalid-input']} internal-invariant={counts['internal-invariant']}"
         f" success-rejected={counts['success-rejected']} category-errors={counts['category-errors']}"
         f" oracle-unresolved={counts['unresolved']}")
    if counts["rejected"] or counts["unresolved"]:
        raise RuntimeError("candidate verification did not pass")
    checked = verifier.check_history(verified)
    emit(f"PASS history repeated-input groups={checked}")
    # The strict read above has already accepted the wire data. Retain the original
    # JSON number encodings supported by the serializer for the mutation driver.
    raw_responses = json.loads(output)["responses"]
    return dict(zip((request["id"] for request in requests), requests)), {
        response["id"]: response for response in raw_responses
    }, output


def load_cases():
    for name, content in corpus.artifacts().items():
        if (corpus.DIRECTORY / name).read_bytes() != content:
            raise RuntimeError(f"artifact reproduction differs: {name}")
    return json.loads((corpus.DIRECTORY / "corpus.json").read_bytes())["cases"]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_subparsers(dest="mode", required=True)
    modes.add_parser("selfcheck", help="reproduce the Phase 3A author controls")
    candidate = modes.add_parser("candidate", help="check the corpus against an external subprocess")
    candidate.add_argument("command", nargs=argparse.REMAINDER)
    options = parser.parse_args()
    try:
        cases = load_cases()
        if options.mode == "selfcheck":
            from selfcheck import check
            check(cases, verify_session)
        else:
            if not options.command or options.command[0] != "--" or len(options.command) == 1:
                parser.error("candidate requires -- followed by executable and arguments")
            print(f"verifier-qualification external candidate {protocol.PROTOCOL} {protocol.SPECIFICATION}")
            verify_session(options.command[1:], cases)
    except protocol.ProtocolError as error:
        print(f"FAIL protocol/{error}", file=sys.stderr)
        return 2
    except protocol.TransportError as error:
        print(f"FAIL transport/{error}", file=sys.stderr)
        return 2
    except verifier.HistoryMismatch as error:
        print(f"FAIL history/{error}", file=sys.stderr)
        return 1
    except (RuntimeError, verifier.Rejected) as error:
        print(f"FAIL {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
