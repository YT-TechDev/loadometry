#!/usr/bin/env bash
# SVG versus research Canvas 2D with total browser-process CPU accounting.
set -euo pipefail
dir=research/experiments/renderer-d4
raw=${D4_RAW:-research/evidence/phase-4d-d4/raw}
for engine in chromium firefox webkit; do
  output="$raw/compare-canvas-cpu-$engine.jsonl"
  : > "$output"
  for r in 0 1; do
    if ((r % 2 == 0)); then order="plain canvas"; else order="canvas plain"; fi
    for variant in $order; do
      node $dir/measure.mjs frame "$engine" "$variant" catalog-cpu 1 |
        sed "s/\"repeat\":0/\"repeat\":$r/" >> "$output"
    done
  done
done
