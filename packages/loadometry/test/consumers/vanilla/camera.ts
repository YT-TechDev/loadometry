import { createCameraLoader, normalizeConfig } from "loadometry";
import { attachCameraInteraction } from "./interaction.js";

const container = document.querySelector<HTMLElement>("#spinner")!;
const status = document.querySelector<HTMLElement>('[role="status"]')!;
const reset = document.querySelector<HTMLButtonElement>("#reset")!;
const config = normalizeConfig({ preset: "wave", object: { amplitude: 0 } });
const loader = createCameraLoader({ container, config });
const home = loader.getCameraPose();
loader.show();

// The application takes pointer and wheel input only over its own surface.
// The sibling keeps native scrolling. R1-01: hold internally for exact takeover.
const detach = attachCameraInteraction(loader, container);
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
reset.onclick = () => loader.transitionCamera({ target: home, durationMs: reduced.matches ? 0 : 600 });

Object.assign(window, {
  fixture: {
    loader,
    tint(enabled: boolean) {
      loader.configure(enabled ? { ...config, appearance: { baseColor: "#FF0000" } } : config);
    },
    finish() {
      detach();
      reset.onclick = null;
      loader.destroy();
      status.textContent = "Ready";
    },
  },
});
