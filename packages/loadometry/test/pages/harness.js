// Acceptance page harness. Loads one package build chosen by ?pkg= and exposes
// it as window.L. Optional ?mode= instrumentation is installed before import:
//   purity  counts native calls, DOM mutations and resources during import
//   spy     records window and document listener installation and removal
//   inspect records closed shadow roots for effective-style inspection
//   journal records package frame and timer scheduling, cancellation and
//           delivery in one ordered journal
//   fault   lets a test suppress or fail CSSOM declaration writes
// Optional ?remove=Name,... deletes those window globals before the import,
// to model an environment without them.
// Instrumentation other than purity stays installed, so the package captures
// it at enrollment. That is test observation, not a supported configuration.
const params = new URL(import.meta.url).searchParams;
const modes = new Set((params.get("mode") ?? "").split(",").filter(Boolean));
const sources = {
  pkg: "/pkg/dist/index.js",
  test: "/test-build/index.js",
  baseline: "/baseline/index.js",
};
const source = sources[params.get("pkg") ?? "pkg"];
const packageUrl = new URL(source, location.href).href;
const native = {
  setTimeout: window.setTimeout.bind(window),
  raf: window.requestAnimationFrame.bind(window),
  now: performance.now.bind(performance),
  stack: () => new Error().stack ?? "",
  getOwnPropertyDescriptor: Object.getOwnPropertyDescriptor,
  defineProperty: Object.defineProperty,
  ownKeys: Reflect.ownKeys,
  apply: Reflect.apply,
};
const errors = [];
window.addEventListener("error", (event) => errors.push(String(event.message)));
window.addEventListener("unhandledrejection", (event) =>
  errors.push(`unhandled: ${String(event.reason)}`),
);

/** Counts a call only when the package module is on the stack (purity mode). */
let attribute;
function wrapFunction(owner, key, label, counts, restore, onCall) {
  const descriptor = native.getOwnPropertyDescriptor(owner, key);
  if (!descriptor) return;
  const replacement = {};
  if (typeof descriptor.value === "function") {
    const original = descriptor.value;
    replacement.value = new Proxy(original, {
      apply(target, self, args) {
        if (!attribute || attribute()) counts[label] = (counts[label] ?? 0) + 1;
        onCall?.(self, args);
        return native.apply(target, self, args);
      },
      construct(target, args, newTarget) {
        if (!attribute || attribute()) counts[label] = (counts[label] ?? 0) + 1;
        return Reflect.construct(
          target,
          args,
          newTarget === replacement.value ? target : newTarget,
        );
      },
    });
  } else if (typeof descriptor.get === "function") {
    const original = descriptor.get;
    replacement.get = new Proxy(original, {
      apply(target, self, args) {
        if (!attribute || attribute()) counts[label] = (counts[label] ?? 0) + 1;
        return native.apply(target, self, args);
      },
    });
  } else return;
  native.defineProperty(owner, key, { ...descriptor, ...replacement });
  restore.push(() => native.defineProperty(owner, key, descriptor));
}

const purityTargets = () => [
  [
    window,
    [
      "setTimeout",
      "setInterval",
      "requestAnimationFrame",
      "requestIdleCallback",
      "queueMicrotask",
      "fetch",
      "Worker",
      "matchMedia",
      "atob",
      "ResizeObserver",
      "MutationObserver",
      "IntersectionObserver",
      "AbortController",
    ],
  ],
  [
    WebAssembly,
    [
      "compile",
      "compileStreaming",
      "instantiate",
      "instantiateStreaming",
      "Module",
      "Instance",
      "validate",
    ],
  ],
  [
    Document.prototype,
    [
      "createElement",
      "createElementNS",
      "getElementById",
      "querySelector",
      "write",
    ],
  ],
  [
    Node.prototype,
    [
      "appendChild",
      "insertBefore",
      "removeChild",
      "replaceChild",
      "isConnected",
      "parentNode",
    ],
  ],
  [
    Element.prototype,
    [
      "attachShadow",
      "setAttribute",
      "append",
      "remove",
      "getBoundingClientRect",
    ],
  ],
  [
    EventTarget.prototype,
    ["addEventListener", "removeEventListener", "dispatchEvent"],
  ],
  [XMLHttpRequest.prototype, ["open"]],
  [CSSStyleDeclaration.prototype, ["setProperty", "getPropertyValue"]],
  [HTMLElement.prototype, ["style"]],
  [Performance.prototype, ["now"]],
];

