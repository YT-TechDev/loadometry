#!/usr/bin/env bash
# Matched candidate comparisons after run-baseline.sh. Each repeat alternates
# the baseline/candidate order (AB, BA, ...) in fresh browser contexts.
set -euo pipefail
dir=research/experiments/renderer-d4
raw=${D4_RAW:-research/evidence/phase-4d-d4/raw}
mkdir -p "$raw"

pair() { # engine matrix repeats baseline candidate output
  local engine=$1 matrix=$2 repeats=$3 a=$4 b=$5 output=$6
  : > "$output"
  for ((r = 0; r < repeats; r++)); do
    if ((r % 2 == 0)); then order="$a $b"; else order="$b $a"; fi
    for variant in $order; do
      node $dir/measure.mjs frame "$engine" "$variant" "$matrix" 1 |
        sed "s/\"repeat\":0/\"repeat\":$r/" >> "$output"
    done
  done
}

# Canvas 2D research presentation against SVG on the four catalog presets.
for engine in chromium firefox webkit; do
  pair $engine catalog 3 plain canvas "$raw/compare-canvas-$engine.jsonl"
done
pair chromium catalog-expand 2 plain canvas "$raw/compare-canvas-expand-chromium.jsonl"
for engine in chromium firefox webkit; do
  pair $engine catalog-probe 1 probe canvas-probe "$raw/compare-canvas-$engine-probe.jsonl"
done

# Redundant SVG attribute write elision.
pair chromium attr 3 plain attrcache "$raw/compare-attrcache-chromium.jsonl"
pair chromium attr 1 probe attrcache-probe "$raw/compare-attrcache-chromium-probe.jsonl"
for engine in firefox webkit; do
  pair $engine attr 1 plain attrcache "$raw/compare-attrcache-$engine.jsonl"
done

# Per-factory compiled-module sharing (initialization only).
for engine in chromium firefox webkit; do
  node $dir/measure.mjs init "$engine" 5 modshare > "$raw/init-modshare-$engine.jsonl"
done
