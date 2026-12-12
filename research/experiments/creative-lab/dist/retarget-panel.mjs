import { createHistory, RULES } from "./retarget-math.mjs";
import { CompositionClock } from "./camera-composition.mjs";
import { cameraMotionDefaults, cameraPresets, normalized, compose, viewRotation, periodicOrientation, trackPhaseAt } from "./camera.mjs";
import { configurationFor, EASINGS } from "./config.mjs";

const defaults = { Initial:[20,25,0,.6], A:[68,18,10,.75], B:[23,30,-3,.62], C:[70,-10,30,.85] };
const keys = ["yaw","pitch","roll","zoom"];
const field = (label,name,value,min,max,step) =>
  '<label>'+label+'<input name="'+name+'" type="number" required value="'+value+'" min="'+min+'" max="'+max+'" step="'+step+'"></label>';
const options = items => items.map(([key,label])=>'<option value="'+key+'">'+label+'</option>').join("");
const button = (name,label) => '<button type="button" class="button button-quiet" name="'+name+'">'+label+'</button>';
const ns = "http://www.w3.org/2000/svg";

function drawPlot(svg, series, markers, span, signed) {
  const lines = series.flat();
  const peak = Math.max(0.001,...lines.map(pair=>Math.abs(pair[1])));
  const x = t => 5+300*t/span;
  const y = v => signed ? 38-31*v/peak : 69-62*v/peak;
  svg.replaceChildren();
  function path(d, color, dashed=false) {
    const element=document.createElementNS(ns,"path");
    element.setAttribute("d",d); element.setAttribute("fill","none");
    element.setAttribute("stroke",color);
    if(dashed) element.setAttribute("stroke-dasharray","3 2");
    svg.append(element);
  }
  path("M5 "+y(0)+"H305","#685e72");
  for(const t of markers) path("M"+x(t)+" 4V70","#88759d",true);
  series.forEach((points,i)=>path(points.map(([t,v],j)=>(j?"L":"M")+x(t).toFixed(2)+" "+y(v).toFixed(2)).join(" "),i?"#8ddad3":"#c8a2ff",i===1));
  svg.nextElementSibling.textContent=(signed?"±":"0–")+peak.toFixed(2)+" "+svg.dataset.unit+" · 0–"+(span/1000).toFixed(2)+" s";
}

