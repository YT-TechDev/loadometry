// React consumer without JSX or plugins. In development, StrictMode runs
// each effect setup, cleanup and setup again on the same container.
import { createLoader } from "loadometry";
import { StrictMode, createElement as h, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";

const log = [];
const errors = [];

function Spinner({ preset, busy }) {
  const container = useRef(null);
  const handle = useRef(null);
  useEffect(() => {
    const loader = createLoader({ container: container.current, config: { preset } });
    handle.current = loader;
    log.push(`create ${preset}`);
    return () => {
      loader.destroy();
      handle.current = null;
      log.push(`destroy ${preset}`);
    };
  }, [preset]);
  useEffect(() => {
    const loader = handle.current;
    if (!loader) return;
    if (busy) loader.show();
    else loader.hide();
  }, [busy]);
  return h("div", { ref: container, id: "spinner", style: { width: 64, height: 64 } });
}

function App() {
  const [state, setState] = useState({ busy: true, mounted: true, preset: "orbit" });
  window.setFixture = (patch) => setState((previous) => ({ ...previous, ...patch }));
  return h(
    "div",
    null,
    // The application owns the accessible status.
    h("p", { role: "status" }, state.busy ? "Loading…" : "Ready"),
    state.mounted ? h(Spinner, { preset: state.preset, busy: state.busy }) : null,
  );
}

window.addEventListener("error", (event) => errors.push(String(event.message)));
createRoot(document.getElementById("root"), {
  onUncaughtError: (error) => errors.push(String(error)),
}).render(h(StrictMode, null, h(App)));

window.fixtureLog = () => ({ log: [...log], errors: [...errors] });
