"""Summarize one engine per raw capture using trial-level medians and IQRs."""

import argparse
from collections import Counter
import gzip
import json
from pathlib import Path
from statistics import median, quantiles


def dist(values):
    data = list(values)
    if not data:
        return None
    quartiles = quantiles(data, n=4, method="inclusive") if len(data) > 1 else [data[0]] * 3
    return {"n": len(data), "median": median(data), "q1": quartiles[0], "q3": quartiles[2]}


def mark_delta(run, end, start, final=False):
    marks = run["marks"]
    endpoint = max if final else min
    return endpoint(marks[end]) - min(marks[start])


def startup(rows, phase):
    reports = [row[phase] for row in rows]
    deltas = {
        "appJs": ("appJsEnd", "appJsStart"),
        "evaluatorJs": ("evaluatorJsEnd", "evaluatorJsStart"),
        "instantiate": ("instantiateEnd", "instantiateStart"),
        "bind": ("bindEnd", "instantiateEnd"),
        "requestToDue": ("delayGate", "requestAccepted"),
        "hostScheduleLateness": ("delayGate", "deadline"),
        "requestToPose": ("validPose", "requestAccepted"),
        "requestToSvg": ("svgSubmission", "requestAccepted"),
        "navigationIntentToSvg": ("svgSubmission", "appJsStart"),
    }
    result = {
        key: dist(
            mark_delta(row, end, start)
            for row in reports
            if end in row["marks"] and start in row["marks"]
        )
        for key, (end, start) in deltas.items()
    }
    result["requestToLastSvg"] = dist(
        mark_delta(row, "svgSubmission", "requestAccepted", final=True) for row in reports
    )
    for key in ["fetchMs", "digestMs", "compileMs"]:
        result[key] = dist(row["compilation"][key] for row in reports if row["compilation"])
    return result


def frame_metrics(window):
    frames = [sample[1] for sample in window["frames"]]
    gaps = [right - left for left, right in zip(frames, frames[1:])]
    return {
        "probeFrames": len(frames),
        "medianGap": median(gaps),
        "maxGap": max(gaps),
    }


def stats_by_key(dictionaries):
    return {
        key: dist(row[key] for row in dictionaries if key in row and row[key] is not None)
        for key in dict.fromkeys(key for row in dictionaries for key in row)
    }


def responsive(window, kind):
    records = [event for event in window["inputs"] if event["kind"] == kind]
    latency = [
        event["commit"] - event["eventTimestamp"]
        for event in records
        if event["commit"] >= event["eventTimestamp"]
    ]
    return {
        "timestampToCommit": median(latency) if latency else None,
        "validTimestamps": len(latency),
        "dispatchToHandler": median(event["handler"] - event["dispatch"] for event in records),
        "handlerToCommit": median(event["commit"] - event["handler"] for event in records),
        "dispatchToCommit": median(event["commit"] - event["dispatch"] for event in records),
    }


def main_thread(window):
    if window["cdp"] is None:
        return {}
    deltas = window["cdp"]["delta"]
    seconds = deltas["Timestamp"]
    return {
        key: value * 1000 / seconds
        for key, value in deltas.items()
        if key.endswith("Duration") and seconds > 0
    }


def steady(rows):
    windows = [row["steady"] for row in rows]
    return {
        "frames": stats_by_key([frame_metrics(window) for window in windows]),
        "typing": stats_by_key([responsive(window, "typing") for window in windows]),
        "button": stats_by_key([responsive(window, "button") for window in windows]),
        "mainThreadMsPerSecond": stats_by_key([main_thread(window) for window in windows]),
        "longTasks": sum(len(window["longTasks"]) for window in windows)
        if windows[0]["longTasks"] is not None else None,
    }


def per_frame(window):
    callbacks = window["callbacks"]
    browser_frames = Counter(c[0] for c in callbacks)
    stage_totals = {key: sum(values) for key, values in window["samples"].items()}
    return {
        **{key: total / len(browser_frames) for key, total in stage_totals.items()},
        "nativeCallbacksPerFrame": len(callbacks) / len(browser_frames),
        "callbackMs": sum(end - start for _, start, end in callbacks) / len(browser_frames),
        "svgPreparationAndStageShare": (
            (stage_totals["geometry"] + stage_totals["svgStage"]) / sum(end - start for _, start, end in callbacks)
            if sum(end - start for _, start, end in callbacks) > 0 else None
        ),
    }


def visual(rows, label):
    observed = []
    for row in rows:
        sample = row[label]
        if sample["bracket"] is None:
            continue
        if label in ("cold", "warm"):
            reference = min(sample["startup"]["marks"]["requestAccepted"])
        else:
            reference = sample["event"]["dispatch"]
        left, right = sample["bracket"]
        observed.append({"blankLower": left - reference, "nonblankUpper": right - reference, "width": right - left})
    return {"attempted": len(rows), "observed": len(observed), **stats_by_key(observed)}


def summarize(data):
    primary = {}
    for count in [0, 1, 8, 32]:
        rows = [row for row in data["primary"] if row["count"] == count]
        primary[count] = steady(rows)
        if count:
            primary[count].update({phase: startup(rows, phase) for phase in ["cold", "warm"]})
    paired_inputs = {}
    for count in [1, 8, 32]:
        differences = {}
        for kind in ["typing", "button"]:
            pairs = {}
            for row in data["primary"]:
                if row["count"] in [0, count]:
                    pairs.setdefault(row["block"], {})[row["count"]] = responsive(row["steady"], kind)["timestampToCommit"]
            differences[kind] = dist(
                pair[count] - pair[0] for pair in pairs.values() if None not in pair.values()
            )
        paired_inputs[count] = differences
    cost = {}
    for count in [1, 8, 32]:
        rows = [row for row in data["diagnostics"] if row["count"] == count]
        by_profile = {profile: [row for row in rows if row["profile"] == profile] for profile in ["minimal", "cost"]}
        cost[count] = {key: steady(value) for key, value in by_profile.items()}
        cost[count]["instrumentedMsPerFrame"] = stats_by_key([per_frame(row["steady"]) for row in by_profile["cost"]])
    quiet = {}
    for kind in ["text", "reduce", "static", "inactive"]:
        quiet[kind] = steady([row for row in data["quiet"] if row["kind"] == kind])
    capture = {
        count: {label: visual([row for row in data["visual"] if row["count"] == count], label)
                for label in ["cold", "warm", "typing", "button"]}
        for count in [1, 32]
    }
    transfers = {
        row["encoding"]: {
            "serverEncodedBody": sum(r["headers"]["Content-Length"] for r in row["requests"]),
            "browserEncodedBody": sum(r["encoded"] for r in row["entries"]),
            "browserTransfer": sum(r["transfer"] for r in row["entries"]),
            "contentEncodings": dict(Counter(r["coding"] for r in row["requests"])),
        }
        for row in data["transfers"]
    }
    return {
        "engine": data["engine"], "version": data["primary"][0]["version"], "counts": data["counts"],
        "primary": primary, "pairedInputsTimestampToCommit": paired_inputs, "diagnostics": cost,
        "quiet": quiet, "capture": capture, "transfers": transfers,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("capture", type=Path, nargs="+")
    options = parser.parse_args()
    reports = []
    for path in options.capture:
        with gzip.open(path, "rt", encoding="utf-8") as source:
            data = json.load(source)
        if "failure" in data or "completedAt" not in data:
            raise SystemExit(f"Incomplete campaign: {path}")
        reports.append(summarize(data))
    print(json.dumps(reports, indent=2))


if __name__ == "__main__":
    main()
