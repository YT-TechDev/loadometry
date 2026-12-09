#!/usr/bin/env bash
# Sequential D3 baseline campaign. Run from the repository root after building
# the orbit-d1 Wasm artifact and installing the locked Playwright engines.
set -euo pipefail
dir=research/experiments/renderer-d4
raw=${D4_RAW:-research/evidence/phase-4d-d4/raw}
mkdir -p "$raw"
node $dir/measure.mjs footprint > "$raw/footprint.jsonl"
for engine in chromium firefox webkit; do
  node $dir/measure.mjs init $engine 5 > "$raw/init-$engine.jsonl"
done
D4_WASM_CACHE="max-age=3600" node $dir/measure.mjs init chromium 3 > "$raw/init-chromium-cacheable.jsonl"
for engine in chromium firefox webkit; do
  for variant in plain probe; do
    node $dir/measure.mjs frame $engine $variant core 1 > "$raw/frame-core-$engine-$variant.jsonl"
  done
done
for variant in plain probe; do
  node $dir/measure.mjs frame chromium $variant expand 1 > "$raw/frame-expand-chromium-$variant.jsonl"
done
node $dir/measure.mjs frame chromium probe conditions 1 > "$raw/frame-conditions-chromium-probe.jsonl"
