import {defaultsFor, spatialFrame} from "../../creative-lab/dist/geometry.mjs";
const view = 200, focal = 55, cameraZ = 5.7;
function project([x,y,z]) {
  const factor = focal * cameraZ / (cameraZ - z);
  return [view/2 + x*factor, view/2 - y*factor, factor];
}
function point([x,y]) {return `${x.toFixed(3)},${y.toFixed(3)}`;}
function path(points, closed) {
  return "M" + points.map(point).join("L") + (closed ? "Z" : "");
}
function dot(a,b) {return a.reduce((sum,v,i) => sum + v*b[i], 0);}
const svg = "http://www.w3.org/2000/svg";
function element(tag, attrs) {
  const node = document.createElementNS(svg, tag);
  for (const [name,value] of Object.entries(attrs)) node.setAttribute(name, String(value));
  return node;
}
export function labFrame(preset, phase, size) {
  if (!["helix","wave"].includes(preset) || !(phase >= 0 && phase <= 1)) throw new TypeError("Invalid sample");
  const settings = defaultsFor(preset);
  return spatialFrame(preset, {progress:phase}, settings, settings, size <= 48);
}
function waveFaces(frame) {
  return frame.faces.filter(face => dot(face.normal, [-face.center[0],-face.center[1],cameraZ-face.center[2]]) > 0)
    .map(face => ({...face, projected:face.points.map(project)}))
    .sort((a,b) => a.center[2] - b.center[2]);
}
export function renderRefinement(preset, parent, phase, size) {
  const frame = labFrame(preset, phase, size);
  const root = element("svg",{viewBox:"0 0 200 200",width:"100%",height:"100%","aria-hidden":"true"});
  if (preset === "helix") {
    const gradient = root.appendChild(element("defs",{})).appendChild(element("radialGradient",{id:`bead-${parent.id}`,cx:"34%",cy:"27%"}));
    for (const [offset, color] of [["0%","#ffe3f6"],["50%","#bc71bd"],["100%","#663182"]])
      gradient.append(element("stop",{offset,"stop-color":color}));
    // Deliberate guide-under-bead layer, not a claim of physical line occlusion.
    for (const guide of frame.guides)
      root.append(element("path",{d:path(guide.points.map(project),false),fill:"none",stroke:"#b662a8","stroke-width":size<=48?2.8:1.6,"stroke-linecap":"round"}));
    for (const item of [...frame.dots].sort((a,b)=>a.point[2]-b.point[2])) {
      const [cx,cy,scale] = project(item.point);
      root.append(element("circle",{cx,cy,r:item.radius*scale,fill:`url(#bead-${parent.id})`}));
    }
  } else {
    for (const face of waveFaces(frame)) {
      const shade = 0.58 + Math.max(0,dot(face.normal,[-0.3,0.6,0.65])) * 0.44;
      const rgb = face.pigment.map(channel => Math.round(channel*shade));
      root.append(element("path",{d:path(face.projected,true),fill:`rgb(${rgb})`}));
    }
  }
  parent.replaceChildren(root);
  return root;
}
function strictlyInside(points,x,y) {
  const edges = points.map(([a,b],i) => {
    const [c,d] = points[(i+1)%points.length];
    return ((c-a)*(y-b)-(d-b)*(x-a))/Math.hypot(c-a,d-b);
  });
  // Exclude edges to avoid antialias and tie claims.
  return edges.every(v=>v>0.01)||edges.every(v=>v< -0.01);
}
export function inspectWave(phase,size) {
  const frame = labFrame("wave",phase,size);
  const faces = waveFaces(frame);
  let overlap = 0, mismatch = 0, reversedMismatch = 0;
  for (let row=0; row<size; row++) for (let column=0; column<size; column++) {
    const x=(column+0.5)*view/size, y=(row+0.5)*view/size;
    const hit=faces.flatMap((face,id) => {
      if (!strictlyInside(face.projected,x,y)) return [];
      const ray=[(x-view/2)/focal,-(y-view/2)/focal,-1];
      const t=dot(face.normal,[face.center[0],face.center[1],face.center[2]-cameraZ])/dot(face.normal,ray);
      return [{id,t}];
    });
    if (hit.length<2) continue;
    const sorted=[...hit].sort((a,b)=>a.t-b.t);
    if (sorted[1].t-sorted[0].t<1e-9) continue;
    overlap++;
    mismatch += Number(sorted[0].id!==hit.at(-1).id);
    reversedMismatch += Number(sorted[0].id!==hit[0].id);
  }
  return {phase,size,boxes:frame.faces.length/6,faces:faces.length,overlap,mismatch,reversedMismatch};
}
export function geometryBounds() {
  const result=[];
  for (const preset of ["helix","wave"]) for (const size of [24,48,96,160,288]) {
    let min=Infinity,max=-Infinity,minDisc=Infinity,minGuide=Infinity,maxElements=0,minArea=Infinity;
    for (let n=0;n<64;n++) {
      const frame=labFrame(preset,n/64,size);
      const wave=preset==="wave"?waveFaces(frame):[];
      const items=wave.flatMap(face=>face.projected.flatMap(([x,y])=>[x,y]));
      for (const face of wave) {
        const twiceArea = face.projected.reduce((sum,[x,y],i,points)=>{
          const [u,v]=points[(i+1)%points.length];return sum+x*v-y*u;
        },0);
        minArea=Math.min(minArea, Math.abs(twiceArea)*0.5*(size/view)**2);
      }
      for (const bead of frame.dots??[]) {
        const [x,y,scale]=project(bead.point), r=bead.radius*scale;
        items.push(x-r,x+r,y-r,y+r);
        minDisc=Math.min(minDisc,2*r*size/view);
      }
      for (const guide of frame.guides??[]) {
        const half=(size<=48?2.8:1.6)/2;
        for (const p of guide.points) {
          const [x,y]=project(p);
          items.push(x-half,x+half,y-half,y+half);
        }
        minGuide=Math.min(minGuide,2*half*size/view);
      }
      if (!items.every(Number.isFinite)) throw new Error("Nonfinite projected geometry");
      min=Math.min(min,...items); max=Math.max(max,...items);
      maxElements=Math.max(maxElements,wave.length+(frame.dots?.length??0)+(frame.guides?.length??0));
    }
    result.push({preset,size,phases:64,min,max,maxElements,
      minDiscPx:Number.isFinite(minDisc)?minDisc:null,
      guideWidthPx:Number.isFinite(minGuide)?minGuide:null,
      smallestVisibleFaceAreaPx2:Number.isFinite(minArea)?minArea:null});
  }
  return result;
}
