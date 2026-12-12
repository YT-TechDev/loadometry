const fs=require("node:fs/promises");
const path=require("node:path");
const assert=require("node:assert/strict");
const {createHash}=require("node:crypto");
const {chromium}=require("./fixed4c/packages/web/node_modules/playwright");
const origin="http://localhost:4173";
const root="/workspace/sites/loadometry-creative-lab/dist";
const types={".html":"text/html",".mjs":"text/javascript",".css":"text/css",".wasm":"application/wasm",".txt":"text/plain"};
const sha=bytes=>createHash("sha256").update(bytes).digest("hex");
const executablePath=path.resolve("phase4b-probes/cft/chrome-headless-shell-linux64/chrome-headless-shell");

async function open(context) {
  const page=await context.newPage();
  const errors=[];
  page.on("pageerror",error=>errors.push(error.message));
  page.on("console",entry=>{if(entry.type()==="error")errors.push(entry.text());});
  page.setDefaultTimeout(6000);
  await page.route(origin+"/**",async route=>{
    const name=new URL(route.request().url()).pathname;
    const file=path.join(root,name==="/"?"/index.html":name);
    try { await route.fulfill({body:await fs.readFile(file),contentType:types[path.extname(file)]||"application/octet-stream"}); }
    catch { await route.fulfill({status:404,body:"Missing"}); }
  });
  await page.goto(origin);
  await page.waitForFunction(()=>document.documentElement.dataset.labReady==="true");
  return {page,errors};
}
const phase = page => page.locator("#main-motion svg").evaluate(svg=>svg.innerHTML);
const waitPhase = (page,html) => page.waitForFunction(previous=>document.querySelector("#main-motion svg")?.innerHTML!==previous,html);
const glyph = page => page.locator("#main-motion [data-loadometry-svg]").screenshot();
const select = (page,preset) => page.locator('#gallery button[data-preset="'+preset+'"]').click();

async function desktop(browser) {
  const context=await browser.newContext({viewport:{width:1360,height:950},acceptDownloads:true});
  const {page,errors}=await open(context);
  try {
    await page.locator("#main-motion [data-loadometry-svg]").waitFor({state:"visible"});
    assert.equal(await page.locator("head script").count(),1);
    assert.equal(await page.locator("#gallery button").count(),6);
    const block=sha(await glyph(page));
    await page.waitForTimeout(270);
    assert.notEqual(sha(await glyph(page)),block);
    await page.locator("#playback").click();
    await page.locator("#reset-phase").click();
    await page.locator("#main-motion [data-loadometry-svg]").waitFor({state:"visible"});
    const assembled=sha(await glyph(page));
    await page.waitForTimeout(190);
    assert.equal(sha(await glyph(page)),assembled);
    await page.locator("#control-palette").selectOption("mint");
    await page.waitForTimeout(90);
    assert.notEqual(sha(await glyph(page)),assembled);
    await page.locator("#control-variant").selectOption("rotating");
    assert.equal(await page.locator("#main-motion [data-loadometry-svg]").count(),0);
    assert.equal(await page.locator("#main-motion svg").count(),1);
    assert.equal(await page.locator("#control-primary").count(),1);
    await page.locator("#playback").click();
    await waitPhase(page,await phase(page));
    await page.locator("#reset-default").click();
    await page.locator("#main-motion [data-loadometry-svg]").waitFor({state:"visible"});

    for(const preset of ["orbit","helix","crystal","wave","particle"]){
      await select(page,preset);
      await page.locator("#main-motion svg g > :is(path,circle)").first().waitFor({state:"attached"});
      await waitPhase(page,await phase(page));
    }
    await select(page,"orbit");
    await page.locator("#playback").click();
    const resting=await phase(page);
    await page.waitForTimeout(150);
    assert.equal(await phase(page),resting);
    await page.locator("#reset-phase").click();
    const reset=await phase(page);
    await page.waitForTimeout(150);
    assert.equal(await phase(page),reset);
    await page.locator("#control-primary").fill("#57aaf3");
    assert.notEqual(await phase(page),reset);
    await page.locator("#control-secondary").fill("#fad1c9");
    await page.locator("#control-count").press("End");
    assert.equal(await page.locator("#main-motion svg circle").count(),13);
    await page.locator("#control-guides").uncheck();
    assert.equal(await page.locator('#main-motion svg path:not([display="none"])').count(),0);
    await page.locator("#control-speed").press("End");
    await page.locator("#control-amplitude").press("Home");
    await page.locator("#control-lighting").press("End");
    await page.locator("#control-opacity").press("Home");
    await page.locator("#control-scale").press("Home");
    await page.locator("#control-axis").selectOption("z");
    await page.locator("#control-easing").selectOption("sine");
    await page.locator('#background-controls [data-background="light"]').click();
    await page.locator("#control-container").press("Home");
    await page.locator("#frame-shape").selectOption("wide");
    assert.equal(await page.locator("#main-stage").getAttribute("data-tone"),"light");
    assert.match(await page.locator("#dimensions").textContent(),/^128 × 79 px$/);
    await page.getByRole("button",{name:"Use current settings for design B"}).click();
    await page.locator("#export-button").click();
    const json=JSON.parse(await page.locator("#export-json").inputValue());
    assert.equal(json.preview.preset,"orbit");
    assert.equal(json.preview.settings.primary,"#57aaf3");
    assert.equal(json.preview.settings.secondary,"#fad1c9");
    assert.equal(json.preview.settings.count,12);
    assert.equal(json.preview.settings.guides,false);
    assert.equal(json.preview.settings.speed,2.5);
    assert.equal(json.preview.settings.amplitude,0);
    assert.equal(json.preview.settings.lighting,1.5);
    assert.equal(json.preview.settings.opacity,0.25);
    assert.equal(json.preview.settings.scale,0.55);
    assert.equal(json.preview.settings.axis,"z");
    assert.equal(json.preview.settings.easing,"sine");
    assert.equal(json.container.shape,"wide");
    assert.deepEqual(json.comparison[1],json.preview);
    const download=page.waitForEvent("download");
    await page.locator("#save-json").click();
    const exported=JSON.parse(await fs.readFile(await (await download).path(),"utf8"));
    assert.deepEqual(exported,json);
    await page.getByRole("button",{name:"Close export"}).click();
    await page.locator("#reset-default").click();
    assert.equal(await page.locator("#control-primary").inputValue(),"#a184f7");
    assert.equal(await page.locator("#frame-shape").inputValue(),"square");
    await page.locator("#playback").click();
    await waitPhase(page,await phase(page));
    await select(page,"helix");
    await page.locator("#control-variant").selectOption("single");
    assert.equal(await page.locator('#main-motion svg circle:not([display="none"])').count(),8);
    await select(page,"crystal");
    await page.locator("#control-variant").selectOption("glass");
    assert(await page.locator("#main-motion svg path").evaluateAll(nodes=>nodes.some(node=>Number(node.getAttribute("opacity"))<1)));
    await page.locator("#control-variant").selectOption("fragments");
    await waitPhase(page,await phase(page));
    await select(page,"wave");
    await page.locator("#control-variant").selectOption("ribbon");
    await page.locator("#control-wavelength").press("End");
    assert.equal(Number(await page.locator("#control-wavelength").inputValue()),2.4);
    await select(page,"particle");
    await page.locator("#control-variant").selectOption("vortex");
    await waitPhase(page,await phase(page));
    for(const [scenario,status] of [["transition","Reports view loaded"],["api","Sample response received"],["ai","Demo draft is ready"],["splash","Workspace opened"],["audio","Demo preview ready"],["workspace","Variation added"]]){
      if(scenario==="ai") await page.locator("#demo-prompt").fill("Test of the independent application input");
      const card=page.locator("#scenario-"+scenario);
      await card.locator("button[data-start]").click();
      await card.locator("[data-loader] :is(svg,[data-loadometry-svg])").first().waitFor({state:"visible"});
      await card.getByText(status,{exact:true}).waitFor();
      assert.equal(await card.locator("[data-loader] .motion-slot").count(),0);
    }
    await page.waitForFunction(()=>!document.querySelector("#gallery [data-loadometry-svg]"));
    assert.deepEqual(errors,[]);
    console.log("Desktop: six animated presets; separate Block renderer; all controls; comparison; JSON; 6 simulations; offscreen withdrawal; zero app errors");
  } finally {await context.close();}
}

