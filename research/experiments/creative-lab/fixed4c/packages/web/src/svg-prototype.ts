import { browserPlatform } from "./browser.js";
import { type Enrollment, enrolled } from "./browser-native.js";
import type { Evaluate, Motion } from "./evaluator.js";
import { Host } from "./host.js";
import { freeze, uncurry } from "./intrinsics.js";
import { svgPreparation } from "./svg-geometry.js";
import { svgSurface } from "./svg-surface.js";

const destroyHost = uncurry(Host.prototype.destroy);
const showHost = uncurry(Host.prototype.show);
const replaceHost = uncurry(Host.prototype.replace);
const themeHost = uncurry(Host.prototype.theme);
const suppressHost = uncurry(Host.prototype.suppress);

export type Prototype = Pick<
  Host,
  "show" | "replace" | "theme" | "suppress" | "destroy"
>;

/** Private factory reached through the Owner-controlled document entry. */
export function svgPrototype(
  enrollment: Enrollment,
  slot: HTMLElement,
  motion: Motion,
  evaluate: Evaluate,
  delay = 0,
): Prototype {
  const realm = enrolled(enrollment);
  realm.assertSlot(slot);
  const configuration = freeze({ ...motion });
  const host = new Host(
    browserPlatform(enrollment, slot, () => svgSurface(enrollment, slot)),
    async () => ({ evaluate, prepare: svgPreparation(configuration) }),
    configuration,
    delay,
  );
  const destroy = () => {
    destroyHost(host);
    untrack();
  };
  const untrack = realm.track(destroy);
  return freeze({
    show: () => showHost(host),
    replace: () => replaceHost(host),
    theme: (theme: string) => themeHost(host, theme),
    suppress: (value: boolean) => suppressHost(host, value),
    destroy,
  });
}
