import { bind, compile } from "../../experiments/wasm.js";
import type { Request } from "../../src/host.js";
import type { DemoIntegration } from "./svg-bootstrap.js";

async function start(status: HTMLOutputElement, integration: DemoIntegration) {
  const { module } = await compile("/wasm/ordinary.wasm");
  const { evaluate } = bind(await WebAssembly.instantiate(module));
  const hosts = Array.from(
    document.querySelectorAll<HTMLElement>(".slot"),
    (slot) => {
      const host = integration.mount(
        slot,
        {
          h: 0.5,
          g: 0.75,
          duration: 1_500_000,
          curve: slot.dataset.curve === "Linear" ? "Linear" : "EaseInOutSine",
        },
        evaluate,
      );
      if (slot.id === "fractional") host.theme("violet");
      return host;
    },
  );
  let requests: (Request | undefined)[] = [];
  const activate = () => {
    requests = hosts.map((host) => host.show());
    status.value = requests.some(Boolean)
      ? "Visual active"
      : "Visuals destroyed";
  };

  document.getElementById("activate")?.addEventListener("click", activate);
  document.getElementById("withdraw")?.addEventListener("click", () => {
    for (const request of requests) request?.withdraw();
    status.value = "Visual withdrawn";
  });
  const setPaused = (paused: boolean) => {
    for (const request of requests) request?.pause(paused);
    status.value = paused ? "Pause requested" : "Resume requested";
  };
  document
    .getElementById("pause")
    ?.addEventListener("click", () => setPaused(true));
  document
    .getElementById("resume")
    ?.addEventListener("click", () => setPaused(false));
  document.getElementById("destroy")?.addEventListener("click", () => {
    for (const host of hosts) host.destroy();
    status.value = "Visuals destroyed";
  });
  document.getElementById("conceal")?.addEventListener("click", (event) => {
    const tall = document.getElementById("tall");
    const button = event.currentTarget;
    if (!tall || !(button instanceof HTMLButtonElement)) return;
    tall.hidden = !tall.hidden;
    button.textContent = tall.hidden ? "Restore tall slot" : "Hide tall slot";
    button.setAttribute("aria-pressed", String(tall.hidden));
  });
  document.getElementById("button")?.addEventListener("click", () => {
    status.value = "Button activated";
  });
  activate();
}

export function run(integration: DemoIntegration) {
  const status = document.querySelector<HTMLOutputElement>("#status");
  if (status) {
    void start(status, integration).catch((cause) => {
      status.value =
        cause instanceof Error ? cause.message : "Initialization failed";
    });
  }
}