async function mobile(browser) {
  const context=await browser.newContext({viewport:{width:375,height:812},isMobile:true,hasTouch:true,deviceScaleFactor:2,reducedMotion:"reduce"});
  const {page,errors}=await open(context);
  try {
    assert.equal(await page.locator("#playback").isDisabled(),true);
    assert.equal(await page.locator("#motion-preference").isVisible(),true);
    await page.locator("#main-stage").scrollIntoViewIfNeeded();
    await page.locator("#main-motion [data-loadometry-svg]").waitFor({state:"visible"});
    const still=sha(await glyph(page));
    await page.waitForTimeout(250);
    assert.equal(sha(await glyph(page)),still);
    await select(page,"particle");
    await page.locator("#main-stage").scrollIntoViewIfNeeded();
    const initial=await phase(page);
    await page.waitForTimeout(200);
    assert.equal(await phase(page),initial);
    await page.locator("#size-grid").scrollIntoViewIfNeeded();
    await page.waitForFunction(()=>{
      const sizes=[...document.querySelectorAll("[data-actual-size]")];
      return sizes.every(e=>e.querySelector("circle"));
    });
    const boxes=await page.locator("[data-actual-size]").evaluateAll(nodes=>nodes.map(n=>[n.clientWidth,n.clientHeight]));
    assert.deepEqual(boxes,[[24,24],[48,48],[96,96],[160,160]]);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
    await page.screenshot({path:"/workspace/scratch/6800c9a90614/creative-mobile.png",fullPage:false});
    await page.emulateMedia({reducedMotion:"no-preference"});
    await page.locator("#main-stage").scrollIntoViewIfNeeded();
    await waitPhase(page,await phase(page));
    assert.deepEqual(errors,[]);
    console.log("Mobile 375 CSS px: no page overflow, all four exact sizes, system reduced motion and live preference change, zero app errors");
  } finally {await context.close();}
}

(async()=>{
 const browser=await chromium.launch({executablePath});
 try {if (!process.argv.includes("--mobile-only")) await desktop(browser);await mobile(browser);}
 finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
