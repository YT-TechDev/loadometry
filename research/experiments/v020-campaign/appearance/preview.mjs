import {presets,createMirror,makeMirror} from "./appearance.mjs";
import {renderRefinement} from "./geometry.mjs";
const doc = id => document.getElementById(id);
const snapshots = await fetch("./held-frames.json").then(response=> {
  if(!response.ok) throw new Error("Run the held-frame capture first");
  return response.json();
});
const gallery=doc("gallery");
const state=doc("state");
const number=id=>Number(doc(id).value);
function row(label) {
  const section=document.createElement("section");
  const heading=document.createElement("h2");
  heading.textContent=label;
  const row=document.createElement("div");
  row.className="row";
  section.append(heading,row);
  gallery.append(section);
  return row;
}
function slot(row,id,preset,size) {
  const figure=document.createElement("figure");
  const slot=document.createElement("div");
  const label=document.createElement("figcaption");
  label.textContent=preset;
  slot.className="slot";
  slot.id=id;
  figure.style.setProperty("--size",`${size}px`);
  figure.append(slot,label);
  row.append(figure);
  return slot;
}
let selectedSize, selectedPhase;
const mirrors = new Map();
function draw() {
  gallery.classList.toggle("dark",doc("background").value==="dark");
  const size=number("size");
  const base=doc("base").value;
  const opacity=number("opacity");
  const intensity=number("shading");
  const modes=[
    ["default","Packed default mirror",{}],
    ["base","Derived opaque tones",{mode:"base",base}],
    ["direct","Direct opaque tone ramp",{mode:"direct"}],
    ["opacity","Default tone with group opacity",{opacity}],
    ["shade","Derived tones with variable shading",{mode:"base",base,intensity}],
  ];
  if (selectedSize!==size) {
    selectedSize=size;
    selectedPhase=undefined;
    mirrors.clear();
    gallery.replaceChildren();
    for(const [key,title] of modes) {
      const group=row(title);
      mirrors.set(key,presets.map(preset=>createMirror(snapshots[size][preset],slot(group,`${key}-${preset}`,preset,size))));
    }
    const group=row("Refinements · baseline pose / Creative Lab phase");
    for(const preset of ["helix","wave"]) {
      makeMirror(snapshots[size][preset],slot(group,`compare-${preset}`,`${preset} · default`,size));
      slot(group,`refined-${preset}`,`${preset} · candidate`,size);
    }
  }
  for(const [key,,options] of modes) for(const mirror of mirrors.get(key)) mirror.paint(options);
  const phase=number("phase");
  if (phase!==selectedPhase) {
    selectedPhase=phase;
    for(const preset of ["helix","wave"]) renderRefinement(preset,doc(`refined-${preset}`),phase,size);
  }
  state.textContent=`Ready: ${size} CSS px · ${doc("background").value}`;
}
doc("controls").addEventListener("submit",event=>event.preventDefault());
doc("controls").addEventListener("input",draw);
draw();
globalThis.appearanceReady=true;
