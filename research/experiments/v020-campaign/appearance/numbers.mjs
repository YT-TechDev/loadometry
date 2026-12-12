import assert from "node:assert/strict";
import {derive,mix,sizes} from "./appearance.mjs";
import {geometryBounds} from "./geometry.mjs";
assert.deepEqual(derive("#007DA8",1),["#007da8"]);
import {inspectWave} from "./wave-oracle.mjs";
import {openSync,writeSync,closeSync} from "node:fs";
assert.deepEqual(derive("#808080",3),["#434343","#808080","#cacaca"]);
assert.throws(()=>derive("transparent",3),TypeError);
assert.throws(()=>derive("#abcd0000",3),TypeError);
assert.equal(mix("#000000","#ffffff",0.5),"#808080");
assert.throws(()=>mix("#000000","#ffffff",NaN),RangeError);
const bounds=geometryBounds();
for(const row of bounds) assert(row.min>0&&row.max<200,JSON.stringify(row));
const raw=process.argv[2] ? openSync(process.argv[2],"wx") : null;
try {
  const emit=raw===null ? undefined : hit=>writeSync(raw,JSON.stringify(hit)+"\n");
  const depth=sizes.flatMap(size=>Array.from({length:8},(_,i)=>inspectWave(i/8,size,emit)));
  assert.equal(depth.length,40);
  const sums=Object.fromEntries(Object.keys(depth[0]).slice(4).map(key=>[key,depth.reduce((n,row)=>n+row[key],0)]));
  assert.deepEqual([sums.total,sums.empty,sums.single,sums.tie,sums.overlap],[965120,742876,162556,0,59688]);
  assert.deepEqual([sums.mismatch,sums.reversedMismatch,sums.edgeOverlap,sums.cleanOverlap,sums.cleanMismatch,sums.cleanReversedMismatch],[0,59688,29,59659,0,59659]);
  assert.deepEqual([sums.originalMismatch,sums.originalReversedMismatch,sums.originalNonpositiveIntersections],[9398,50875,5932]);
  for (const row of depth) {
    assert.equal(row.total,row.empty+row.single+row.tie+row.overlap);
    assert.equal(row.overlap,row.cleanOverlap+row.edgeOverlap);
  }
  console.log(JSON.stringify({schema:"loadometry.phase-8c-q-r1.v1",waveVerdict:"PASS FOR TESTED SAMPLES",bounds,sums,depth},null,2));
} finally {
  if(raw!==null)closeSync(raw);
}
