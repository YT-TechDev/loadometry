import test from "node:test";
import assert from "node:assert/strict";
import {cameraZ,focal,project,renderRefinement} from "./geometry.mjs";
import {classify,planeParameter,prepareFace,rayFor,waveSample} from "./wave-oracle.mjs";

const quad=(z,x=0,k=0)=>[[-1,-1],[1,-1],[1,1],[-1,1]].map(([a,b])=>[a+x,b,z+k*a]);
const face=(z,id,x=0,k=0)=>prepareFace(quad(z,x,k),id);
const close=(a,b,tolerance=1e-10)=>assert.ok(Math.abs(a-b)<tolerance,`${a} ≠ ${b}`);

test("focal × cameraZ and screen-Y inversion round-trip 3D points",()=>{
  close(focal*cameraZ,313.5);
  for(const p of [[.8,-.7,1.4],[-1,.4,-2],[0,0,0],[.1,.2,5.6]]){
    const [u,v]=project(p),d=rayFor(u,v),t=cameraZ-p[2];
    [t*d[0],t*d[1],cameraZ+t*d[2]].forEach((v,i)=>close(v,p[i]));
  }
});
test("isolated finite face and parameter",()=>{const s=classify([face(0,0)]);assert.equal(s.kind,"single");close(s.hits[0].t,5.7);});
test("nonoverlapping squares select distinct finite faces",()=>{
  const f=[face(0,0),face(0,1,3)];assert.equal(classify(f,100).near,0);assert.equal(classify(f,265).near,1);
  assert.equal(classify(f,205).kind,"empty");  // would hit both infinite planes
});
test("parallel overlap selects the nearer face",()=>{
  const s=classify([face(0,0),face(1,1)]);assert.equal(s.kind,"overlap");assert.equal(s.near,1);close(s.hits[1].t,4.7);
});
test("intersecting slopes exchange front face across the image",()=>{
  const f=[face(0,0,0,-.5),face(0,1,0,.5)];
  assert.equal(classify(f,80).near,0);assert.equal(classify(f,120).near,1);
});
test("reverse order changes painter output, not the geometric winner",()=>{
  const s=classify([face(1,1),face(0,0)]);assert.equal(s.near,1);assert.equal(s.paint,0);
});
test("ties are not admitted, including a subthreshold depth difference",()=>{
  for(const z of [0,1e-10])assert.equal(classify([face(0,0),face(z,1)]).kind,"tie");
  assert.equal(classify([face(0,0),face(1e-8,1)]).kind,"overlap");
});
test("near outer edge excluded without dropping clean hits",()=>{
  const f=[face(0,0),face(1,1),face(2,2)];
  const s=classify(f,155-.005);
  assert.equal(s.edge,true);assert.deepEqual(s.hits.map(h=>h.id),[1,2]);assert.equal(s.full.length,3);
  assert.equal(classify([f[0]],155).kind,"empty");
  assert.equal(classify([f[0]],155-.02).kind,"single");
});
test("t=0 and t<0 are rejected",()=>{
  for(const z of [cameraZ,cameraZ+.5]) assert.equal(planeParameter([0,0,z],[0,0,1],rayFor(100,100)),null);
  assert.equal(face(7,0),null);
});
test("degenerate, nonplanar, parallel and back-facing faces are rejected",()=>{
  assert.equal(prepareFace(Array(4).fill([0,0,0]),0),null);
  const p=quad(0);p[3][2]=.2;assert.equal(prepareFace(p,0),null);
  assert.equal(planeParameter([0,0,0],[1,0,0],rayFor(100,100)),null);
  assert.equal(classify([prepareFace(quad(0).reverse(),0)]).kind,"empty");
});

for(const [size,phase,c,r,back,front,expectedGap] of [
  [96,0,25,52,33,70,.80563],[160,.25,83,77,13,46,.44150],[288,.5,195,153,19,52,.43274],
]){
  test(`independent counterexample: ${size}px phase ${phase}`,()=>{
    const u=(c+.5)*200/size,v=(r+.5)*200/size;
    const {faces,frame,ordered,oldRay}=waveSample(phase,size);
    const s=classify(faces,u,v);
    assert.equal(s.edge,false);assert.deepEqual(s.hits.map(h=>h.id),[back,front]);
    assert.equal(s.near,front);assert.equal(s.paint,s.near);assert.equal(s.reverse,back);
    close(s.gap,expectedGap,5.1e-6);
    const d=oldRay(u,v);
    const old=ids=>ids.map(id=>{const {normal:n,center:p}=frame.faces[id];return [id,(n[0]*p[0]+n[1]*p[1]+n[2]*(p[2]-cameraZ))/(n[0]*d[0]+n[1]*d[1]+n[2]*d[2])];}).sort((a,b)=>a[1]-b[1]);
    const bad=old([back,front]);assert.equal(bad[0][0],back);assert.ok(bad.every(([,t])=>t>0));
    // Test actual append order in the research SVG sketch, not only the sorter.
    const originalDocument=globalThis.document;
    try {
      globalThis.document={createElementNS:()=>({attrs:{},children:[],setAttribute(k,v){this.attrs[k]=v;},append(c){this.children.push(c);}})};
      const svg=renderRefinement("wave",{replaceChildren(){}},phase,size);
      const byId=id=>ordered.find(f=>f.id===id).projected.map(([x,y])=>`${x.toFixed(3)},${y.toFixed(3)}`);
      const at=id=>svg.children.findIndex(p=>p.attrs.d==="M"+byId(id).join("L")+"Z");
      assert.ok(at(back)>=0&&at(front)>at(back));
    } finally {globalThis.document=originalDocument;}
  });
}
