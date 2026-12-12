import { mountRetargeting } from "./retarget-panel.mjs";
import { mountCameraComposition } from "./composition-panel.mjs";
import { mountCameraTransition } from "./transition-panel.mjs";
import { defaultsFor, presets } from "./geometry.mjs";
import { createMotionHub } from "./motion.mjs";
import { mountScenarios } from "./scenarios.mjs";
import { createStudio } from "./studio.mjs";
import { cameraPresets, cameraMotionDefaults, normalized, wrap } from "./camera.mjs";
import { configurationFor, importConfiguration, compositions, EASINGS, LOOPS,
  DIRECTIONS, AXES, VARIANTS, COUNTS } from "./config.mjs";

const byId = id => document.getElementById(id);
const keys = Object.keys(presets);
const playIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 5 12 7-12 7z"/></svg>';
const pauseIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5v14m6-14v14"/></svg>';
const percentage = n => Math.round(n * 100) + "%";
const create = (tag, classes, text) => {
  const node = document.createElement(tag);
  if (classes) node.className = classes;
  if (text !== undefined) node.textContent = text;
  return node;
};

function addSelect(parent, key, label, options, value, change, optionsFullWidth = false) {
  const row = create("div", optionsFullWidth ? "control-line control-width" : "inline-control");
  const labelNode = create("label", undefined, label);
  labelNode.htmlFor = "control-" + key;
  const select = create("select");
  select.id = labelNode.htmlFor;
  for (const [id, text] of options) {
    const option = create("option", undefined, text);
    option.value = id;
    select.append(option);
  }
  select.value = value;
  select.addEventListener("change", () => change(select.value));
  row.append(labelNode, select);
  parent.append(row);
}

function addRange(parent, key, label, [min, max, step], value, change, format = percentage) {
  const row = create("div", "control-line");
  const head = create("span");
  const labelNode = create("label", undefined, label);
  labelNode.htmlFor = "control-" + key;
  const output = create("output", undefined, format(value));
  output.htmlFor = labelNode.htmlFor;
  const input = create("input");
  input.type = "range";
  input.id = labelNode.htmlFor;
  Object.assign(input, { min, max, step, value });
  input.setAttribute("aria-valuetext", format(value));
  input.addEventListener("input", () => {
    const next = input.valueAsNumber;
    output.textContent = format(next);
    input.setAttribute("aria-valuetext", output.textContent);
    change(next);
  });
  head.append(labelNode, output);
  row.append(head, input);
  parent.append(row);
}

function addColors(parent, settings, update) {
  const group = create("div", "color-fields");
  for (const [key, title] of [["primary","Primary"],["secondary","Secondary"]]) {
    const label = create("label", "color-field");
    const input = create("input");
    input.type = "color";
    input.id = "control-" + key;
    input.value = settings[key];
    input.addEventListener("input", () => update(key, input.value));
    label.append(input, create("span", undefined, title));
    group.append(label);
  }
  parent.append(group);
}

function checkbox(parent, key, title, checked, change) {
  const row = create("div", "inline-control");
  const label = create("label", undefined, title);
  label.htmlFor = "control-" + key;
  const input = create("input");
  input.type = "checkbox";
  input.id = label.htmlFor;
  input.checked = checked;
  input.addEventListener("change", () => change(input.checked));
  row.append(label, input);
  parent.append(row);
}

function makeGroup(parent, name) {
  const group = create("section", "control-group");
  group.append(create("h4", undefined, name));
  parent.append(group);
  return group;
}

const sections = [
  ["playback","Playback"], ["camera","Camera"], ["cameraMotion","Camera Motion"],
  ["object","Object Motion"], ["material","Material"], ["lighting","Lighting"], ["preview","Preview"],
];
const ratios = { square: 1, wide: 1.62, tall: 0.71 };
const signedAngle = value => ((value + 180) % 360 + 360) % 360 - 180;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const seconds = value => Number(value.toFixed(2)) + " s";
const degrees = value => Math.round(value) + "°";
const multiplier = value => value.toFixed(2) + "×";
const signHelp = "Right-handed axes. +X right, +Y up, +Z toward the resting camera. Orbit Left turns from +Z toward −X. Diagonal Upper Left reverses the same inclined axis as Upper Right.";
const loopHelp = "Duration is one complete cycle in Repeat and one directional leg in Ping-pong. Partial camera ranges return smoothly within each Repeat cycle.";

