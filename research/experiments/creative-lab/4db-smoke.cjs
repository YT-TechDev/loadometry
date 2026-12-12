const fs=require("node:fs/promises");
const path=require("node:path");
const assert=require("node:assert/strict");
const {chromium}=require("./fixed4c/packages/web/node_modules/playwright");
const root="/workspace/sites/loadometry-creative-lab/dist";
const origin="http://localhost:4173";
const executablePath=path.resolve("phase4b-probes/cft/chrome-headless-shell-linux64/chrome-headless-shell");
const types={".mjs":"text/javascript",".css":"text/css",".wasm":"application/wasm",".txt":"text/plain",".html":"text/html"};
const presetKeys=["block","orbit","helix","crystal","wave","particle"];
const paths=["fixed","orbit-left","orbit-right","orbit-up","orbit-down","diagonal-right","diagonal-left","swing","custom"];
const profilePaths=["orbit-left","swing","orbit-up","diagonal-right","fixed","orbit-right"];

async function open(browser, options={}) {
  const page=await browser.newPage({viewport:{width:1320,height:940},acceptDownloads:true,...options});
  const errors=[];
  page.on("pageerror",error=>errors.push(error.message));
  page.on("console",entry=>{if(entry.type()==="error" && !/favicon/.test(entry.text())) errors.push(entry.text());});
  page.setDefaultTimeout(6500);
  await page.route(origin+"/**",async route=>{
    const name=new URL(route.request().url()).pathname;
    const file=path.join(root,name==="/"?"/index.html":name);
    try {await route.fulfill({body:await fs.readFile(file),contentType:types[path.extname(file)]||"application/octet-stream"});}
    catch{await route.fulfill({status:404,body:"Missing"});}
  });
  await page.goto(origin);
  await page.waitForFunction(()=>document.documentElement.dataset.labReady==="true");
  await page.locator("#main-stage").scrollIntoViewIfNeeded();
  await page.locator("#main-motion canvas").waitFor({state:"visible"});
  return {page,errors};
}
const section=(page,name)=>page.locator('#control-tabs button[data-section="'+name+'"]').click();
const preset=(page,name)=>page.locator('#gallery button[data-preset="'+name+'"]').click();
async function range(page,id,value) {
  await page.locator(id).evaluate((field,v)=>{field.value=v;field.dispatchEvent(new Event("input",{bubbles:true}));},String(value));
}
async function frame(page) {
  return page.locator("#main-motion canvas").evaluate(canvas=>{
    const w=canvas.width,h=canvas.height;
    const pixels=canvas.getContext("2d").getImageData(0,0,w,h).data;
    let count=0,hash=2166136261,edge=0;
    for(let i=0;i<pixels.length;i+=4){
      if(pixels[i+3]<6)continue;
      const x=i/4%w,y=Math.floor(i/4/w);
      count+=1;
      if(x===0||x===w-1||y===0||y===h-1)edge+=1;
      for(let j=0;j<4;j+=1)hash=Math.imul(hash^pixels[i+j],16777619);
      hash=Math.imul(hash^i,16777619);
    }
    return {count,edge,hash,w,h};
  });
}
async function settings(page) {
  await page.locator("#export-button").click();
  const result=JSON.parse(await page.locator("#export-json").inputValue());
  await page.getByRole("button",{name:"Close export"}).click();
  return result;
}
async function waitChange(page,before) {
  await page.waitForFunction(old=>{
    const c=document.querySelector("#main-motion canvas");
    const p=c.getContext("2d").getImageData(0,0,c.width,c.height).data;
    let hash=2166136261;
    for(let i=0;i<p.length;i+=4)if(p[i+3]>=6){
      for(let j=0;j<4;j++) hash=Math.imul(hash^p[i+j],16777619);
      hash=Math.imul(hash^i,16777619);
    }
    return hash!==old;
  },before,{timeout:5500});
}
async function checkPresets(page) {
  for (const [index,key] of presetKeys.entries()) {
    await preset(page,key);
    await page.locator("#composition").click();
    await section(page,"cameraMotion");
    assert.equal(await page.locator("#control-preset").inputValue(),profilePaths[index]);
    await range(page,"#scrub",300);
    const image=await frame(page);
    assert(image.count>150,key+" lacks visible geometry");
    assert.equal(image.edge,0,key+" touches the preview crop at default fit");
  }
}
async function desktop(browser) {
  const {page,errors}=await open(browser);
  try {
    await page.locator("#playback").click();
    await checkPresets(page);
    await preset(page,"crystal");
    await section(page,"object");
    await page.locator("#control-enabled").uncheck();
    await section(page,"cameraMotion");
    for (const id of paths) {
      await page.locator("#control-preset").selectOption(id);
      if(id==="fixed")continue;
      await range(page,"#control-phase",0.15);
      const a=await frame(page);
      await range(page,"#control-phase",0.37);
      const b=await frame(page);
      assert(a.count>150&&b.count>150,id+" produced a blank");
      assert.notEqual(a.hash,b.hash,id+" did not move");
    }
    await page.getByLabel("Rotation axis X",{exact:true}).fill("0.42");
    await page.getByLabel("Rotation axis X",{exact:true}).press("Tab");
    const custom=await settings(page);
    assert(Math.abs(Math.hypot(...custom.cameraMotion.axis)-1)<1e-8);
    await section(page,"camera");
    await range(page,"#control-roll",31);
    await range(page,"#control-yaw",28);
    await range(page,"#control-pitch",18);
    await page.getByLabel("Target X",{exact:true}).fill("0.25");
    await page.getByLabel("Target X",{exact:true}).press("Tab");
    await section(page,"lighting");
    const world=await frame(page);
    await page.locator("#control-space").selectOption("camera");
    assert.notEqual((await frame(page)).hash,world.hash);
    await section(page,"material");
    await page.locator("#control-primary").fill("#27aaff");
    assert.notEqual((await frame(page)).hash,world.hash);
    await range(page,"#control-opacity",0.65);
    assert.equal(await page.locator("#main-motion canvas").evaluate(c=>c.style.opacity),"0.65");
    await section(page,"playback");
    await page.locator("#playback").click();
    await waitChange(page,(await frame(page)).hash);
    await range(page,"#control-speed",4.2);
    await waitChange(page,(await frame(page)).hash);
    await page.locator("#playback").click();
    const paused=(await frame(page)).hash;
    await page.waitForTimeout(140);
    assert.equal((await frame(page)).hash,paused);
    const reloaded={format:"loadometry.creative-lab.motion.v2",preset:"helix",object:{duration:4.6},cameraMotion:{preset:"orbit-up",duration:9.3}};
    await page.locator("#import-button").click();
    await page.locator("#import-json").fill(JSON.stringify({...reloaded,playback:{speed:6}}));
    await page.locator("#apply-import").click();
    assert.match(await page.locator("#import-status").textContent(),/playback.speed/);
    await page.locator("#import-json").fill(JSON.stringify(reloaded));
    await page.locator("#apply-import").click();
    assert.equal(await page.locator("#preview-title").textContent(),"Helix");
    await page.locator("#export-button").click();
    const download=page.waitForEvent("download");
    await page.locator("#save-json").click();
    const saved=JSON.parse(await fs.readFile(await(await download).path(),"utf8"));
    assert.equal(saved.cameraMotion.duration,9.3);assert.equal(saved.object.duration,4.6);
    await page.getByRole("button",{name:"Close export"}).click();
    await page.locator("#fullscreen").click();
    await page.getByRole("button",{name:"Exit fullscreen"}).waitFor();
    await page.getByRole("button",{name:"Exit fullscreen"}).click();
    await page.getByRole("button",{name:"Fullscreen",exact:true}).waitFor();
    await page.locator("#reset-all").click();
    await section(page,"cameraMotion");
    assert.equal(await page.locator("#control-preset").inputValue(),"fixed");
    await page.locator("#comparison").scrollIntoViewIfNeeded();
    await page.locator("#comparison-grid [data-loadometry-svg]").first().waitFor({state:"visible"});
    assert.deepEqual(errors,[]);
    console.log("Canvas desktop", "6 compositions, 9 camera paths, continuous rate change, material/light, pause/reset, validated JSON and download, fullscreen, SVG reference",await page.locator("#preview-engine").textContent());
  }finally{await page.close();}
}
async function mobile(browser) {
  const {page,errors}=await open(browser,{viewport:{width:375,height:812},isMobile:true,deviceScaleFactor:2,hasTouch:true,reducedMotion:"reduce"});
  try {
    assert(await page.locator("#playback").isDisabled());
    const still=(await frame(page)).hash;
    await page.waitForTimeout(160);
    assert.equal((await frame(page)).hash,still);
    const touch=await page.context().newCDPSession(page);
    const box=await page.locator("#main-stage").boundingBox();
    const x=Math.round(box.x+box.width/2),y=Math.round(box.y+box.height/2);
    const dispatch=(type,points)=>touch.send("Input.dispatchTouchEvent",{type,touchPoints:points});
    await dispatch("touchStart",[{x,y,id:1}]);
    await dispatch("touchMove",[{x:x+42,y:y+21,id:1}]);
    await dispatch("touchEnd",[]);
    let current=await settings(page);
    assert.notEqual(current.camera.yaw,0);
    assert.notEqual(current.camera.pitch,0);
    await page.locator("#main-stage").scrollIntoViewIfNeeded();
    const next=await page.locator("#main-stage").boundingBox();
    const px=Math.round(next.x+next.width/2),py=Math.round(next.y+next.height/2);
    await dispatch("touchStart",[{x:px-25,y:py,id:1},{x:px+25,y:py,id:2}]);
    await dispatch("touchMove",[{x:px-56,y:py,id:1},{x:px+56,y:py,id:2}]);
    await dispatch("touchEnd",[]);
    current=await settings(page);assert(current.camera.zoom>1.1,"Pinch did not zoom the camera");
    await page.locator("#size-grid").scrollIntoViewIfNeeded();
    await page.waitForFunction(()=>[...document.querySelectorAll("[data-actual-size]")].every(e=>e.querySelector("canvas")));
    assert.deepEqual(await page.locator("[data-actual-size]").evaluateAll(els=>els.map(e=>[e.clientWidth,e.clientHeight])),[[24,24],[48,48],[96,96],[160,160]]);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
    assert.equal(await page.locator("body").evaluate(e=>getComputedStyle(e).touchAction),"auto");
    await page.emulateMedia({reducedMotion:"no-preference"});
    await page.locator("#main-stage").scrollIntoViewIfNeeded();
    await waitChange(page,(await frame(page)).hash);
    assert.deepEqual(errors,[]);
    console.log("Mobile 375 CSS px: drag, two-finger pinch, reduced motion/resume and all four exact sizes");
  }finally{await page.close();}
}
async function graphics(browser) {
  const {page,errors}=await open(browser);
  try {
    await page.locator("#playback").click();
    const name=await page.locator("#preview-engine").textContent();
    await checkPresets(page);
    assert.deepEqual(errors,[]);
    console.log("GPU-capable launch:",name,"all six drew with visible margins");
  }finally{await page.close();}
}
async function timelineSmoke(){
  const {Timeline,cameraView,cameraMotionDefaults,wrap,objectSample}=await import(path.join(root,"camera.mjs"));
  const {configurationFor,importConfiguration}=await import(path.join(root,"config.mjs"));
  const conf=configurationFor("block");
  conf.cameraMotion=cameraMotionDefaults("orbit-left");
  conf.cameraMotion.duration=11;
  const clock=new Timeline(conf);
  clock.tick(0.74,conf);
  const old=[clock.object,clock.camera];
  conf.playback.speed=3;
  assert.deepEqual([clock.object,clock.camera],old);
  clock.tick(0.04,conf);
  assert(Math.abs(clock.object-wrap(old[0]+0.12/3))<1e-10);
  assert(Math.abs(clock.camera-wrap(old[1]-0.12/11))<1e-10);
  const camBefore=clock.camera;
  const objBefore=clock.object;
  conf.cameraMotion.duration=23;
  assert.equal(clock.object,objBefore);
  assert.equal(clock.camera,camBefore);
  const forward=[...cameraView(conf.camera,conf.cameraMotion,0.25)];
  conf.cameraMotion.direction="forward";
  assert(forward.every((x,i)=>x===cameraView(conf.camera,conf.cameraMotion,0.25)[i]));
  for(const preset of paths.slice(1).filter(p=>p!=="swing")){
    const motion=cameraMotionDefaults(preset);
    for(const easing of ["linear","sine","cubic"]){
      motion.easing=easing;
      const a=cameraView(conf.camera,motion,0);
      const b=cameraView(conf.camera,motion,1);
      assert(Math.max(...a.map((value,i)=>Math.abs(value-b[i])))<1e-6,preset+" seam "+easing);
      const c=cameraView(conf.camera,motion,0.99999);
      const d=cameraView(conf.camera,motion,0.00001);
      assert(Math.max(...c.map((value,i)=>Math.abs(value-d[i])))<0.001,preset+" near seam");
    }
  }
  conf.object.loop="ping-pong";
  assert.equal(objectSample("block",conf.object,0.5).gap,1);
  assert.equal(objectSample("block",conf.object,1).gap,0);
  assert.deepEqual(importConfiguration(JSON.stringify(conf)),conf);
  assert.throws(()=>importConfiguration('{"format":"loadometry.creative-lab.motion.v2","preset":"block","cameraMotion":{"preset":"custom","axis":[0,0,0]}}'));
  console.log("Timeline: independent rate and duration, full-turn seams with three easings, ping-pong and axis validation");
}
(async()=>{
 await timelineSmoke();
 const cpu=await chromium.launch({executablePath,args:["--disable-webgl"]});
 const gpu=await chromium.launch({executablePath,args:["--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
 try{
   const results=await Promise.allSettled([desktop(cpu),mobile(cpu),graphics(gpu)]);
   for (const result of results)if(result.status==="rejected"){console.error(result.reason);process.exitCode=1;}
 }finally{await Promise.all([cpu.close(),gpu.close()]);}
})().catch(error=>{console.error(error);process.exitCode=1;});