/** Own-property snapshot of the globals and prototypes a package could touch. */
const surfaces = () => [
  ["window", window],
  ["Window.prototype", Window.prototype],
  ["Object", Object],
  ["Object.prototype", Object.prototype],
  ["Function.prototype", Function.prototype],
  ["Array.prototype", Array.prototype],
  ["String.prototype", String.prototype],
  ["Promise.prototype", Promise.prototype],
  ["Reflect", Reflect],
  ["WebAssembly", WebAssembly],
  ["EventTarget.prototype", EventTarget.prototype],
  ["Node.prototype", Node.prototype],
  ["Element.prototype", Element.prototype],
  ["HTMLElement.prototype", HTMLElement.prototype],
  ["SVGElement.prototype", SVGElement.prototype],
  ["Document.prototype", Document.prototype],
  ["ShadowRoot.prototype", ShadowRoot.prototype],
  ["CSSStyleDeclaration.prototype", CSSStyleDeclaration.prototype],
  ["Performance.prototype", Performance.prototype],
  ["Uint8Array.prototype", Uint8Array.prototype],
];
function snapshot() {
  const result = new Map();
  for (const [name, owner] of surfaces())
    for (const key of native.ownKeys(owner)) {
      const descriptor = native.getOwnPropertyDescriptor(owner, key);
      result.set(`${name}.${String(key)}`, descriptor);
    }
  return result;
}
function difference(before, after) {
  const changed = [];
  const same = (a, b) =>
    Object.is(a.value, b.value) &&
    a.get === b.get &&
    a.set === b.set &&
    a.writable === b.writable &&
    a.enumerable === b.enumerable &&
    a.configurable === b.configurable;
  for (const [key, descriptor] of after)
    if (!before.has(key)) changed.push(`added ${key}`);
    else if (!same(before.get(key), descriptor)) changed.push(`changed ${key}`);
  for (const key of before.keys())
    if (!after.has(key)) changed.push(`removed ${key}`);
  return changed;
}
const frames = (count) =>
  new Promise((resolve) => {
    const step = (left) =>
      left === 0 ? resolve() : native.raf(() => step(left - 1));
    step(count);
  });
const sleep = (ms) => new Promise((resolve) => native.setTimeout(resolve, ms));

/** A caller-owned container, absolutely placed so screenshots can clip it. */
function slot({
  width = 240,
  height = 160,
  left = 0,
  top = 0,
  parent = document.body,
} = {}) {
  const element = document.createElement("div");
  element.className = "slot";
  element.style.width = `${width}px`;
  element.style.height = `${height}px`;
  element.style.left = `${left}px`;
  element.style.top = `${top}px`;
  parent.append(element);
  return element;
}
async function until(loader, wanted, timeout = 8000) {
  const end = native.now() + timeout;
  for (;;) {
    const state = loader.getState();
    if (wanted.includes(state.status) || native.now() > end) return state;
    await sleep(10);
  }
}
function code(call) {
  try {
    call();
    return "accepted";
  } catch (error) {
    if (error?.name === "LoaderError" && typeof error.code === "string")
      return error.code;
    return `other:${error?.name}:${error?.message}`;
  }
}

const messages = [];
window.addEventListener("message", (event) => messages.push(event.data));
/** Records the loader at pagehide, after the package's own listener ran. */
function watch(loader) {
  window.addEventListener("pagehide", (event) => {
    const record = {
      persisted: event.persisted,
      status: loader.getState().status,
      evaluations: window.__loadometryTest?.state.evaluations ?? null,
    };
    harness.atPagehide = record;
    if (window.parent !== window)
      window.parent.postMessage({ pagehide: record }, "*");
  });
}

const harness = {
  errors,
  messages,
  watch,
  modes: [...modes],
  snapshot,
  difference,
  frames,
  sleep,
  slot,
  until,
  code,
  native,
};
window.__harness = harness;