export function mountRetargeting(section,studio) {
  const details=section.querySelector("details");
  const body=section.querySelector(".transition-body");
  const poses=Object.entries(defaults).map(([name,values])=>'<fieldset><legend>'+name+'</legend>'+keys.map((key,i)=>
    field(i===3?"Zoom":key+" (°)",name+key,values[i],i===3?.25:-360,i===3?1:360,i===3?.01:1)).join("")+'</fieldset>').join("");
  body.innerHTML='<p class="transition-description">Compare the same target changes on a shared Orbit timeline. A restarts shortest-path SLERP. B carries incoming velocity where its bounds allow.</p>'+
    '<div class="transition-views">'+["A · C0 Retargeting","B · Velocity-Aware Retargeting"].map(label=>'<figure><figcaption>'+label+'</figcaption><div class="transition-stage preview-surface" data-tone="dark"><div class="motion-box"></div></div><p class="retarget-pose"></p></figure>').join("")+'</div>'+
    '<form class="transition-controls"><div class="transition-actions">'+[["start","Start toward A"],["retarget","Retarget"],["cancel","Cancel transition"],["pause","Pause"],["script","Replay scripted sequence"],["history","Replay recorded history"],["resetExp","Reset"],["exportData","Export experiment JSON"]].map(([n,l])=>button(n,l)).join("")+'</div>'+
    '<label>Shared timeline <output class="retarget-time" aria-live="off"></output><input type="range" name="scrub" min="0" max="8000" value="0" step="1"></label>'+
    '<div class="transition-timing"><label>Next target<select name="next">'+options(["A","B","C"].map(x=>[x,x]))+'</select></label>'+
    field("Duration (ms)","duration",1200,100,5000,1)+'<label>Easing<select name="easing">'+options(EASINGS)+'</select></label>'+
    '<label>Periodic path<select name="path">'+options(Object.entries(cameraPresets).map(([id,p])=>[id,p.label]))+'</select></label>'+
    field("Periodic duration (s)","period",8,.25,60,.01)+'<label>Preview size<select name="size">'+options([["large","Responsive"],...["48","96","160"].map(x=>[x,x+" CSS px"])])+'</select></label></div>'+
    '<div class="transition-states">'+poses+'</div><div class="retarget-plots">'+[["Base angular speed","°/s"],["Zoom velocity","zoom/s"]].map(([label,unit])=>'<figure><figcaption>'+label+'</figcaption><svg role="img" aria-label="'+label+'" viewBox="0 0 310 75" data-unit="'+unit+'"></svg><small></small></figure>').join("")+'</div>'+
    '<p class="section-note">A solid purple · B dashed mint · Vertical lines mark recorded events. Curves sample analytical base-camera and zoom derivatives.</p>'+
    '<p class="retarget-events"></p><p class="transition-status" role="status"></p></form>';
  const form=body.querySelector("form"), f=name=>form.elements.namedItem(name);
  form.onsubmit=e=>e.preventDefault();
  const out=[...body.querySelectorAll(".retarget-pose")], graphs=[...body.querySelectorAll(".retarget-plots svg")];
  const clock=new CompositionClock(), scene=configurationFor("orbit"), media=matchMedia("(prefers-reduced-motion: reduce)");
  const render={...scene,object:{...scene.object,enabled:false}};
  const pose=name=>Object.fromEntries(keys.map(k=>[k,f(name+k).valueAsNumber]));
  let events=[], sample,staticSample,group,views=[],periodic,playing=true,last=-Infinity;
  const fmt=q=>q.map(v=>v.toFixed(3)).join(", ");
  function setup(){
    f("easing").value="sine"; f("path").value="orbit-right"; f("next").value="B";
    periodic=cameraMotionDefaults(f("path").value);
  }
  function rebuild(){
    sample=createHistory(pose("Initial"),events);
    staticSample=createHistory(pose("Initial"),events.map(e=>e.type==="target"?{...e,type:"snap"}:e));
    for(const key of keys) f("Initial"+key).disabled=events.length>0;
    const span=Math.max(1500,...events.map(e=>e.time+(e.duration||0)+250));
    const times=new Set(Array.from({length:141},(_,i)=>i*span/140));
    for(const e of events){times.add(e.time);if(e.time>0)times.add(Math.max(0,e.time-.001));}
    const points=[...times].sort((a,b)=>a-b);
    const samples=[0,1].map(i=>points.map(t=>[t,sample(t,i)]));
    graphs.forEach((svg,k)=>drawPlot(svg,samples.map(s=>s.map(([t,v])=>[t,k?v.vz:Math.hypot(...v.omega)*180/Math.PI])),events.map(e=>e.time),span,k===1));
    body.querySelector(".retarget-events").textContent="Events · "+(events.map(e=>Math.round(e.time)+" ms "+(e.label||e.type)).join(" / ")||"None");
  }
  function frame(now,force=false){
    const t=clock.read(now),sec=media.matches?0:t/1000, phase=trackPhaseAt(periodic,sec);
    const motion=periodicOrientation(periodic,phase);
    if(group)group.timeline.object=trackPhaseAt(scene.object,sec);
    const show=force||now-last>=120;
    views=[0,1].map(i=>{
      const s=(media.matches?staticSample:sample)(t,i),q=normalized(compose(motion,s.q));
      if(show)out[i].textContent=s.method+(s.fallback?" · "+s.fallback:"")+" · "+Math.round(s.progress*100)+"%\nBase ["+fmt(s.q)+"] · norm "+Math.hypot(...s.q).toFixed(6)+"\nComposed ["+fmt(q)+"] · norm "+Math.hypot(...q).toFixed(6)+"\nAngular speed "+(Math.hypot(...s.omega)*180/Math.PI).toFixed(2)+"°/s · Zoom "+s.zoom.toFixed(3)+" · "+s.vz.toFixed(3)+"/s";
      return {view:viewRotation(q),zoom:s.zoom};
    });
    if(show){last=now;f("scrub").max=Math.max(+f("scrub").max,t+500,...events.map(e=>e.time+(e.duration||0)));f("scrub").value=t;
      body.querySelector(".retarget-time").value=(t/1000).toFixed(2)+" s · Periodic phase "+phase.toFixed(4);}
  }
  function sync(){
    const now=performance.now();
    if(group&&playing&&!media.matches&&!document.hidden)clock.play(now);else clock.pause(now);
    frame(now,true);group?.refresh();
    f("pause").textContent=playing?"Pause":"Resume";
    f("pause").disabled=f("scrub").disabled=media.matches;
    body.querySelector(".transition-status").textContent=media.matches?"Reduce Motion: target applied immediately. Tracks resume from this logical time when the preference clears.":"Scrubbing pauses playback. A manual event replaces later events on the timeline.";
  }
  function target(time,label){
    return {time,type:"target",label,target:pose(label),duration:f("duration").valueAsNumber,easing:f("easing").value};
  }
  function record(type,label){
    if(!form.reportValidity())return;
    const t=clock.read(performance.now());
    events=events.filter(e=>e.time<=t);
    const e=type==="cancel"?{type,time:t}:target(t,label);
    if(media.matches&&type!=="cancel")e.type="snap";
    events.push(e);rebuild();sync();
  }
  function replay(script){
    if(!form.reportValidity())return;
    if(script){const d=f("duration").valueAsNumber;events=["A","B","C"].map((name,i)=>target([0,.375,19/24][i]*d,name));}
    clock.seek(0);playing=true;
    if(media.matches){const end=events.at(-1);if(end)clock.seek(end.time);}
    rebuild();sync();
  }
  f("start").onclick=()=>{playing=true;record("target","A");};
  f("retarget").onclick=()=>record("target",f("next").value);
  f("cancel").onclick=()=>record("cancel");
  f("pause").onclick=()=>{playing=!playing;sync();};
  f("script").onclick=()=>replay(true);f("history").onclick=()=>replay(false);
  f("resetExp").onclick=()=>{events=[];clock.seek(0);playing=false;form.reset();setup();details.dataset.previewSize="large";f("scrub").max=8000;rebuild();sync();};
  f("scrub").oninput=()=>{playing=false;clock.seek(+f("scrub").value);sync();};
  f("size").oninput=()=>details.dataset.previewSize=f("size").value;
  f("path").onchange=()=>{periodic=cameraMotionDefaults(f("path").value);f("period").value=periodic.duration;sync();};
  f("period").oninput=()=>{if(f("period").validity.valid){periodic.duration=f("period").valueAsNumber;sync();}};
  for(const key of keys)f("Initial"+key).oninput=()=>{if(!events.length&&form.checkValidity()){rebuild();sync();}};
  f("exportData").onclick=()=>{
    if(!form.reportValidity())return;
    const data={format:"loadometry.creative-lab.camera-retargeting.v1",preset:"orbit",geometry:scene.object,objectMotion:scene.object,material:scene.material,lighting:scene.lighting,initial:pose("Initial"),events,periodic,composition:"normalize(qMotion * qBase), inverse view",candidates:["C0","Velocity-aware"],rules:RULES,timeUnit:"ms",timeMs:clock.read(performance.now()),reduced:media.matches};
    const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:"application/json"}));const a=document.createElement("a");a.href=url;a.download="loadometry-camera-retargeting.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  function preference(){
    const t=clock.read(performance.now());
    if(!media.matches){
      const previous=events.filter(e=>e.time<=t);
      const goal=previous.filter(e=>e.target).at(-1);
      if(goal){events=[...previous,{...goal,time:t,type:"snap"},...events.filter(e=>e.time>t)];rebuild();}
    }
    sync();
  }
  function toggle(){
    if(details.open&&!group){group=studio.make(render,{active:()=>clock.anchor!==undefined,advance:frame});body.querySelectorAll(".motion-box").forEach((n,i)=>group.attach(n,()=>views[i]));}
    if(!details.open){group?.destroy();group=undefined;}
    sync();
  }
  setup();rebuild();toggle();details.addEventListener("toggle",toggle);media.addEventListener("change",preference);document.addEventListener("visibilitychange",sync);
  return ()=>{details.removeEventListener("toggle",toggle);media.removeEventListener("change",preference);document.removeEventListener("visibilitychange",sync);group?.destroy();};
}
