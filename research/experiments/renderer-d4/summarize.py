"""Summarize D4 JSONL results into Markdown tables. Usage:
python3 -B summarize.py research/evidence/phase-4d-d4/raw
"""
import json
import statistics as st
import sys
from pathlib import Path

raw = Path(sys.argv[1])


def load(name):
    path = raw / name
    if not path.exists():
        return []
    return [json.loads(line) for line in path.read_text().splitlines() if line]


def label(w):
    parts = [f"{w['count']}x" + (w.get("only") or "mixed")]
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


def frame_table(rows, title):
    print(f"\n### {title}\n")
    print("| Workload | Variant | rAF p50/p95 ms | >20 ms | Task/frame ms | Script | Style | Layout | Browser CPU/frame ms | Callbacks/frame | Callback sum p50/p95 ms | Input delay p50/p95 | Input→next frame p50/p95 | DOM nodes | Errors |")
    print("| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- | --- | ---: | ---: |")
    for r in rows:
        cdp = r.get("cdpPerFrameMs") or {}
        cb = r.get("perFrameCallbackSum") or {}
        ri = r["rafInterval"] or {}
        idl = r.get("inputDelay") or {}
        nxt = r.get("inputToNextFrame") or {}
        print(
            f"| {label(r['workload'])} | {r.get('candidate','baseline')}/{r['variant']} | {fmt(ri.get('p50'))}/{fmt(ri.get('p95'))} | {r['intervalsOver20']} | "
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


def init_table(name, title):
    rows = [r for r in load(name) if r["kind"] == "init"]
    if not rows:
        return
    env = next(r for r in load(name) if r["kind"] == "environment")
    print(f"\n### {title} ({env['engine']} {env['browserVersion']}, Wasm cache `{rows[0].get('wasmCache')}`)\n")
    print("| Instances | Variant | Runs | Cold last-instance ms, median [min–max] | Warm last-instance ms, median [min–max] | Compile+fetch per activation p50 (cold/warm) | Instantiate max | Wasm requests per run |")
    print("| --- | --- | ---: | --- | --- | --- | ---: | ---: |")
    for lab in ("single", "mixed6", "mixed32"):
        for v in sorted({r["variant"] for r in rows}):
            rs = [r for r in rows if r["label"] == lab and r["variant"] == v]
            if not rs:
                continue
            cold = [r["cold"]["firstSubmission"]["max"] for r in rs]
            warm = [w["firstSubmission"]["max"] for r in rs for w in r["warm"]]
            comp = [r["cold"]["compile"]["p50"] for r in rs if r["cold"].get("compile")]
            wcomp = [w["compile"]["p50"] for r in rs for w in r["warm"] if w.get("compile")]
            inst = [r["cold"]["instantiate"]["max"] for r in rs if r["cold"].get("instantiate")]
            print(
                f"| {lab} | {rs[0].get('candidate','baseline')}/{v} | {len(rs)} | {st.median(cold):.1f} [{min(cold):.1f}–{max(cold):.1f}] | {st.median(warm):.1f} [{min(warm):.1f}–{max(warm):.1f}] | "
                + (f"{st.median(comp):.1f} / {st.median(wcomp):.1f}" if comp else "—")
                + f" | {fmt(st.median(inst)) if inst else '—'} | {rs[0]['wasmRequests']} |"
            )


if __name__ == "__main__":
    print("# Phase 4D-D4 generated tables\n")
    print("Generated by `python3 -B research/experiments/renderer-d4/summarize.py research/evidence/phase-4d-d4/raw`.")
    print("Headless software-browser observations; see README.md for conditions and limitations.")
    print("Task, Script, Style and Layout are Chromium CDP main-thread totals per app rAF frame.")
    print("Browser CPU is user+system time of all browser processes per frame (10 ms tick).")
    for f in sorted(raw.glob("init-*.jsonl")):
        init_table(f.name, f.stem)
    for f in sorted(raw.glob("frame-*.jsonl")) + sorted(raw.glob("compare-*.jsonl")):
        rows = [r for r in load(f.name) if r["kind"] == "frame"]
        if not rows:
            continue
        frame_table(rows, f.stem)
        if any(r["variant"].endswith("probe") for r in rows):
            stage_table(rows, f.stem + " stages (µs per update callback)")