async function load() {
  const restore = [];
  const removed = (params.get("remove") ?? "").split(",").filter(Boolean);
  const saved = {};
  for (const name of removed) {
    saved[name] = native.getOwnPropertyDescriptor(window, name);
    delete window[name];
  }
  harness.removed = removed.filter((name) => !(name in window));
  // Puts the removed globals back, so a test can show a failure is terminal.
  harness.restoreRemoved = () => {
    for (const name of removed)
      if (saved[name]) native.defineProperty(window, name, saved[name]);
  };
  if (modes.has("purity")) {
    const counts = {};
    // Playwright polls the page while the module loads; only calls made with
    // the package module on the stack are attributed to the import.
    attribute = () => native.stack().includes(packageUrl);
    const resourcesBefore = performance
      .getEntriesByType("resource")
      .map((entry) => entry.name);
    const mutations = [];
    const observer = new MutationObserver((records) =>
      mutations.push(records.length),
    );
    observer.observe(document, {
      subtree: true,
      childList: true,
      attributes: true,
      characterData: true,
    });
    for (const [owner, keys] of purityTargets())
      for (const key of keys)
        wrapFunction(owner, key, `${key}`, counts, restore);
    const before = snapshot();
    const module = await import(source);
    await sleep(50);
    await frames(2);
    const after = snapshot();
    if (params.get("control") === "1") {
      // Positive control: attributed calls are seen once the package works.
      const loader = module.createLoader({
        container: slot(),
        config: { preset: "orbit" },
      });
      loader.show();
      await sleep(200);
      loader.destroy();
    }
    observer.takeRecords();
    observer.disconnect();
    for (const undo of restore.reverse()) undo();
    attribute = undefined;
    harness.purity = {
      calls: { ...counts },
      mutations: mutations.length,
      globalChanges: difference(before, after),
      resources: performance
        .getEntriesByType("resource")
        .map((entry) => entry.name)
        .filter((name) => !resourcesBefore.includes(name))
        .map((name) => new URL(name).pathname)
        // Firefox requests the page icon on its own schedule.
        .filter((path) => path !== "/favicon.ico"),
    };
    return module;
  }
  if (modes.has("spy")) {
    const log = [];
    const label = (target) =>
      target === window ? "window" : target === document ? "document" : "other";
    const counts = {};
    // Only installations made with the package module on the stack are
    // recorded; Playwright installs its own window listeners.
    const record = (kind) => (self, args) => {
      if (native.stack().includes(packageUrl))
        log.push([kind, label(self), String(args[0])]);
    };
    wrapFunction(
      EventTarget.prototype,
      "addEventListener",
      "add",
      counts,
      restore,
      record("add"),
    );
    wrapFunction(
      EventTarget.prototype,
      "removeEventListener",
      "remove",
      counts,
      restore,
      record("remove"),
    );
    harness.listeners = log;
  }
  if (modes.has("journal")) {
    // Only callbacks scheduled with the package module on the stack are
    // journaled; their handles are tracked until delivery or cancellation.
    const journal = [];
    const live = new Map();
    let sequence = 0;
    const replace = (key, wrap) => {
      const descriptor = native.getOwnPropertyDescriptor(window, key);
      const value = new Proxy(descriptor.value, { apply: wrap });
      native.defineProperty(window, key, { ...descriptor, value });
      restore.push(() => native.defineProperty(window, key, descriptor));
    };
    for (const [schedule, cancel, kind] of [
      ["requestAnimationFrame", "cancelAnimationFrame", "frame"],
      ["setTimeout", "clearTimeout", "timer"],
    ]) {
      replace(schedule, (target, self, [callback, ...rest]) => {
        if (
          typeof callback !== "function" ||
          !native.stack().includes(packageUrl)
        )
          return native.apply(target, self, [callback, ...rest]);
        const id = ++sequence;
        let handle;
        journal.push({ op: "schedule", kind, id, at: native.now() });
        handle = native.apply(target, self, [
          (...args) => {
            live.delete(`${kind}:${handle}`);
            journal.push({ op: "fire", kind, id, at: native.now() });
            return native.apply(callback, undefined, args);
          },
          ...rest,
        ]);
        live.set(`${kind}:${handle}`, id);
        return handle;
      });
      replace(cancel, (target, self, [handle]) => {
        const id = live.get(`${kind}:${handle}`);
        if (id !== undefined) {
          live.delete(`${kind}:${handle}`);
          journal.push({ op: "cancel", kind, id, at: native.now() });
        }
        return native.apply(target, self, [handle]);
      });
    }
    harness.journal = journal;
    harness.outstanding = () => [...live.values()];
  }
  if (modes.has("inspect")) {
    const shadows = [];
    const wrapped = Element.prototype.attachShadow;
    native.defineProperty(Element.prototype, "attachShadow", {
      ...native.getOwnPropertyDescriptor(Element.prototype, "attachShadow"),
      value: function attachShadow(init) {
        const root = native.apply(wrapped, this, [init]);
        shadows.push([this, root]);
        return root;
      },
    });
    harness.shadows = shadows;
  }
  if (modes.has("fault")) {
    // Fails `remaining` writes of `property` after letting `after` through;
    // an optional `match(value, element)` restricts the writes that count.
    // The style getters are wrapped to attribute each declaration to its
    // element; the package captures the wrappers at enrollment.
    const fault = {
      property: "",
      mode: "skip",
      after: 0,
      remaining: 0,
      hits: 0,
    };
    const owners = new WeakMap();
    for (const prototype of [HTMLElement.prototype, SVGElement.prototype]) {
      const style = native.getOwnPropertyDescriptor(prototype, "style");
      if (!style?.get) continue;
      native.defineProperty(prototype, "style", {
        ...style,
        get: function style_() {
          const declaration = native.apply(style.get, this, []);
          owners.set(declaration, this);
          return declaration;
        },
      });
    }
    const original = CSSStyleDeclaration.prototype.setProperty;
    native.defineProperty(CSSStyleDeclaration.prototype, "setProperty", {
      ...native.getOwnPropertyDescriptor(
        CSSStyleDeclaration.prototype,
        "setProperty",
      ),
      value: function setProperty(name, value, priority) {
        if (
          fault.remaining > 0 &&
          name === fault.property &&
          (fault.match === undefined || fault.match(value, owners.get(this))) &&
          fault.after-- <= 0
        ) {
          fault.remaining--;
          fault.hits++;
          if (fault.mode === "throw") throw new Error("Injected CSSOM failure");
          return undefined;
        }
        return native.apply(original, this, [name, value, priority]);
      },
    });
    harness.fault = fault;
  }
  return import(source);
}

load().then(
  (module) => {
    window.L = module;
    window.__ready = true;
  },
  (error) => {
    errors.push(`load: ${String(error)}`);
    window.__ready = true;
  },
);
