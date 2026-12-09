"""Summarize D4 JSONL results into Markdown tables. Usage:
python3 -B summarize.py research/evidence/phase-4d-d4/raw

The output depends only on the raw files, so regeneration is deterministic.
"""
import json
import statistics as st
import sys
from pathlib import Path

# Mirrors app.js: mount() assigns `only` to every slot, otherwise it cycles
# the six presets, or the four D3 catalog presets when `catalog` is set.
PRESETS = ("block", "orbit", "helix", "crystal", "wave", "particle")
CATALOG = PRESETS[2:]


def presets_of(w):
    """Presets actually mounted for a frame workload, in slot order."""
    if w.get("configs"):
        return [c["preset"] for c in w["configs"][: w["count"]]]
    if w.get("only"):
        return [w["only"]] * w["count"]
    cycle = CATALOG if w.get("catalog") else PRESETS
    return [cycle[i % len(cycle)] for i in range(w["count"])]


def workload_class(w):
    """empty, single:<preset>, catalog4, mixed6 or partial:<presets>."""
    mounted = presets_of(w)
    distinct = sorted(set(mounted), key=PRESETS.index)
    if not mounted:
        return "empty"
    if len(distinct) == 1:
        return "single:" + distinct[0]
    if tuple(distinct) == CATALOG:
        return "catalog4"
    if tuple(distinct) == PRESETS:
        return "mixed6"
    return "partial:" + "+".join(distinct)


def label(w):
    kind = workload_class(w)
    if kind == "empty":
        parts = ["empty control"]
    else:
        parts = [f"{w['count']}× " + kind.removeprefix("single:")]
    size = w.get("size", [48, 48])
    parts.append(f"{size[0]}x{size[1]}")
    if w.get("dpr", 1) != 1:
        parts.append(f"DPR{w['dpr']}")
    for key in ("camera", "particleCount"):
        if w.get(key):
            parts.append(f"{key}={w[key]}")
    if w.get("reduced"):
        parts.append("reduced")
    if w.get("still"):
        parts.append("still")
    if w.get("action"):
        parts.append("action=" + str(w["action"][0]))
    return " ".join(parts)


def fmt(value, digits=2):
    return "—" if value is None else f"{value:.{digits}f}"


def load(raw, name):
    path = raw / name
    if not path.exists():
        return []
    return [json.loads(line) for line in path.read_text().splitlines() if line]


def frame_table(rows, title):
    print(f"\n### {title}\n")
    print("| Workload | Variant | Repeat | rAF p50/p95 ms | >20 ms | Task/frame ms | Script | Style | Layout | Matching-process CPU per rAF interval ms | Callbacks/frame | Callback sum p50/p95 ms | Input delay p50/p95 | Input→next frame p50/p95 | DOM nodes | Errors |")
    print("| --- | --- | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- | --- | ---: | ---: |")
    for r in rows:
        cdp = r.get("cdpPerFrameMs") or {}
        cb = r.get("perFrameCallbackSum") or {}
        ri = r["rafInterval"] or {}
        idl = r.get("inputDelay") or {}
        nxt = r.get("inputToNextFrame") or {}
        print(
            f"| {label(r['workload'])} | {r.get('candidate','baseline')}/{r['variant']} | {r.get('repeat', 0)} | {fmt(ri.get('p50'))}/{fmt(ri.get('p95'))} | {r['intervalsOver20']} of {r['frames']} | "
            f"{fmt(cdp.get('TaskDuration'))} | {fmt(cdp.get('ScriptDuration'))} | {fmt(cdp.get('RecalcStyleDuration'))} | {fmt(cdp.get('LayoutDuration'))} | {fmt(r.get('browserCpuMsPerFrame'))} | "
            f"{fmt(r.get('callbacksPerFrame'), 1) if 'callbacksPerFrame' in r else '—'} | {fmt(cb.get('p50'))}/{fmt(cb.get('p95'))} | "
            f"{fmt(idl.get('p50'))}/{fmt(idl.get('p95'))} | {fmt(nxt.get('p50'))}/{fmt(nxt.get('p95'))} | {r.get('domNodes') or '—'} | {len(r['errors'])} |"
        )


