import { cameraZ, focal, view, project, labFrame, waveFaces } from "./geometry.mjs";

const origin = [0, 0, cameraZ];
const sub = (a,b) => a.map((v,i) => v-b[i]);
const dot = (a,b) => a.reduce((s,v,i) => s+v*b[i],0);
const cross = ([a,b,c],[d,e,f]) => [b*f-c*e,c*d-a*f,a*e-b*d];
const norm = a => Math.hypot(...a);
const unit = a => a.map(v => v/norm(a));
const EPS = 1e-11;     // Lab-scale numerical boundary, not a raster tolerance.
const PARALLEL = 1e-12;
export const EDGE_CUT = 0.01; // viewBox units; outer face edges only.
export const DEPTH_TIE = 1e-9; // ray parameter t = cameraZ - hitZ.

export function rayFor(u,v) {
  const focalPlane = focal*cameraZ;
  return [(u-view/2)/focalPlane,(view/2-v)/focalPlane,-1];
}

// Wave input is convex, consistently wound planar quads in front of the camera.
export function prepareFace(points,id) {
  if (points.length!==4 || points.some(p=>p.length!==3||!p.every(Number.isFinite))) return null;
  if (points.some(p=>p[2]>=cameraZ)) return null;
  const area = cross(sub(points[1],points[0]),sub(points[2],points[0]));
  if (!(norm(area)>PARALLEL)) return null;
  const normal=unit(area);
  if (Math.abs(dot(normal,sub(points[3],points[0])))>EPS) return null;
  const inwards=[];
  for(let i=0;i<4;i++){
    const edge=sub(points[(i+1)%4],points[i]);
    if (!(norm(edge)>PARALLEL)) return null;
    const inward=cross(normal,unit(edge));
    if(points.some(p=>dot(inward,sub(p,points[i])) < -EPS)) return null;
    inwards.push(inward);
  }
  const projected=points.map(project);
  if(projected.some(p=>!p.every(Number.isFinite)))return null;
  const x=projected.map(p=>p[0]),y=projected.map(p=>p[1]);
  return {id,points,normal,inwards,projected,bounds:[Math.min(...x),Math.max(...x),Math.min(...y),Math.max(...y)]};
}

export function planeParameter(point,normal,direction) {
  const denominator=dot(normal,direction);
  // A front-face ray moves against the outward normal.
  if(!Number.isFinite(denominator)||denominator>=-PARALLEL)return null;
  const t=dot(normal,sub(point,origin))/denominator;
  return Number.isFinite(t)&&t>0 ? t : null;
}

function intersect(face,u,v,direction) {
  const [l,r,b,h]=face.bounds;
  if(u<l-EPS||u>r+EPS||v<b-EPS||v>h+EPS)return null;
  const t=planeParameter(face.points[0],face.normal,direction);
  if(t===null)return null;
  const point=origin.map((x,i)=>x+t*direction[i]);
  // Test the actual plane intersection against all four finite 3D boundaries.
  if(face.inwards.some((n,i)=>dot(n,sub(point,face.points[i])) < -EPS))return null;
  const margin=Math.min(...face.projected.map(([a,b],i)=>{
    const [c,d]=face.projected[(i+1)%4];
    return Math.abs((c-a)*(v-b)-(d-b)*(u-a))/Math.hypot(c-a,d-b);
  }));
  return {id:face.id,t,margin};
}

export function classify(faces,u=100,v=100) {
  const hits=[], full=[];
  const dir=rayFor(u,v);
  for(const face of faces){
    const hit=intersect(face,u,v,dir);
    if(!hit)continue;
    full.push(hit);
    if(hit.margin>EDGE_CUT)hits.push(hit);
  }
  const ordered=[...hits].sort((a,b)=>a.t-b.t);
  const gap=hits.length>=2 ? ordered[1].t-ordered[0].t : null;
  const edge=full.length!==hits.length;
  const kind=hits.length===0?"empty":hits.length===1?"single":gap<DEPTH_TIE?"tie":"overlap";
  return {hits,full,edge,gap,kind,near:ordered[0]?.id,paint:hits.at(-1)?.id,reverse:hits[0]?.id};
}

export function waveSample(phase,size) {
  const frame=labFrame("wave",phase,size);
  const ordered=waveFaces(frame);
  const faces=ordered.map(({id,points})=>prepareFace(points,id));
  if(faces.some(f=>!f))throw Error("Invalid finite Wave quad");
  const oldRay=(u,v)=>[(u-view/2)/focal,(view/2-v)/focal,-1];
  return {frame,ordered,faces,oldRay};
}

export function inspectWave(phase,size,emit) {
  const {frame,faces,oldRay}=waveSample(phase,size);
  const out={phase,size,boxes:frame.faces.length/6,faces:faces.length,total:size**2,
    empty:0,single:0,tie:0,overlap:0,mismatch:0,reversedMismatch:0,edgeAffected:0,edgeOverlap:0,
    cleanOverlap:0,cleanMismatch:0,cleanReversedMismatch:0,
    originalMismatch:0,originalReversedMismatch:0,originalNonpositiveIntersections:0};
  for(let r=0;r<size;r++)for(let c=0;c<size;c++){
    const u=(c+.5)*view/size,v=(r+.5)*view/size;
    const result=classify(faces,u,v);
    out[result.kind]++;
    if(result.edge)out.edgeAffected++;
    if(result.kind!=="overlap")continue;
    const {hits,edge,near,paint,reverse}=result;
    out.mismatch+=Number(near!==paint);
    out.reversedMismatch+=Number(near!==reverse);
    if(edge)out.edgeOverlap++;
    else {
      out.cleanOverlap++;
      out.cleanMismatch+=Number(near!==paint);
      out.cleanReversedMismatch+=Number(near!==reverse);
    }
    // Superseded denominator and signed plane intersections: diagnostic only.
    const badDirection=oldRay(u,v);
    const oldHits=hits.map(({id})=>{
      const {normal,center}=frame.faces[id];
      return {id,t:dot(normal,sub(center,origin))/dot(normal,badDirection)};
    }).sort((a,b)=>a.t-b.t);
    const old=oldHits[0].id;
    out.originalMismatch+=Number(old!==paint);
    out.originalReversedMismatch+=Number(old!==reverse);
    out.originalNonpositiveIntersections+=oldHits.filter(h=>h.t<=0).length;
    emit?.({size,phase,c,r,edge,near,paint,reverse,old,hits});
  }
  return out;
}
