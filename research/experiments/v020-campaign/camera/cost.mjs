import {control} from './model.mjs';
import os from 'node:os';

// Isolate camera state math from DOM, rendering and input dispatch.
const count=30_000;
function run(halfLife){
  const s=control({halfLife}); let seal=0;
  const from=performance.now();
  for(let i=0;i<count;i++){
    const t=i/60;
    if(i%2===0)s.delta(t,.003,-.002);
    const v=s.step(t);
    seal+=v.q[3];
  }
  return {ms:performance.now()-from,seal};
}
run(0); run(.12);
const pairs=[];
for(let i=0;i<7;i++) {
  let a,b;
  if(i%2===0){a=run(0);b=run(.12);} else {b=run(.12);a=run(0);}
  pairs.push({immediateMs:a.ms,dampedMs:b.ms});
}
const median=key=>pairs.map(p=>p[key]).sort((a,b)=>a-b)[3];
console.log(JSON.stringify({node:process.version,os:process.platform,arch:process.arch,cpu:os.cpus()[0]?.model,count,pairs,medianMs:{immediate:median('immediateMs'),damped:median('dampedMs')},limitations:'one cloud host/process; allocation and GC included; no DOM/render/device presentation'},null,2));