def stage_table(rows, title):
    print(f"\n### {title}\n")
    print("| Workload | Candidate | Track | Wasm | Decode/other evaluate | Admit | Prepare | Stage | Publish | Callback mean | Callback p95 |")
    print("| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |")
    for r in rows:
        if not r["variant"].endswith("probe"):
            continue
        s = r.get("stages") or {}
        if "callback" not in s:
            print(f"| {label(r['workload'])} | {r.get('candidate','baseline')} | no recurring callbacks ({s and sum(v['count'] for v in s.values())} probe events) |||||||||")
            continue
        n = s["callback"]["count"]

        def per(name):
            # Mean per update callback, in microseconds.
            entry = s.get(name)
            return 0 if not entry else entry["perCallbackMean"] * entry["count"] / n * 1000

        ev = per("evaluate") - per("wasm") - per("track")
        print(
            f"| {label(r['workload'])} | {r.get('candidate','baseline')} | {per('track'):.1f} | {per('wasm'):.1f} | {ev:.1f} | {per('admit'):.1f} | {per('prepare'):.1f} | {per('stage'):.1f} | {per('publish'):.1f} | "
            f"{s['callback']['perCallbackMean']*1000:.1f} | {s['callback']['dist']['p95']*1000:.0f} |"
        )


def span(values, digits=1):
    return f"{st.median(values):.{digits}f} [{min(values):.{digits}f}–{max(values):.{digits}f}]"


def init_table(raw, name, title):
    records = load(raw, name)
    rows = [r for r in records if r["kind"] == "init"]
    if not rows:
        return
    env = next(r for r in records if r["kind"] == "environment")
    print(f"\n### {title} ({env['engine']} {env['browserVersion']}, Wasm cache `{rows[0].get('wasmCache')}`)\n")
    print("| Instances | Variant | Runs | Presets | Cold runs, ms | Cold median [min–max] | Warm median [min–max] (3 rounds per run) | Compile+fetch span per activation p50, cold / warm | Instantiate per-run max, cold median [min–max] | Instantiate max, warm | Wasm requests per run (cold + 3 warm) |")
    print("| --- | --- | ---: | --- | --- | --- | --- | --- | --- | ---: | --- |")
    for lab in ("single", "mixed6", "mixed32"):
        for v in sorted({r["variant"] for r in rows}):
            rs = sorted((r for r in rows if r["label"] == lab and r["variant"] == v), key=lambda r: r["repeat"])
            if not rs:
                continue
            cold = [r["cold"]["firstSubmission"]["max"] for r in rs]
            warm = [w["firstSubmission"]["max"] for r in rs for w in r["warm"]]
            comp = [r["cold"]["compile"]["p50"] for r in rs if r["cold"].get("compile")]
            wcomp = [w["compile"]["p50"] for r in rs for w in r["warm"] if w.get("compile")]
            inst = [r["cold"]["instantiate"]["max"] for r in rs if r["cold"].get("instantiate")]
            winst = [w["instantiate"]["max"] for r in rs for w in r["warm"] if w.get("instantiate")]
            requests = sorted({r["wasmRequests"] for r in rs})
            presets = ", ".join(r["preset"] for r in rs) if lab == "single" else "mixed six"
            print(
                f"| {lab} | {rs[0].get('candidate','baseline')}/{v} | {len(rs)} | {presets} | {', '.join(f'{c:.1f}' for c in cold)} | {span(cold)} | {span(warm)} | "
                + (f"{st.median(comp):.1f} / {st.median(wcomp):.1f}" if comp else "—")
                + f" | {span(inst, 2) if inst else '—'} | {fmt(max(winst)) if winst else '—'} | {'–'.join(map(str, requests))} |"
            )


def main(raw):
    print("# Phase 4D-D4 generated tables\n")
    print("Generated by `python3 -B research/experiments/renderer-d4/summarize.py research/evidence/phase-4d-d4/raw`.")
    print("Headless software-browser observations; see README.md for conditions, trial counts and limitations.")
    print("Workloads: `empty control` mounts nothing; `N× <preset>` mounts one preset; `catalog4` cycles Helix, Crystal, Wave and Particle; `mixed6` cycles all six presets.")
    print("Task, Script, Style and Layout are Chromium CDP main-thread totals per observed application rAF interval.")
    print("Matching-process CPU is the change in user+system ticks (assumed CLK_TCK 100, so 10 ms granularity) summed over Linux processes whose command line contains `pw-browsers`, divided by observed application rAF intervals. It is not main-thread, GPU or presentation time, and process ownership is not verified; see README.md.")
    print("Init compile+fetch and instantiate columns come from probe variants only.")
    for f in sorted(raw.glob("init-*.jsonl")):
        init_table(raw, f.name, f.stem)
    for f in sorted(raw.glob("frame-*.jsonl")) + sorted(raw.glob("compare-*.jsonl")):
        rows = [r for r in load(raw, f.name) if r["kind"] == "frame"]
        if not rows:
            continue
        frame_table(rows, f.stem)
        if any(r["variant"].endswith("probe") for r in rows):
            stage_table(rows, f.stem + " stages (µs per update callback)")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
