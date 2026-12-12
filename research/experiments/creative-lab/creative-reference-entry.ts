import { bootstrap, enrolled } from "./fixed4c/packages/web/src/browser-native.js";
import { svgPrototype } from "./fixed4c/packages/web/src/svg-prototype.js";
import { bind } from "./fixed4c/packages/web/experiments/wasm.js";
import type { Motion } from "./fixed4c/packages/web/src/evaluator.js";
import { freeze } from "./fixed4c/packages/web/src/intrinsics.js";

const start = (reference: unknown) => {
  const app = "/app.mjs";
  void import(app).then(({ run }) => run(reference)).catch(error => {
    const status = document.getElementById("startup-error");
    if (status) {
      status.hidden = false;
      status.textContent = "Motion lab could not start. " + String(error);
    }
  });
};

try {
  const identity = bootstrap(window);
  const realm = enrolled(identity);
  let backend: Promise<ReturnType<typeof bind>["evaluate"]> | undefined;
  const evaluate = () => backend ??= (async () => {
    const response = await fetch("/wasm/ordinary.wasm");
    if (!response.ok || new URL(response.url).origin !== location.origin ||
        (response.headers.get("content-type") || "").split(";")[0].trim() !== "application/wasm")
      throw new Error("The reference evaluator could not be served as same-origin WebAssembly.");
    const bytes = await response.arrayBuffer();
    const sha256 = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
      byte => byte.toString(16).padStart(2, "0")).join("");
    if (bytes.byteLength !== 11803 || sha256 !== "867f4ada6d0375e39273066a11ab5595401684fd61043ecda621fdc8bf535683")
      throw new Error("The reference evaluator does not match the pinned Wasm bytes.");
    const module = await WebAssembly.compile(bytes);
    if (WebAssembly.Module.imports(module).length)
      throw new Error("The reference Wasm has unexpected imports.");
    return bind(await WebAssembly.instantiate(module)).evaluate;
  })();
  const reference = freeze({
    evaluate,
    mount: (slot: HTMLElement, motion: Motion, evaluator: Awaited<ReturnType<typeof evaluate>>) =>
      svgPrototype(identity, slot, motion, evaluator),
  });
  realm.whenParsed(() => {
    if (realm.current()) start(reference);
  });
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  document.addEventListener("DOMContentLoaded", () => start(Object.freeze({ error: message })), { once: true });
}
