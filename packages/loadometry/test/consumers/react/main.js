// Phase 5B React regression fixture (no JSX, no plugins), carried over from
// research/experiments/delivery-5a/consumers/react-r2/main.js, importing the
// installed packed package.
// ?pattern=corrected (default): one handle per mounted container; the
//   configuration prop is an immutable snapshot compared by reference and
//   passed unchanged to configure(), which validates it.
// ?pattern=camera: the corrected client effect with the opt-in camera factory.
// ?pattern=r1: the Phase 5A-R1 example, kept as a negative control. It used
//   JSON.stringify(config) during rendering as the change key.
import { createCameraLoader, createLoader } from "loadometry";
import { StrictMode, createElement as h, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";

const pattern = new URLSearchParams(location.search).get("pattern") ?? "corrected";
const handles = []; // { id, loader, container }
const log = [];
const errors = [];
const reported = [];

function register(loader, container) {
  const id = handles.length + 1;
  handles.push({ id, loader, container });
  log.push(`create #${id} ${loader.getConfig().preset}`);
  return id;
}

// Corrected public integration pattern (docs/specifications/public-api-5a.md).
function Spinner({ config, busy, onError }) {
  const container = useRef(null);
  const loader = useRef(null);
  const applied = useRef(null); // last configuration reference handed to the loader
  const latest = useRef({ config, busy, onError });

  // Declared first, so the effects below read the committed props.
  useEffect(() => {
    latest.current = { config, busy, onError };
  });

  // One handle per mounted container. StrictMode runs setup, cleanup, setup.
  // If creation throws, there is no handle until the component remounts.
  useEffect(() => {
    const current = latest.current;
    applied.current = current.config;
    let handle;
    try {
      const create = pattern === "camera" ? createCameraLoader : createLoader;
      handle = create({ container: container.current, config: current.config });
    } catch (error) {
      current.onError?.(error);
      return undefined;
    }
    const id = register(handle, container.current);
    loader.current = handle;
    if (current.busy) handle.show();
    return () => {
      loader.current = null;
      log.push(`destroy #${id} ${handle.getState().status}`);
      handle.destroy();
    };
  }, []);

  // A new configuration reference goes to configure() unchanged; nothing is
  // serialized or inspected before validation. A rejection keeps the previous
  // configuration.
  useEffect(() => {
    const handle = loader.current;
    if (!handle || applied.current === config) return;
    applied.current = config;
    try {
      handle.configure(config);
    } catch (error) {
      onError?.(error);
    }
  }, [config]);

  // The caller owns visibility.
  useEffect(() => {
    const handle = loader.current;
    if (!handle) return;
    if (busy) handle.show();
    else handle.hide();
  }, [busy]);

  return h("div", { ref: container, id: "spinner", style: { width: 64, height: 64 } });
}

// Phase 5A-R1 example (negative control): JSON.stringify(config) as the key.
function R1Spinner({ config, busy, onError }) {
  const container = useRef(null);
  const loader = useRef(null);
  const applied = useRef("");
  const latest = useRef({ config, busy, onError });
  const key = JSON.stringify(config);

  // Declared first, so the effects below read the committed props.
  useEffect(() => {
    latest.current = { config, busy, onError };
  });

  // One handle per mounted container. StrictMode runs setup, cleanup, setup.
  useEffect(() => {
    const current = latest.current;
    let handle;
    try {
      handle = createLoader({ container: container.current, config: current.config });
    } catch (error) {
      current.onError?.(error);
      return undefined;
    }
    const id = register(handle, container.current);
    loader.current = handle;
    applied.current = JSON.stringify(current.config);
    if (current.busy) handle.show();
    return () => {
      loader.current = null;
      log.push(`destroy #${id} ${handle.getState().status}`);
      handle.destroy();
    };
  }, []);

  // Every configuration change, structural or not, goes through configure().
  // An invalid configuration throws and leaves the previous one in place.
  useEffect(() => {
    const handle = loader.current;
    if (!handle || applied.current === key) return;
    try {
      handle.configure(config);
      applied.current = key;
    } catch (error) {
      onError?.(error);
    }
  }, [key]);

  // The caller owns visibility.
  useEffect(() => {
    const handle = loader.current;
    if (!handle) return;
    if (busy) handle.show();
    else handle.hide();
  }, [busy]);

  return h("div", { ref: container, id: "spinner", style: { width: 64, height: 64 } });
}

let update;
function App() {
  const [state, setState] = useState({ busy: true, mounted: true, config: { preset: "orbit" } });
  update = setState;
  const Component = pattern === "r1" ? R1Spinner : Spinner;
  return h(
    "div",
    null,
    h("p", { role: "status" }, state.busy ? "Loading…" : "Ready"),
    state.mounted
      ? h(Component, {
          config: state.config,
          busy: state.busy,
          onError: (error) => reported.push(`${error.name}:${error.code}`),
        })
      : null,
  );
}

window.addEventListener("error", (event) => errors.push(String(event.message)));
createRoot(document.getElementById("root"), {
  onUncaughtError: (error) => errors.push(String(error)),
  onCaughtError: (error) => errors.push(String(error)),
}).render(h(StrictMode, null, h(App)));

const mountKind = (container) => {
  const mount = container?.firstElementChild;
  if (!mount) return null;
  if (mount.hasAttribute("data-loadometry-svg")) return "block";
  if (mount.hasAttribute("data-loadometry-orbit")) return "orbit";
  return mount.getAttribute("data-loadometry-catalog");
};

window.fixture = {
  get loader() { return handles.at(-1)?.loader; },
  pattern,
  // flushSync commits the update and runs its passive effects before returning.
  set: (patch) => flushSync(() => update((previous) => ({ ...previous, ...patch }))),
  snapshot: () => {
    const last = handles[handles.length - 1];
    const state = last?.loader.getState();
    return {
      handles: handles.length,
      handleId: last?.id ?? null,
      status: state?.status ?? null,
      error: state?.error?.code ?? null,
      config: last ? last.loader.getConfig() : null,
      children: last ? last.container.childElementCount : null,
      mountKind: last ? mountKind(last.container) : null,
      cleanup: last ? last.loader.getDiagnostics().cleanup.length : null,
      sameContainerAsPrevious:
        handles.length > 1 ? last.container === handles[handles.length - 2].container : null,
      reported: [...reported],
      log: [...log],
      errors: [...errors],
    };
  },
};
