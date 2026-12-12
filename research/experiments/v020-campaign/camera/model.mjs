import { axisAngle, compose, ease, periodicOrientation, trackPhaseAt } from '../../creative-lab/dist/camera.mjs';
import { orientation } from '../../creative-lab/dist/camera-transition.mjs';

const scale = (q,k) => q.map(x=>x*k);
const norm = q => scale(q,1/Math.hypot(...q));
const dot = (a,b) => a.reduce((sum,x,i)=>sum+x*b[i],0);
const clamp = (x,a,b) => Math.min(b,Math.max(a,x));
const blend = (a,b,t) => a+(b-a)*t;

// Exponential-map form of SLERP: no near-angle nlerp threshold.
export function slide(a,b,t) {
  const aligned=dot(a,b)<0 ? scale(b,-1) : b;
  if(t===0) return a;
  if(t===1) return aligned;
  const [x,y,z,w]=a;
  const [u,v,s,c]=norm(compose([-x,-y,-z,w],aligned));
  const length=Math.hypot(u,v,s);
  if(length<Number.EPSILON) return a;
  return norm(compose(a,axisAngle([u/length,v/length,s/length],2*Math.atan2(length,c)*t)));
}
export const distance = (a,b) => 4*Math.asin(Math.min(1,Math.min(
  Math.hypot(...a.map((x,i)=>x-b[i])), Math.hypot(...a.map((x,i)=>x+b[i])))/2));

export function control({halfLife=0, start={q:orientation({yaw:0,pitch:0,roll:0}),zoom:0.75}}={}) {
  if(!Number.isFinite(halfLife)||halfLife<0) throw new RangeError('Invalid half-life');
  let view=start, goal=start, transition=null, t=0, reduced=false;
  const step = now => {
    if(!Number.isFinite(now)||now<t) throw new RangeError('Expected monotonic finite seconds');
    const dt=now-t;
    t=now;
    if(transition) {
      const p=clamp((t-transition.t)/transition.duration,0,1);
      const u=ease(p,'sine');
      view={q:slide(transition.from.q,goal.q,u),zoom:blend(transition.from.zoom,goal.zoom,u)};
      if(p===1) transition=null;
    } else if (view!==goal) {
      const u=reduced||!halfLife ? 1 : -Math.expm1(-Math.LN2*dt/halfLife);
      view={q:slide(view.q,goal.q,u),zoom:blend(view.zoom,goal.zoom,u)};
      if(distance(view.q,goal.q)<1e-9&&Math.abs(view.zoom-goal.zoom)<1e-10) view=goal;
    }
    return view;
  };
  return {
    step,
    go(now,q,zoom,duration) {
      if(![...q,zoom,duration].every(Number.isFinite)||!Math.hypot(...q)||duration<=0) throw new RangeError('Invalid transition');
      step(now);
      goal={q:norm(q),zoom:clamp(zoom,.25,1)};
      transition=reduced?null:{from:view,t,duration};
      if(reduced) view=goal;
    },
    begin(now) {
      step(now);
      // Sample before cancelling; no pose or logical periodic-phase reset.
      if(transition) goal=view;
      transition=null;
    },
    delta(now,yaw,pitch,logZoom=0) {
      if(![yaw,pitch,logZoom].every(Number.isFinite)) throw new RangeError('Invalid delta');
      step(now);
      if(transition) this.begin(now);
      const q=norm(compose(compose(axisAngle([0,1,0],yaw),axisAngle([1,0,0],pitch)),goal.q));
      goal={q,zoom:clamp(goal.zoom*Math.exp(logZoom),.25,1)};
      if(reduced||halfLife===0) view=goal;
    },
    cancel(now) { step(now); goal=view; transition=null; },
    reduced(now,value) {
      step(now);
      if(reduced===value) return;
      reduced=value;
      goal=view; transition=null; // hold; never resume stale queued motion
    },
    displayed(now,periodic,motionTime=now) {
      step(now);
      if(!periodic||reduced) return view;
      const phase=trackPhaseAt(periodic,motionTime);
      return {q:norm(compose(periodicOrientation(periodic,phase),view.q)),zoom:view.zoom};
    },
  };
}
