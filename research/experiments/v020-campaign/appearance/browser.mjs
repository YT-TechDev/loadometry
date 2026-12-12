import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {createRequire} from "node:module";
import {mkdir,readFile,writeFile} from "node:fs/promises";
import {resolve} from "node:path";
import {presets,sizes} from "./appearance.mjs";
import {serve} from "./serve.mjs";
const tooling=process.env.APPEARANCE_TOOLING;
const entry=process.env.LOADOMETRY_ENTRY;
assert(tooling&&entry,"Set APPEARANCE_TOOLING and LOADOMETRY_ENTRY; see README");
const require=createRequire(resolve(tooling,"package.json"));
const {chromium}=require("playwright");
const headless=require("@sparticuz/chromium");
const {PNG}=require("pngjs");
const expected="00f9b890098aabdcc343b1046c1c3cef6702ee714d7815e78b14d8239f2de1ea";
assert.equal(createHash("sha256").update(await readFile(entry)).digest("hex"),expected);
const output=process.env.APPEARANCE_OUTPUT??".";
await mkdir(output,{recursive:true});
const snapshotPath=resolve(output,"held-frames.json");
const server=await serve({entry,snapshots:snapshotPath});
let browser;
function attrs(node) {
  const kv=[];
  for(let i=0;i<(node.attributes?.length??0);i+=2) kv.push(node.attributes.slice(i,i+2));
  return kv;
}
function firstNode(node,match) {
  if (match(node)) return node;
  for (const child of node.children??[]) {
    const found=firstNode(child,match);
    if(found) return found;
  }
}
function snapshot(node) {
  const tag=node.localName;
  assert(["div","span","svg","ellipse","path"].includes(tag),tag);
  assert((node.shadowRoots?.length??0)<=1);
  const pairs=attrs(node);
  const inline=pairs.find(([key])=>key==="style")?.[1]??"";
  const styles=inline.split(";").map(value=>value.trim()).filter(Boolean).map(value=>{
    const colon=value.indexOf(":");
    assert(colon>0,value);
    return [value.slice(0,colon).trim(),value.slice(colon+1).trim()];
  });
  const kids=(node.shadowRoots?.[0]??node).children??[];
  return {tag,attrs:pairs.filter(([key])=>key!=="style"),styles,shadow:Boolean(node.shadowRoots?.length),children:kids.map(snapshot)};
}
function differences(one,two) {
  const a=PNG.sync.read(one),b=PNG.sync.read(two);
  assert.equal(a.width,b.width);assert.equal(a.height,b.height);
  let nonwhite=0, changed=0, max=0;
  for(let i=0;i<a.data.length;i+=4) {
    nonwhite+=Number(Math.min(...a.data.subarray(i,i+3))<244);
    const delta=Math.max(...Array.from({length:4},(_,j)=>Math.abs(a.data[i+j]-b.data[i+j])));
    changed+=Number(delta>0);max=Math.max(max,delta);
  }
  return {nonwhite,changed,max};
}
try {
  browser=await chromium.launch({executablePath:await headless.executablePath(),args:headless.args,headless:true});
  const page=await browser.newPage({viewport:{width:1952,height:960},deviceScaleFactor:1,reducedMotion:"no-preference"});
  const pageErrors=[];
  const cspErrors=[];
  page.on("pageerror",error=>pageErrors.push(error.message));
  page.on("console",message=>{if(message.type()==="error"&&message.text().includes("Content Security Policy")) cspErrors.push(message.text());});
  await page.goto(server.url+"/baseline.html");
  await page.waitForFunction(()=>globalThis.baselines?.every(({loader})=>["submitted","failed"].includes(loader.getState().status)));
  const receipt=await page.evaluate(()=>globalThis.baselines.map(({id,loader})=>({id,...loader.getState()})));
  assert.equal(receipt.length,30);
  for(const entry of receipt) {
    assert.equal(entry.status,"submitted",JSON.stringify(entry));
    assert.equal(entry.paused,true,JSON.stringify(entry));
  }
  const cdp=await page.context().newCDPSession(page);
  const {root}=await cdp.send("DOM.getDocument",{depth:-1,pierce:true});
  const frames={};
  const samples={};
  for(const size of sizes) {
    frames[size]={};
    for(const preset of presets) {
      const id=`source-${size}-${preset}`;
      const slot=firstNode(root,node=>attrs(node).some(([key,value])=>key==="id"&&value===id));
      assert.equal(slot?.children?.length,1,id);
      const frame=snapshot(slot.children[0]);
      assert(frame.shadow,id);
      frames[size][preset]=frame;
      samples[id]=await page.locator("#"+id).screenshot({animations:"disabled"});
    }
  }
  // Compare in the very same slot and position, after releasing the actual
  // loader: a separate gallery layout can shift software antialias/blend.
  await page.evaluate(async snapshots=>{
    const {makeMirror}=await import("./appearance.mjs");
    for (const {id,loader} of globalThis.baselines) {
      loader.destroy();
      const [,size,preset]=id.split("-");
      const slot=document.getElementById(id);
      if (slot.childElementCount!==0) throw new Error("Packed teardown did not clear "+id);
      makeMirror(snapshots[size][preset],slot);
    }
  },frames);
  const samePosition={};
  for (const id of Object.keys(samples)) {
    const mirror=await page.locator("#"+id).screenshot({animations:"disabled"});
    samePosition[id]=differences(samples[id],mirror);
  }
  await writeFile(snapshotPath,JSON.stringify(frames)+"\n");
  await page.goto(server.url);
  await page.waitForFunction(()=>globalThis.appearanceReady===true);
  const results=[];
  for(const size of sizes) {
    await page.selectOption("#size",String(size));
    for(const preset of presets) {
      const base=await page.locator(`#default-${preset}`).screenshot({animations:"disabled"});
      const derived=await page.locator(`#base-${preset}`).screenshot({animations:"disabled"});
      const provided=await page.locator(`#direct-${preset}`).screenshot({animations:"disabled"});
      const delta=await page.locator(`#opacity-${preset}`).screenshot({animations:"disabled"});
      const shading=await page.locator(`#shade-${preset}`).screenshot({animations:"disabled"});
      const defaultDiff=samePosition[`source-${size}-${preset}`];
      const paletteDiff=differences(base,derived);
      const directDiff=differences(base,provided);
      const shadeDiff=differences(derived,shading);
      const opacityDiff=differences(base,delta);
      assert(defaultDiff.nonwhite>0,JSON.stringify({size,preset,defaultDiff}));
      assert(paletteDiff.changed&&directDiff.changed&&shadeDiff.changed&&opacityDiff.changed,JSON.stringify({size,preset,paletteDiff,directDiff,shadeDiff,opacityDiff}));
      results.push({size,preset,defaultDiff,paletteDiff,directDiff,shadeDiff,opacityDiff});
    }
  }
  const test=await page.evaluate(async()=>{
    const {makeMirror}=await import("./appearance.mjs");
    const {renderRefinement}=await import("./geometry.mjs");
    const snapshots=await fetch("./held-frames.json").then(response=>response.json());
    const area=document.createElement("div");
    area.className="svg-check";
    document.body.append(area);
    const mirror=makeMirror(snapshots[48].wave,area);
    const inner=mirror.shadowRoot.firstElementChild;
    const positions=[...inner.children].map(node=>node.getAttribute("d")??node.getAttribute("cx"));
    let childMutations=0;
    const observer=new MutationObserver(records=>{childMutations+=records.length;});
    observer.observe(mirror.shadowRoot,{attributes:true,childList:true,subtree:true});
    mirror.style.opacity="0.4";
    await Promise.resolve();
    observer.disconnect();
    const preserved=inner===mirror.shadowRoot.firstElementChild&&positions.every((value,i)=>value===(inner.children[i].getAttribute("d")??inner.children[i].getAttribute("cx")));
    area.id="test-grid";
    function sample(action) {
      // JS only, detached fixture; synchronous allocation and attribute staging, not paint.
      const duration=[];
      for(let i=0;i<31;i++) {
        const start=performance.now();
        for(let j=0;j<20;j++) action(j);
        if(i>0) duration.push((performance.now()-start)/20);
      }
      duration.sort((a,b)=>a-b);
      return {medianMs:duration[14],p95Ms:duration[28],batches:30,iterationsPerBatch:20};
    }
    const detached=document.createElement("div");
    detached.id="bench";
    const staged={};
    for(const preset of ["helix","wave"]) {
      staged[preset]={
        mirror:sample(()=>makeMirror(snapshots[48][preset],detached)),
        refinement:sample(j=>renderRefinement(preset,detached,j/20,48))
      };
    }
    area.remove();
    return {childMutations,preserved,staged};
  });
  assert.equal(test.childMutations,0);
  assert.equal(test.preserved,true);
  await page.evaluate(()=>{
    const ns="http://www.w3.org/2000/svg";
    for(const variant of ["group","primitive","dark-group","dark-primitive"]) {
      const wrap=document.createElement("div");
      wrap.className="svg-check";
      wrap.id="control-"+variant;
      wrap.style.background=variant.startsWith("dark")?"black":"white";
      const svg=document.createElementNS(ns,"svg");
      svg.setAttribute("viewBox","0 0 40 40");
      svg.setAttribute("width","40");
      svg.setAttribute("height","40");
      const group=svg.appendChild(document.createElementNS(ns,"g"));
      if(variant.endsWith("group"))group.setAttribute("opacity",".5");
      for(const x of [8,18]) {
        const rect=document.createElementNS(ns,"rect");
        for(const [key,value] of Object.entries({x,y:10,width:14,height:20,fill:"#0000ff"})) rect.setAttribute(key,value);
        if(variant.endsWith("primitive"))rect.setAttribute("opacity",".5");
        group.append(rect);
      }
      wrap.append(svg);document.body.append(wrap);
    }
  });
  const compositing={};
  for(const variant of ["group","primitive","dark-group","dark-primitive"]) {
    const shot=PNG.sync.read(await page.locator("#control-"+variant).screenshot());
    const pixel=(x,y)=>Array.from(shot.data.subarray(4*(y*shot.width+x),4*(y*shot.width+x)+4));
    const single=pixel(12,20), overlap=pixel(20,20);
    if(variant.endsWith("group"))assert.deepEqual(single,overlap,variant);
    else assert.notDeepEqual(single,overlap,variant);
    compositing[variant]={single,overlap};
    await page.locator("#control-"+variant).evaluate(node=>node.remove());
  }
  await page.setViewportSize({width:900,height:960});
  for(const [size,background] of [[48,"light"],[48,"dark"],[24,"light"],[160,"dark"]]) {
    await page.selectOption("#size",String(size));
    await page.selectOption("#background",background);
    await page.screenshot({path:resolve(output,`comparison-${size}-${background}.png`),fullPage:true});
  }
  const renderer=await page.evaluate(()=>{
    const gl=document.createElement("canvas").getContext("webgl");
    const ext=gl?.getExtension("WEBGL_debug_renderer_info");
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : null;
  });
  assert.deepEqual(pageErrors,[]);
  assert.deepEqual(cspErrors,[]);
  await writeFile(resolve(output,"browser-evidence.json"),JSON.stringify({
    browser:browser.version(),renderer,captureDpr:1,entrySha256:expected,phase:0.25,
    baselineStatus:receipt, ownerVisualAcceptance:"NOT RUN", physicalPresentation:"NOT RUN",
    exactDefaultMatches:results.filter(row=>row.defaultDiff.changed===0).length,
    results, ...test, compositing, pageErrors, cspErrors
  },null,2)+"\n");
  console.log(`Verified ${results.length} default/mode comparisons in Chromium ${browser.version()}`);
} finally {
  await browser?.close();
  server.close();
}
