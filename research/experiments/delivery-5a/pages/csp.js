// CSP probe page. The policy comes from the response header of /csp.
// Slots are styled by the external stylesheet, so the page itself needs no
// inline style. Each loader is paused before its first commit.
const presets = ["block", "orbit", "helix", "crystal", "wave", "particle"];
const variant = new URLSearchParams(location.search).get("variant");
const violations = [];
document.addEventListener("securitypolicyviolation", (event) => {
  violations.push(`${event.violatedDirective} ${event.blockedURI}`);
});
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function main() {
  const report = { variant, violations, presets: {} };
  let api;
  try {
    api = await import(`/pkg/${variant}/dist/index.js`);
  } catch (error) {
    report.importError = String(error);
    return report;
  }
  const loaders = presets.map((preset, index) => {
    const container = document.createElement("div");
    container.className = "slot";
    container.dataset.slot = String(index);
    document.getElementById("stage").append(container);
    const loader = api.createLoader({ container, config: { preset, object: { phase: 0.3 } } });
    loader.show();
    loader.pause();
    return { preset, container, loader };
  });
  const settled = () =>
    loaders.every(({ loader }) =>
      ["submitted", "failed"].includes(loader.getState().status),
    );
  for (let i = 0; i < 300 && !settled(); i++) await sleep(10);
  await sleep(100);
  for (const { preset, container, loader } of loaders) {
    const mount = container.firstElementChild;
    const style = mount && getComputedStyle(mount);
    const rect = mount?.getBoundingClientRect();
    report.presets[preset] = {
      status: loader.getState().status,
      error: loader.getState().error?.code ?? null,
      mounted: Boolean(mount),
      display: style?.display ?? null,
      pointerEvents: style?.pointerEvents ?? null,
      width: rect ? Math.round(rect.width) : null,
      height: rect ? Math.round(rect.height) : null,
    };
  }
  return report;
}

// Which styling mechanisms survive the policy? Each writes the same
// declarations to a detached-then-attached probe element and reads back the
// computed values. This is evidence for a possible Phase 5B presentation
// amendment, not part of the prototype runtime.
function styleMechanisms() {
  const declarations = { display: "block", "pointer-events": "none", width: "37px" };
  const text = "display:block;pointer-events:none;width:37px";
  const host = document.getElementById("stage");
  const read = (element) => {
    const style = getComputedStyle(element);
    return style.display === "block" && style.pointerEvents === "none" && style.width === "37px";
  };
  const plain = (apply) => {
    const element = document.createElement("span");
    host.append(element);
    let applied;
    try {
      apply(element);
      applied = read(element);
    } catch (error) {
      applied = `threw ${error?.name}`;
    }
    element.remove();
    return applied;
  };
  const shadowed = (apply) => {
    const mount = document.createElement("span");
    const shadow = mount.attachShadow({ mode: "closed" });
    const inner = document.createElement("span");
    inner.className = "probe";
    shadow.append(inner);
    host.append(mount);
    let applied;
    try {
      apply(shadow);
      applied = read(inner);
    } catch (error) {
      applied = `threw ${error?.name}`;
    }
    mount.remove();
    return applied;
  };
  return {
    "setAttribute(style)": plain((element) => element.setAttribute("style", text)),
    "style.cssText": plain((element) => {
      element.style.cssText = text;
    }),
    "style.setProperty": plain((element) => {
      for (const [name, value] of Object.entries(declarations)) element.style.setProperty(name, value);
    }),
    "adoptedStyleSheets (constructed)": shadowed((shadow) => {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(`.probe{${text}}`);
      shadow.adoptedStyleSheets = [sheet];
    }),
    "shadow <style> element": shadowed((shadow) => {
      const style = document.createElement("style");
      style.textContent = `.probe{${text}}`;
      shadow.append(style);
    }),
  };
}

main().then(async (report) => {
  // Runtime violations were dispatched during the settle wait above; the
  // style probe below adds its own, reported separately.
  report.runtimeViolations = violations.slice();
  report.styleMechanisms = styleMechanisms();
  await sleep(50);
  window.cspReport = report;
  document.documentElement.dataset.done = "true";
});
