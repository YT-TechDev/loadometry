import type { Loader, LoaderOptions } from "../../src/loader.js";

const configurations = {
  block: {
    default: { preset: "block" },
    custom: {
      version: 1,
      preset: "block",
      object: { halfEdge: 0.65, gap: 1.35, durationMs: 1100, easing: "linear" },
    },
  },
  orbit: {
    default: { preset: "orbit" },
    custom: {
      version: 1,
      preset: "orbit",
      object: { count: 5, radius: 1.2, size: 0.4, durationMs: 2200 },
    },
  },
};

type CreateLoader = (options: LoaderOptions) => Loader;

function mountPanel(
  preset: keyof typeof configurations,
  createLoader: CreateLoader,
) {
  const panel = document.getElementById(preset);
  const slot = panel?.querySelector<HTMLElement>(".slot");
  const controls = panel?.querySelectorAll<HTMLButtonElement>(
    "button[data-action]",
  );
  const select = panel?.querySelector("select");
  const json = panel?.querySelector("pre");
  const status = panel?.querySelector("output");
  if (!slot || !controls || !select || !json || !status) return;

  let loader: Loader | undefined;
  const renderControls = (message: string) => {
    for (const button of controls) {
      button.disabled =
        button.dataset.action === "remount" ? !!loader : !loader;
    }
    status.value = message;
  };
  const mount = () => {
    const variant = select.value === "custom" ? "custom" : "default";
    const serialized = JSON.stringify(configurations[preset][variant], null, 2);
    json.textContent = serialized;
    loader?.destroy();
    loader = undefined;
    try {
      loader = createLoader({
        container: slot,
        config: JSON.parse(serialized),
      });
      loader.show();
      renderControls("Show requested");
    } catch (error) {
      renderControls(error instanceof Error ? error.message : "Mount failed");
    }
  };

  for (const button of controls) {
    button.addEventListener("click", () => {
      switch (button.dataset.action) {
        case "show":
          loader?.show();
          renderControls("Show requested");
          break;
        case "hide":
          loader?.hide();
          renderControls("Hidden");
          break;
        case "pause":
          loader?.pause();
          renderControls("Pause requested");
          break;
        case "resume":
          loader?.resume();
          renderControls("Resume requested");
          break;
        case "destroy":
          loader?.destroy();
          loader = undefined;
          renderControls("Destroyed");
          break;
        case "remount":
          mount();
          break;
      }
    });
  }
  select.addEventListener("change", mount);
  mount();
}

export function run(createLoader: CreateLoader) {
  const preference = matchMedia("(prefers-reduced-motion: reduce)");
  const motion = document.getElementById("motion");
  const updatePreference = () => {
    if (motion) {
      motion.textContent = preference.matches
        ? "Reduced motion · static poses"
        : "Motion enabled · follows system preference";
    }
  };
  preference.addEventListener("change", updatePreference);
  updatePreference();
  mountPanel("block", createLoader);
  mountPanel("orbit", createLoader);
}