function copy(value) { return structuredClone(value); }
function tip(parent, text) { parent.append(create("p","control-tip",text)); }

function vectorInputs(parent, title, values, [min,max], update) {
  const label = create("div","control-line");
  label.append(create("span",undefined,title));
  const row = create("div","axis-values");
  const notice = create("p","field-notice");
  notice.setAttribute("role","status");
  const inputs = values.map((value, index) => {
    const axis = "XYZ"[index];
    const part = create("label",undefined,axis);
    const input = create("input","scenario-text");
    input.type = "number";
    input.min = min;
    input.max = max;
    input.step = "any";
    input.value = Number(value.toFixed(4));
    input.setAttribute("aria-label",title+" "+axis);
    part.append(input);
    row.append(part);
    return input;
  });
  for (const input of inputs) input.addEventListener("change", () => {
    const vector = inputs.map(entry => entry.valueAsNumber);
    if (vector.some(value => !Number.isFinite(value) || value < min || value > max)) {
      notice.textContent = "Enter three numbers from " + min + " to " + max + ".";
      return;
    }
    try {
      const accepted = update(vector);
      notice.textContent = "";
      for (const [i,input] of inputs.entries()) input.value = Number(accepted[i].toFixed(4));
    } catch (cause) { notice.textContent = cause.message; }
  });
  label.append(row,notice);
  parent.append(label);
}

