import assert from 'node:assert/strict';
import {control,distance,slide} from './model.mjs';
import {axisAngle,cameraMotionDefaults} from '../../creative-lab/dist/camera.mjs';

const identity=[0,0,0,1], goal=axisAngle([0,1,0],Math.PI*.8);
const halfLife=.12, radians=x=>x*180/Math.PI;
const fixed=[],moving=[], evaluated=[];
for(const hz of [30,60,120]){
  const s=control({halfLife});s.delta(0,Math.PI*.8,0,Math.log(.25/.75));
  let worstAngle=0,worstZoom=0,worstNorm=0;
  for(let n=1;n<=hz;n++){
    const t=n/hz, v=s.step(t), f=2**(-t/halfLife);
    worstAngle=Math.max(worstAngle,Math.abs(distance(v.q,goal)-Math.PI*.8*f));
    worstZoom=Math.max(worstZoom,Math.abs(v.zoom-(.25+.5*f)));
    worstNorm=Math.max(worstNorm,Math.abs(Math.hypot(...v.q)-1));
    assert.ok([...v.q,v.zoom].every(Number.isFinite)&&v.zoom>=.25&&v.zoom<=1);
  }
  assert.ok(worstAngle<1e-8&&worstZoom<1e-10&&worstNorm<1e-12);
  fixed.push({hz,samples:hz,maxOrientationErrorRadians:worstAngle,maxZoomError:worstZoom,maxNormError:worstNorm});
  const m=control({halfLife});
  for(let n=1;n<=hz;n++) m.delta(n/hz,.9/hz,0);
  moving.push({hz,orientationAt1sDegrees:radians(distance(identity,m.step(1).q))});
}
assert.ok(Math.abs(moving[0].orientationAt1sDegrees-moving[2].orientationAt1sDegrees)>.1);
assert.ok(distance(slide(identity,goal,.7),slide(identity,goal.map(x=>-x),.7))<1e-12);
evaluated.push('sign equivalence');
const s=control({halfLife}), periodic=cameraMotionDefaults('orbit-right');
s.go(0,goal,1,1);
let before=s.displayed(.4,periodic);s.begin(.4);
assert.ok(distance(before.q,s.displayed(.4,periodic).q)<1e-12);
assert.ok(distance(before.q,s.displayed(.5,periodic).q)>.01);
evaluated.push('manual takeover holds base and preserves independent periodic time');
s.delta(.5,0,.9);s.step(.6);
const cancelled=s.step(.6);s.cancel(.6);
assert.deepEqual(s.step(.9),cancelled);evaluated.push('cancellation holds rendered base and drops pending target');
s.reduced(.9,true);s.delta(.9,.1,0,500);const reduced=s.displayed(.9,periodic);
assert.equal(reduced.zoom,1);assert.equal(s.displayed(1.1,periodic),reduced);
s.go(1.1,goal,.1,.6);assert.equal(s.step(1.1).zoom,.25);
s.reduced(1.2,false);
assert.equal(s.step(1.3).zoom,.25);evaluated.push('reduced: no drift, discrete transition snap, bounded zoom');
const i=control();i.delta(0,.3,0);
assert.ok(Math.abs(distance(identity,i.step(0).q)-.3)<1e-12);
assert.throws(()=>i.delta(0,Infinity,0));assert.throws(()=>i.step(-1));
evaluated.push('immediate response; nonfinite and backwards input rejected');
console.log(JSON.stringify({halfLifeSeconds:halfLife,fixed,moving,evaluated},null,2));
