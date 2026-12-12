import { compose, ease } from "./camera.mjs";
import { orientation, slerp } from "./camera-transition.mjs";

export const RULES = {
  nlerpDot: 0.9995, maximumTangentControlOffset: 0.5,
  zoomBounds: [0.25, 1], terminalAngularVelocity: 0,
  velocityFrame: "world (base camera-to-world orientation)",
  warp: "s = (p + E(p)) / 2 for the normalized cubic",
  fallbackRules: "Use C0 for the entire segment if the quaternion tangent control offset exceeds 0.5 or the zoom tangent control is outside [0.25,1].",
};
const dot = (a,b) => a.reduce((sum,x,i) => sum+x*b[i],0);
const scale = (v,k) => v.map(x => x*k);
const conjugate = ([x,y,z,w]) => [-x,-y,-z,w];
const zero = [0,0,0];

function slope(p, kind) {
  if (kind === "sine") return Math.PI * Math.sin(Math.PI*p) / 2;
  if (kind === "cubic") return 12 * Math.min(p,1-p)**2;
  return 1;
}

function normalizedDerivative(unit, derivative, length) {
  const radial = dot(unit, derivative);
  return derivative.map((v,i) => (v-unit[i]*radial)/length);
}

function held(q, zoom, progress, method, fallback = "") {
  return { q, zoom, omega:zero, vz:0, progress, method, fallback };
}

function segment(initial, event, cubic) {
  if (event.type === "cancel") {
    const state = held(initial.q,initial.zoom,0,"Hold");
    return () => state;
  }
  const goal = orientation(event.target);
  if (event.type === "snap") {
    const state = held(goal,event.target.zoom,1,"Reduced-motion snap");
    return () => state;
  }
  const q0 = initial.q;
  const q1 = dot(q0,goal)<0 ? scale(goal,-1) : goal;
  const z0 = initial.zoom, z1 = event.target.zoom;
  const seconds = event.duration/1000;
  const cosine = Math.min(1,Math.max(0,dot(q0,q1)));
  const angle = Math.acos(cosine);
  const warpStart = (1+slope(0,event.easing))/2;
  // qDot = (omegaWorld,0) * q / 2. Tangents below are per unit of warped time.
  const tangent = scale(compose([...initial.omega,0],q0),0.5*seconds/warpStart);
  const zoomTangent = initial.vz*seconds/warpStart;
  let fallback = "";
  if (cubic && Math.hypot(...tangent)/3 > RULES.maximumTangentControlOffset)
    fallback = "Angular tangent exceeds the control bound";
  else if (cubic && (z0+zoomTangent/3 < 0.25 || z0+zoomTangent/3 > 1))
    fallback = "Zoom tangent leaves the allowed control hull";
  const useCubic = cubic && !fallback;
  const method = useCubic ? "Normalized cubic" : "C0 SLERP";
  const end = held(goal,z1,1,method,fallback);
  return time => {
    if (time >= event.time+event.duration) return end;
    const p = Math.max(0,(time-event.time)/event.duration);
    const u = ease(p,event.easing), du = slope(p,event.easing);
    let q, dq, zoom, vz;
    if (useCubic) {
      const s = (p+u)/2, ds = (1+du)/(2*seconds);
      const blend = s*s*(3-2*s), handle = s*(1-s)**2;
      const blendRate = 6*s*(1-s), handleRate = (1-s)*(1-3*s);
      const raw = q0.map((x,i) => x + blend*(q1[i]-x) + handle*tangent[i]);
      const length = Math.hypot(...raw);
      q = p===0 ? q0 : scale(raw,1/length);
      dq = normalizedDerivative(q,q0.map((x,i) => ds*(blendRate*(q1[i]-x)+handleRate*tangent[i])),length);
      zoom = z0 + blend*(z1-z0) + handle*zoomTangent;
      vz = ds*(blendRate*(z1-z0)+handleRate*zoomTangent);
    } else {
      q = slerp(q0,goal,u);
      const alignedQ = u === 1 ? q1 : q;
      if (cosine > RULES.nlerpDot) {
        const raw = q0.map((x,i) => x+(q1[i]-x)*u);
        dq = normalizedDerivative(alignedQ,q0.map((x,i) => (q1[i]-x)*du/seconds),Math.hypot(...raw));
      } else {
        const k = angle*du/(seconds*Math.sin(angle));
        dq = q0.map((x,i) => k*(q1[i]*Math.cos(u*angle)-x*Math.cos((1-u)*angle)));
      }
      if (u === 1 && dot(q,alignedQ)<0) dq=scale(dq,-1);
      zoom = z0+(z1-z0)*u;
      vz = (z1-z0)*du/seconds;
    }
    const omega = scale(compose(dq,conjugate(q)).slice(0,3),2);
    return {q, zoom, omega, vz, progress:p, method, fallback};
  };
}

// Events are ordered by logical time, with array order breaking ties.
export function createHistory(initial, events) {
  const origin = held(orientation(initial),initial.zoom,0,"Initial");
  const tracks = [[],[]];
  for (const event of events) {
    for (const [index,track] of tracks.entries()) {
      const previous = track.at(-1);
      const state = previous ? previous.sample(event.time) : origin;
      const active = previous?.type === "target" && state.progress < 1;
      track.push({time:event.time,type:event.type,sample:segment(state,event,index===1 && !!active)});
    }
  }
  return (time,index) => {
    const track = tracks[index];
    let lo=0, hi=track.length;
    while(lo<hi) {
      const middle=Math.floor((lo+hi)/2);
      if(track[middle].time<=time) lo=middle+1;
      else hi=middle;
    }
    return lo ? track[lo-1].sample(time) : origin;
  };
}
