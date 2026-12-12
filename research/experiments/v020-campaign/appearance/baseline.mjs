import {createLoader} from "./packed-entry.js";
import {presets,sizes} from "./appearance.mjs";
const target=document.querySelector("#baseline");
const receipts=[];
for(const size of sizes) for(const preset of presets) {
  const slot=document.createElement("div");
  slot.className="slot";
  slot.id=`source-${size}-${preset}`;
  slot.style.setProperty("--size",`${size}px`);
  target.append(slot);
  const loader=createLoader({container:slot,config:{preset,object:{phase:.25}}});
  loader.show();
  loader.pause();
  receipts.push({id:slot.id,loader});
}
globalThis.baselines=receipts;
