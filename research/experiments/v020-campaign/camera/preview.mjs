import { control } from './model.mjs';
import { cameraMotionDefaults, viewRotation } from '../../creative-lab/dist/camera.mjs';
import { orientation } from '../../creative-lab/dist/camera-transition.mjs';

const $=id=>document.getElementById(id), pad=$('pad'), active=$('enabled');
const pair=[control(),control({halfLife:.12})];
const orbit=cameraMotionDefaults('orbit-right');
const pref=matchMedia('(prefers-reduced-motion: reduce)');
const t0=performance.now(), now=()=>(performance.now()-t0)/1000;
let previous=0, phase=0, objectTime=0, raf=0, last=0, target=false;
const pointers=new Map(), abort=new AbortController(), opt={signal:abort.signal};
const on=(a,b,c,d={})=>a.addEventListener(b,c,{...opt,...d});
const nudge=(a,b,z)=>{const t=now();pair.forEach(c=>c.delta(t,a,b,z));kick();};
const change=()=>{const t=now();pair.forEach(c=>c.reduced(t,pref.matches));previous=t;kick();};
const centerAndSpan=()=>{
  const [a,b]=pointers.values();
  return !b ? [a.x,a.y,0] : [(a.x+b.x)/2,(a.y+b.y)/2,Math.hypot(a.x-b.x,a.y-b.y)];
};
function clearPointers(hold=true){
  const ids=[...pointers.keys()];pointers.clear();
  for(const id of ids) if(pad.hasPointerCapture(id)) pad.releasePointerCapture(id);
  if(hold){const t=now();pair.forEach(c=>c.cancel(t));kick();}
}
function captureMode(){pad.classList.toggle('captured',active.checked);if(!active.checked)clearPointers();}
on(active,'change',captureMode);
on(pad,'pointerdown',e=>{
  if(!active.checked||e.button!==0||pointers.size===2)return;
  if(pointers.size===0){const t=now();pair.forEach(c=>c.begin(t));}
  pad.setPointerCapture(e.pointerId);pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
});
on(pad,'pointermove',e=>{
  if(!pointers.has(e.pointerId))return;
  const [x,y,span]=centerAndSpan();
  pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  const [xx,yy,nextSpan]=centerAndSpan();
  nudge((xx-x)*.008,(yy-y)*.008,span>1&&nextSpan>1?Math.log(nextSpan/span):0);
});
on(pad,'pointerup',e=>{pointers.delete(e.pointerId);}); // release settles to latest goal
for(const event of ['pointercancel','lostpointercapture']) on(pad,event,e=>{
  if(pointers.has(e.pointerId))clearPointers();
});
on(pad,'wheel',e=>{
  if(!active.checked||e.ctrlKey||!e.cancelable)return;
  e.preventDefault();
  const px=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?innerHeight:1);
  nudge(0,0,-Math.max(-80,Math.min(80,px))*.004);
},{passive:false});
on($('transition'),'click',()=>{
  target=!target;const t=now();
  pair.forEach(c=>c.go(t,orientation({yaw:target?105:0,pitch:target?30:0,roll:0}),target?.92:.6,.65));
  kick();
});
on($('cancel'),'click',()=>clearPointers());
on($('nudge'),'click',()=>nudge(.2,0,0));
on(window,'blur',()=>clearPointers());
on($('periodic'),'change',()=>kick());on($('size'),'input',()=>kick());on(pref,'change',change);

const ids=['a','b'], NS='http://www.w3.org/2000/svg';
const nodes=ids.map(id=>Array.from({length:7},()=>{const el=document.createElementNS(NS,'circle');$(id).append(el);return el;}));
function frame(){
  raf=0;const t=now(), dt=t-previous;previous=t;
  if(!pref.matches){objectTime+=dt;if($('periodic').checked)phase+=dt;}
  pair.forEach((camera,i)=>{
    const {q,zoom}=camera.displayed(t,$('periodic').checked?orbit:null,phase);
    const matrix=viewRotation(q), svg=$(ids[i]);
    svg.setAttribute('width',$('size').value);svg.setAttribute('height',$('size').value);
    const points=nodes[i].map((node,j)=>{
      const a=(j/7+objectTime*.10)*2*Math.PI;
      const x=.78*Math.cos(a), y=.38*Math.sin(a), z=.65*Math.sin(a);
      const row=k=>matrix[k]*x+matrix[3+k]*y+matrix[6+k]*z;
      return {node,j,x:row(0),y:row(1),z:row(2)};
    }).sort((a,b)=>a.z-b.z||a.j-b.j);
    for(const {node,j,x,y,z} of points){
      node.setAttribute('cx',x*zoom);node.setAttribute('cy',-y*zoom);
      node.setAttribute('r',.14*zoom);
      node.setAttribute('fill','hsl('+ (225+j*9)+' 75% '+(61+z*18)+'%)');
      svg.append(node);
    }
    $('o'+ids[i]).textContent=JSON.stringify({q:q.map(x=>+x.toFixed(7)),zoom:+zoom.toFixed(7)});
  });
  if(!pref.matches)kick();
}
function kick(){if(!raf&&!abort.signal.aborted)raf=requestAnimationFrame(frame);}
on(window,'pagehide',e=>{
  clearPointers();
  if(raf)cancelAnimationFrame(raf);
  raf=0;
  if(!e.persisted)abort.abort();
});
on(window,'pageshow',()=>{previous=now();kick();});
captureMode(); change();