export function run(reference) {
  let config = configurationFor("block");
  let section = "cameraMotion";
  const saved = new Map();
  const galleries = new Map();
  let scrubHeld = false;
  let main;
  const legacy = createMotionHub(reference);
  const studio = createStudio(updateReadout, message => {
    byId("stage-message").hidden = false;
    byId("stage-message").textContent = message;
  });

  function updateReadout() {
    if (!main) return;
    const { playing, reduced, backend } = studio.state();
    const engine = byId("preview-engine");
    const label = "Experimental · " + backend;
    if (engine.textContent !== label) engine.textContent = label;
    const paused = !playing || reduced;
    const trigger = byId("playback");
    trigger.disabled = reduced;
    if (trigger.dataset.paused !== String(paused)) {
      trigger.dataset.paused = String(paused);
      byId("playback-label").textContent = paused ? "Play" : "Pause";
      byId("playback-icon").innerHTML = paused ? playIcon : pauseIcon;
    }
    byId("motion-preference").hidden = !reduced;
    const phase = wrap(main.timeline.seconds / config.playback.span);
    if (!scrubHeld) byId("scrub").value = Math.round(phase * 1000);
    byId("timeline-time").textContent = seconds(phase * config.playback.span) + " / " + seconds(config.playback.span);
    const track = byId("track-phase");
    if (track) track.textContent = (section === "object" ? "Object phase " : "Camera phase ")
      + percentage(section === "object" ? main.timeline.object : main.timeline.camera);
  }

  function selectPreset(preset) {
    if (config.preset === preset) return;
    saved.set(config.preset,{ object:copy(config.object), material:copy(config.material) });
    const next = configurationFor(preset);
    const local = saved.get(preset);
    const transferable = Object.fromEntries(["playback","camera","cameraMotion","lighting","preview"].map(name => [name,config[name]]));
    config = { ...next, ...transferable, ...local };
    main.setConfig(config);
    main.timeline.object = wrap(config.object.phase);
    showSelection();
    showControls();
  }
  for (const key of keys) {
    const preset = presets[key];
    const button = create("button","preset");
    button.type = "button";
    button.dataset.preset = key;
    button.setAttribute("aria-label",preset.name);
    const stage = create("span","thumbnail");
    const slot = create("span","motion-box");
    slot.setAttribute("aria-hidden","true");
    stage.append(slot);
    const footer = create("span","preset-footer");
    footer.append(create("span","preset-name",preset.name),create("span","preset-detail",preset.detail));
    button.append(stage,footer);
    button.addEventListener("click", () => selectPreset(key));
    galleries.set(key,button);
    byId("gallery").append(button);
    legacy.make(slot,key,defaultsFor(key));
  }

  main = studio.make(config);
  main.attach(byId("main-motion"));
  const tiles = [24,48,96,160].map(size => {
    const tile = create("div","size-tile preview-surface");
    const slot = create("span","motion-box");
    slot.dataset.actualSize = size;
    slot.style.width = slot.style.height = size + "px";
    slot.setAttribute("aria-hidden","true");
    tile.append(slot,create("span",undefined,size+" × "+size));
    byId("size-grid").append(tile);
    main.attach(slot);
    return tile;
  });

  for (const [side,initial] of [["A","reference"],["B","crystal"]]) {
    const card = create("article","panel comparison-card");
    const head = create("header","comparison-header");
    const label = create("label");
    const choose = create("select");
    choose.setAttribute("aria-label","Preset for design "+side);
    for (const [key,name] of [["reference","Pinned Block reference"],...keys.map(key => [key,presets[key].name])]) {
      const entry = create("option",undefined,name);
      entry.value = key;
      choose.append(entry);
    }
    choose.value = initial;
    label.append(create("span",undefined,"Design "+side),choose);
    const pin = create("button","button button-quiet","Use current");
    pin.type = "button";
    pin.setAttribute("aria-label","Use current configuration for design "+side);
    head.append(label,pin);
    const stage = create("div","comparison-stage preview-surface");
    const slot = create("div","motion-box");
    slot.setAttribute("aria-hidden","true");
    stage.append(slot);
    const caption = create("p","comparison-caption");
    card.append(head,stage,caption);
    byId("comparison-grid").append(card);
    let view;
    function swap(preset,pinned) {
      view?.destroy();
      choose.value = preset;
      if (preset === "reference") {
        stage.dataset.tone = "dark";
        view = legacy.make(slot,"block",defaultsFor("block"));
        caption.textContent = "Rust/Wasm · fixed camera · pinned reference";
      } else {
        const next = pinned ? copy(config) : configurationFor(preset);
        view = studio.make(next);
        view.attach(slot);
        stage.dataset.tone = next.preview.background;
        caption.textContent = pinned ? "Experimental · captured configuration" : "Experimental · preset defaults";
      }
    }
    choose.addEventListener("change",()=>swap(choose.value,false));
    pin.addEventListener("click",()=>swap(config.preset,true));
    swap(initial,false);
  }

  const frame = byId("main-frame");
  const stage = byId("main-stage");
  const measure = new ResizeObserver(entries => {
    const { width,height } = entries[0].contentRect;
    byId("dimensions").textContent = Math.round(width)+" × "+Math.round(height)+" CSS px";
  });
  measure.observe(frame);

  function showSelection() {
    const { preset,preview } = config;
    for (const [key,button] of galleries) button.setAttribute("aria-pressed",String(key===preset));
    byId("preview-title").textContent = presets[preset].name;
    byId("control-description").textContent = presets[preset].description;
    byId("composition").textContent = compositions[preset].label;
    frame.style.setProperty("--frame-width",preview.width+"px");
    frame.style.setProperty("--frame-ratio",ratios[preview.shape]);
    stage.dataset.tone = preview.background;
    for (const tile of tiles) tile.dataset.tone = preview.background;
    for (const button of byId("background-controls").querySelectorAll("button"))
      button.setAttribute("aria-pressed",String(button.dataset.background===preview.background));
    main.refresh();
  }

  for (const [key,label] of sections) {
    const button = create("button",undefined,label);
    button.type = "button";
    button.dataset.section = key;
    button.setAttribute("aria-controls","controls");
    button.addEventListener("click",() => { section=key;showControls(); });
    byId("control-tabs").append(button);
  }

  function applyValue(key,value) {
    config[section][key] = value;
    if (key === "phase" && (section === "object" || section === "cameraMotion"))
      main.timeline[section === "object" ? "object" : "camera"] = wrap(value);
    if (section === "preview") showSelection();
    else main.refresh();
  }

  function resetSection() {
    const base = configurationFor(config.preset);
    config[section] = base[section];
    if (section === "playback") {
      // Reset the global display clock and rate. The object and camera keep their poses.
      main.timeline.seconds = 0;
    } else if (section === "object") main.timeline.object = base.object.phase;
    else if (section === "cameraMotion") main.timeline.camera = base.cameraMotion.phase;
    showControls();
    showSelection();
  }

  function showControls() {
    const root = byId("controls");
    root.replaceChildren();
    for (const button of byId("control-tabs").children)
      button.setAttribute("aria-pressed",String(button.dataset.section===section));
    const title = sections.find(([id])=>id===section)[1];
    const head = create("header","control-panel-heading");
    const reset = create("button","text-button","Reset "+title);
    reset.type = "button";
    reset.addEventListener("click",()=>{ resetSection();byId("controls").querySelector("button").focus(); });
    head.append(create("h4",undefined,title),reset);
    root.append(head);
    const list = create("div","control-group");
    root.append(list);
    const data = config[section];
    const range = (key,label,min,max,step,format) => addRange(list,key,label,[min,max,step],data[key],value=>applyValue(key,value),format);
    const choose = (key,label,options,onChange = value=>applyValue(key,value)) => addSelect(list,key,label,options,data[key],onChange);
    const check = (key,label) => checkbox(list,key,label,data[key],value=>applyValue(key,value));
    const track = () => {
      range("duration","Duration",0.25,60,0.05,seconds);
      range("rate","Local rate",0.1,5,0.1,multiplier);
      range("phase","Initial phase",0,1,0.01,percentage);
      choose("direction","Direction",DIRECTIONS);
      choose("easing","Easing",EASINGS);
      choose("loop","Loop",LOOPS);
      const readout = create("output","control-tip");
      readout.id = "track-phase";
      list.append(readout);
    };
    if (section === "playback") {
      range("speed","Global speed",0.1,5,0.1,multiplier);
      choose("direction","Global direction",DIRECTIONS);
      range("span","Scrub span",2,60,1,seconds);
      range("initial","Initial timeline phase",0,1,0.01,percentage);
      tip(list,"Scrubbing moves both tracks. The timeline display wraps without restarting either track.");
    } else if (section === "camera") {
      range("yaw","Yaw", -180,180,1,degrees);
      range("pitch","Pitch",-89,89,1,degrees);
      range("roll","Roll",-180,180,1,degrees);
      range("zoom","Zoom",0.5,2,0.01,multiplier);
      choose("fit","Framing",[["auto","Automatic fit"],["manual","Manual distance"]]);
      vectorInputs(list,"Target",data.target,[-0.75,0.75],value=>{applyValue("target",value);return value;});
      tip(list,"Automatic fit uses the same distance throughout each preset’s rotation. Zoom and target changes can crop the preview.");
    } else if (section === "cameraMotion") {
      choose("preset","Camera path",Object.entries(cameraPresets).map(([id,preset])=>[id,preset.label]),value=>{
        config.cameraMotion = cameraMotionDefaults(value);
        main.timeline.camera = config.cameraMotion.phase;
        showControls();
        byId("control-preset").focus();
        main.refresh();
      });
      if (data.preset !== "fixed") {
        if (data.preset === "custom") vectorInputs(list,"Rotation axis",data.axis,[-1,1],
          value=>{const unit=normalized(value);applyValue("axis",unit);return unit;});
        else tip(list,"Axis · " + data.axis.map(value=>Number(value.toFixed(2))).join(", "));
        range("range","Angular range",0,360,1,degrees);
        track();
        tip(list,loopHelp);
      } else tip(list,"Use Camera or drag the preview to change the fixed view.");
      tip(list,signHelp);
    } else if (section === "object") {
      check("enabled","Animate object");
      if (VARIANTS[config.preset]) choose("variant","Geometry",VARIANTS[config.preset],value=>{
        applyValue("variant",value);
        if(config.preset==="block"){showControls();byId("control-variant").focus();}
      });
      if (Object.hasOwn(data,"axis") && (config.preset!=="block" || data.variant==="rotate"))
        choose("axis","Object axis",AXES);
      range("amplitude","Amplitude",0,1.55,0.05,percentage);
      if (COUNTS[config.preset]) {
        const [min,max,label] = COUNTS[config.preset];
        range("count",label,min,max,1,String);
      }
      if (config.preset === "orbit") check("guides","Show orbital paths");
      if (config.preset === "wave") range("wavelength","Wavelength",0.65,2.4,0.05,multiplier);
      track();
      tip(list, "Duration is a complete cycle in Repeat and one directional traversal in Ping-pong. Block’s Repeat includes assembly and return.");
    } else if (section === "material") {
      addColors(list,data,applyValue);
      range("opacity","Opacity",0.15,1,0.01,percentage);
      check("shading","Use face or surface shading");
      tip(list,"The experimental preview uses smooth shading for spheres and flat shading for polygons. Orbit guides are unlit. The pinned Block keeps its own palette and lighting.");
    } else if (section === "lighting") {
      choose("space","Light space",[["world","World space"],["camera","Camera relative"]]);
      range("ambient","Ambient light",0,1.2,0.01,percentage);
      range("directional","Directional light",0,1.5,0.01,percentage);
      range("azimuth","Light azimuth",-180,180,1,degrees);
      range("elevation","Light elevation",-89,89,1,degrees);
      tip(list,"Enable surface shading in Material to see the effect of these controls.");
    } else {
      choose("shape","Container",[["square","Square"],["wide","Wide"],["tall","Tall"]]);
      range("width","Requested width",144,480,1,value=>value+" px");
      choose("background","Background",[["dark","Dark"],["light","Light"]]);
      tip(list,"The actual-size previews use the same design at 24, 48, 96 and 160 CSS px.");
    }
    updateReadout();
  }

  byId("composition").addEventListener("click",()=>{
    const arrangement = compositions[config.preset];
    config.cameraMotion = {...cameraMotionDefaults(arrangement.camera),duration:arrangement.duration};
    if (arrangement.variant) config.object.variant = arrangement.variant;
    config.object.enabled = true;
    main.timeline.camera = config.cameraMotion.phase;
    showControls();
    main.refresh();
  });
  byId("reset-all").addEventListener("click",()=>{
    config = configurationFor(config.preset);
    main.setConfig(config);
    main.timeline.reset(config);
    showSelection();
    showControls();
  });
  byId("playback").addEventListener("click",()=>{studio.toggle();legacy.toggle();});
  byId("reset-phase").addEventListener("click",()=>{main.timeline.reset(config);main.refresh();});
  const scrub = byId("scrub");
  scrub.addEventListener("pointerdown",()=>{scrubHeld=true;});
  for (const type of ["pointerup","pointercancel","blur"]) scrub.addEventListener(type,()=>{scrubHeld=false;});
  scrub.addEventListener("input",()=>{
    main.timeline.scrub(Math.min(0.999999,scrub.valueAsNumber/1000),config);
    main.refresh();
  });
  for (const button of byId("background-controls").querySelectorAll("button")) {
    button.addEventListener("click",()=>{
      config.preview.background=button.dataset.background;
      showSelection();
      if(section==="preview")showControls();
    });
  }

  function gesture(yaw,pitch,zoom) {
    config.camera.yaw = signedAngle(yaw);
    config.camera.pitch = clamp(pitch,-89,89);
    config.camera.zoom = clamp(zoom,0.5,2);
    if (section === "camera") {
      for (const [key,format] of [["yaw",degrees],["pitch",degrees],["zoom",multiplier]]) {
        const input = byId("control-"+key);
        input.value = config.camera[key];
        input.closest(".control-line").querySelector("output").textContent = format(config.camera[key]);
        input.setAttribute("aria-valuetext",format(config.camera[key]));
      }
    }
    main.refresh();
  }

  const pointers = new Map();
  const distance = points => Math.hypot(points[0].x-points[1].x,points[0].y-points[1].y);
  stage.addEventListener("pointerdown",event=>{
    if (event.button!==0 || pointers.size>=2) return;
    pointers.set(event.pointerId,{x:event.clientX,y:event.clientY});
    stage.setPointerCapture(event.pointerId);
    stage.dataset.dragging="true";
    event.preventDefault();
  });
  stage.addEventListener("pointermove",event=>{
    const from = pointers.get(event.pointerId);
    if (!from) return;
    const before = [...pointers.values()];
    const next = {x:event.clientX,y:event.clientY};
    pointers.set(event.pointerId,next);
    const {yaw,pitch,zoom} = config.camera;
    if (pointers.size===2) {
      if (distance(before)>2) gesture(yaw,pitch,zoom*distance([...pointers.values()])/distance(before));
    } else gesture(yaw-(next.x-from.x)*0.43,pitch+(next.y-from.y)*0.43,zoom);
  });
  for (const type of ["pointerup","pointercancel","lostpointercapture"]) stage.addEventListener(type,event=>{
    pointers.delete(event.pointerId);
    if (!pointers.size) delete stage.dataset.dragging;
  });
  stage.addEventListener("keydown",event=>{
    if (!["ArrowLeft","ArrowRight","ArrowUp","ArrowDown","+","=","-"].includes(event.key)) return;
    event.preventDefault();
    const {yaw,pitch,zoom} = config.camera;
    gesture(yaw+(event.key==="ArrowRight"?5:event.key==="ArrowLeft"?-5:0),
      pitch+(event.key==="ArrowUp"?5:event.key==="ArrowDown"?-5:0),
      zoom*(event.key==="-"?0.91:event.key==="+"||event.key==="="?1.1:1));
  });

  const full = byId("fullscreen-dialog");
  const previewCard = byId("preview-card");
  const placeholder = document.createComment("Preview position");
  function fullscreenLabel() {
    byId("fullscreen").textContent = document.fullscreenElement || full.open ? "Exit fullscreen" : "Fullscreen";
  }
  full.addEventListener("close",()=>{
    placeholder.replaceWith(previewCard);
    fullscreenLabel();
    byId("fullscreen").focus();
  });
  document.addEventListener("fullscreenchange",fullscreenLabel);
  byId("fullscreen").addEventListener("click",async()=>{
    if (full.open) {full.close();return;}
    if (document.fullscreenElement) {await document.exitFullscreen();return;}
    try {
      if (previewCard.requestFullscreen) {await previewCard.requestFullscreen();return;}
    } catch { /* A modal keeps the preview fullscreen on platforms without element fullscreen. */ }
    previewCard.before(placeholder);
    full.append(previewCard);
    full.showModal();
    fullscreenLabel();
    byId("fullscreen").focus();
  });

  byId("export-button").addEventListener("click",()=>{
    byId("export-json").value=JSON.stringify(config,null,2)+"\n";
    byId("export-status").textContent="";
    byId("export-dialog").showModal();
  });
  byId("copy-json").addEventListener("click",async()=>{
    const field=byId("export-json");
    try {await navigator.clipboard.writeText(field.value);byId("export-status").textContent="Configuration copied.";}
    catch {field.focus();field.select();byId("export-status").textContent="Select and copy the JSON text.";}
  });
  byId("save-json").addEventListener("click",()=>{
    const url=URL.createObjectURL(new Blob([byId("export-json").value],{type:"application/json"}));
    const anchor=create("a");
    anchor.href=url;
    anchor.download="loadometry-"+config.preset+"-motion.json";
    anchor.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
    byId("export-status").textContent="Download requested.";
  });
  byId("import-button").addEventListener("click",()=>{
    byId("import-status").textContent="";
    byId("import-dialog").showModal();
  });
  byId("import-file").addEventListener("change",async event=>{
    const file=event.target.files[0];
    if (!file) return;
    try {
      if(file.size>32_768)throw new Error("Choose a configuration smaller than 32 KB.");
      byId("import-json").value=await file.text();
      byId("import-status").textContent="File loaded. Apply configuration to use it.";
    } catch(cause){byId("import-status").textContent=cause.message;}
    event.target.value="";
  });
  byId("apply-import").addEventListener("click",()=>{
    try {
      const next=importConfiguration(byId("import-json").value);
      saved.set(config.preset,{object:copy(config.object),material:copy(config.material)});
      config=next;
      main.setConfig(config);
      main.timeline.reset(config);
      showSelection();
      showControls();
      byId("import-dialog").close();
    } catch(cause){byId("import-status").textContent=cause.message;}
  });

  const clearRetargeting = mountRetargeting(byId("camera-retargeting"), studio);
  const clearComposition = mountCameraComposition(byId("camera-composition"), studio);
  const clearTransition = mountCameraTransition(byId("camera-transition"), studio);
  const clear = mountScenarios(byId("scenario-grid"),legacy);
  window.addEventListener("pagehide",()=>{
    clearRetargeting();
    clearComposition();
    clearTransition();
    clear();
    measure.disconnect();
    studio.destroy();
    legacy.destroy();
  },{once:true});
  window.addEventListener("pageshow",event=>{if(event.persisted)location.reload();});
  showSelection();
  showControls();
  document.documentElement.dataset.labReady="true";
}
