import { browserPlatform } from "./browser.js";
import type { Evaluate, Motion } from "./evaluator.js";
import { Host } from "./host.js";
import { svgPreparation } from "./svg-geometry.js";
import { svgSurface } from "./svg-surface.js";

/** Private local prototype. Supply the ordinary Wasm experiment's evaluator. */
export function svgPrototype(
  slot: HTMLElement,
  motion: Motion,
  evaluate: Evaluate,
) {
  const configuration = Object.freeze({ ...motion });
  return new Host(
    browserPlatform(slot, () => svgSurface(slot)),
    async () => ({ evaluate, prepare: svgPreparation(configuration) }),
    configuration,
  );
}
