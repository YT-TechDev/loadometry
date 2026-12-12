import { bind, compile } from "/dist/experiments/wasm.js";

export async function run(integration) {
  const { bytes, sha256, module } = await compile("/wasm/ordinary.wasm");
  const { evaluate } = bind(await WebAssembly.instantiate(module));
  const motion = { h: 0.5, g: 0.75, duration: 1_500_000, curve: "Linear" };
  const hosts = new Map();
  const failures = new Set();
  const requests = new Map();
  const result = document.querySelector("#result");
  let completed = 0;

  document.querySelector("#finish").addEventListener("click", () => {
    result.textContent = `Completed ${++completed}: ${document.querySelector("#entry").value}`;
  });
  document.querySelector("#finish-second").addEventListener("click", () => {
    document.querySelector("#second-result").textContent = "Separate work done";
  });
  const dialog = document.querySelector("dialog");
  document.querySelector("#open").addEventListener("click", () => {
    dialog.showModal();
  });
  document.querySelector("#dismiss").addEventListener("click", () => {
    dialog.close();
  });

  function mount(slot, index) {
    const configuration = {
      ...motion,
      duration: motion.duration + index * 20_000,
      curve: index % 2 ? "EaseInOutSine" : "Linear",
    };
    const host = integration.mount(slot, configuration, (config, sample) => {
      if (failures.has(slot.id)) throw new Error("Qualification binding fault");
      return evaluate(config, sample);
    });
    hosts.set(slot.id, host);
    requests.set(slot.id, host.show());
  }

  // This object exists only in the local fixture module served by the runner.
  globalThis.qualification = {
    artifact: { bytes, sha256 },
    mountLayout() {
      document.querySelectorAll(".layout-slot").forEach(mount);
    },
    startPeers(count) {
      for (let i = 0; i < count; i++) {
        const slot = document.createElement("div");
        slot.id = `peer-${i}`;
        slot.style.width = `${24 + (i % 4) * 8}px`;
        slot.style.height = `${24 + (i % 3) * 8}px`;
        document.querySelector("#peers").append(slot);
        mount(slot, i);
      }
    },
    pause(id) {
      requests.get(id).pause(true);
    },
    fail(id) {
      failures.add(id);
    },
    diagnostic(id) {
      return requests
        .get(id)
        .diagnostics()
        .map(({ category, stage }) => ({
          category,
          stage,
        }));
    },
    destroy(id) {
      hosts.get(id).destroy();
    },
    destroyAll() {
      for (const host of hosts.values()) host.destroy();
      hosts.clear();
      requests.clear();
      failures.clear();
    },
  };
}
