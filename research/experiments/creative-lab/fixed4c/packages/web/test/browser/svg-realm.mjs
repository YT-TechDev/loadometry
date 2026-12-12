import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium, firefox, webkit } from "playwright";
import { startServer } from "./server.mjs";
import {
  exerciseSvg,
  loadControl,
  openControl,
  waitForMounts,
} from "./svg.mjs";

const marker = "[data-loadometry-svg]";
const motion = { h: 0.5, g: 0.75, duration: 1_500_000, curve: "Linear" };
const wasmHash =
  "867f4ada6d0375e39273066a11ab5595401684fd61043ecda621fdc8bf535683";
const captureDir = process.env.LOADOMETRY_REALM_CAPTURE;

function editOnce(text, find, replacement) {
  assert.equal(text.split(find).length, 2, find);
  return text.replace(find, replacement);
}

async function instrument(page, routes, modify) {
  await page.route(routes, async (route) => {
    const response = await route.fetch();
    const html = await response.text();
    await route.fulfill({ response, body: modify(html) });
  });
}

function inspectable(html) {
  return editOnce(
    html,
    'const svg = dom.svg("svg");',
    'const svg = dom.svg("svg"); (globalThis.svgTestRoots ??= new WeakMap()).set(mount, svg);',
  );
}

// The transform records the detached SVG at allocation. It leaves the shadow
// closed and the native write path unchanged. The demo has no such transform.
async function inspect(page, slot, name = "svgUnderTest") {
  await page.evaluate(
    ({ slot, name, marker }) => {
      const mount = document.querySelector(slot).querySelector(marker);
      const root = globalThis.svgTestRoots.get(mount);
      if (!root?.isConnected || mount.shadowRoot !== null)
        throw new Error("Expected an attached, privately owned SVG");
      globalThis[name] = root;
    },
    { slot, name, marker },
  );
}

async function reportCapture(page, engine, name, selector) {
  if (!captureDir) return;
  const file = resolve(captureDir, `${engine}-${name}.png`);
  if (selector) await page.locator(selector).screenshot({ path: file });
  else await page.screenshot({ path: file });
}

async function orderingAndLive(page, origin, engine) {
  await page.goto(`${origin}/svg`);
  const html = await (await page.request.get(`${origin}/svg`)).text();
  assert.equal(html.match(/<script\b/gi).length, 1);
  assert.ok(html.indexOf("<script>") < html.indexOf("<body>"));
  assert.ok(html.indexOf("bootstrap(window)") < html.indexOf("import(demo)"));
  for (const path of [
    "/dist/private/demo.js",
    "/dist/src/browser-native.js",
    "/dist/src/svg-prototype.js",
    "/dist/test/browser/svg-bootstrap.js",
  ]) {
    assert.equal((await page.request.get(origin + path)).status(), 404);
  }
  await waitForMounts(page, 6);
  const first = await page.locator("#wide").screenshot();
  await page.waitForTimeout(110);
  const second = await page.locator("#wide").screenshot();
  assert.notDeepEqual(first, second, "real Wasm-driven pixels change");
  await reportCapture(page, engine, "motion");
  const state = await page.evaluate(async () => {
    const { bind, compile } = await import("/dist/experiments/wasm.js");
    const artifact = await compile("/wasm/ordinary.wasm");
    const { evaluate } = bind(await WebAssembly.instantiate(artifact.module));
    const result = evaluate(
      { h: 0.5, g: 0.75, curve: "Linear", duration: 1500000 },
      { kind: "direct", phase: 0.5 },
    );
    return {
      bytes: artifact.bytes,
      sha256: artifact.sha256,
      cubes: result.pose?.length,
      globalFixture: typeof globalThis.loadometryFixture,
      slots: [...document.querySelectorAll(".slot")].map(
        ({ clientWidth, clientHeight }) => [clientWidth, clientHeight],
      ),
    };
  });
  assert.equal(state.bytes, 11803);
  assert.equal(state.sha256, wasmHash);
  assert.equal(state.cubes, 8);
  assert.equal(state.globalFixture, "undefined");
  assert.deepEqual(state.slots.slice(0, 5), [
    [320, 180],
    [160, 160],
    [24, 24],
    [48, 48],
    [45, 130],
  ]);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.waitForTimeout(100);
  await reportCapture(page, engine, "reduced");
  await page.emulateMedia({ reducedMotion: "no-preference" });

  // Execute a substitution at the start of the actual application module.
  await instrument(
    page,
    "**/dist/test/browser/svg-demo.js",
    (script) =>
      "globalThis.substituted = 0; Element.prototype.setAttribute = function setAttribute(){ globalThis.substituted++; };\n" +
      script,
  );
  await page.reload();
  await waitForMounts(page, 6);
  // The demo itself can call the overridden method on user controls. The six
  // marked, inert mounts require the captured method to have run.
  assert.equal(await page.evaluate(() => substituted), 0);
  assert.ok(await page.locator("#wide > [data-loadometry-svg]").count());
  await page.unroute("**/dist/test/browser/svg-demo.js");
  console.log(
    JSON.stringify({
      label:
        "early inline ordering, direct ordinary Wasm and visible animation",
      ...state,
    }),
  );
}

async function unsupportedBootstrap(browser, origin) {
  const page = await browser.newPage();
  try {
    // Simulate a missing browser operation, not a provenance test for
    // pre-bootstrap substitutions.
    await page.addInitScript(() => {
      delete Element.prototype.setAttribute;
      window.addEventListener("error", ({ error }) => {
        globalThis.failure = [error.category, error.stage, error.message];
      });
    });
    let applicationRequests = 0;
    page.on("request", (request) => {
      if (request.url().endsWith("/svg-demo.js")) applicationRequests++;
    });
    await page.goto(`${origin}/svg`);
    await page.waitForFunction(() => globalThis.failure);
    assert.deepEqual(await page.evaluate(() => failure), [
      "initialization",
      "capability",
      "Missing browser method: Element.setAttribute",
    ]);
    assert.equal(applicationRequests, 0);
    assert.equal(await page.locator(marker).count(), 0);
  } finally {
    await page.close();
  }
}

async function trustControls(page, origin) {
  await page.goto(`${origin}/host`);
  await loadControl(page);
  const result = await page.evaluate(
    async ({ motion, marker }) => {
      const fixture = loadometryFixture;
      const create = document.createElement.bind(document);
      const append = document.body.appendChild.bind(document.body);
      const remove = document.body.removeChild.bind(document.body);
      const nativeAttr = Element.prototype.setAttribute;
      const beforeDescriptors = Object.getOwnPropertyDescriptors(nativeAttr);
      const nativeDelay = window.setTimeout.bind(window);
      let calls = 0;
      function ordinary() {
        calls++;
      }
      function setAttribute(name, value) {
        calls++;
        return Reflect.apply(nativeAttr, this, [name, value]);
      }
      const foreign = create("div");
      append(foreign);
      const renamed = Object.defineProperties(
        setAttribute.bind(foreign),
        beforeDescriptors,
      );
      const wrappers = [
        ordinary,
        setAttribute,
        renamed,
        nativeAttr.bind(foreign),
        new Proxy(nativeAttr, {
          apply() {
            calls++;
          },
        }),
      ];
      const cases = [];
      for (const replacement of wrappers) {
        const slot = append(create("div"));
        Element.prototype.setAttribute = replacement;
        try {
          const control = svgControl.create(slot, motion, 160, 160);
          const request = control.host.show();
          await Promise.resolve();
          control.fire(10);
          const committed = control.commits.length;
          const mounts = slot.querySelectorAll(marker).length;
          request.withdraw();
          cases.push({
            committed,
            mounts,
            remaining: slot.childElementCount,
            diagnostics: request.diagnostics(),
          });
          control.destroy();
        } finally {
          Element.prototype.setAttribute = nativeAttr;
          remove(slot);
        }
      }
      const wrapperCalls = calls;
      Element.prototype.setAttribute = setAttribute;
      // Positive control for an explicitly late operation lookup.
      const lateCapture = Element.prototype.setAttribute;
      Reflect.apply(lateCapture, foreign, ["data-late", "true"]);
      Element.prototype.setAttribute = nativeAttr;
      const late = foreign.getAttribute("data-late");
      remove(foreign);

      const slot = append(create("div"));
      slot.style.cssText = "width:160px;height:160px";
      const iframe = create("iframe");
      iframe.srcdoc = "<div></div>";
      const loaded = new Promise((done) =>
        iframe.addEventListener("load", done, { once: true }),
      );
      append(iframe);
      await loaded;
      let evals = 0;
      const evaluate = () => {
        evals++;
        throw new Error("Unexpected evaluation");
      };
      const rejected = [];
      let proxyGets = 0;
      const proxy = new Proxy(slot, {
        get() {
          proxyGets++;
        },
      });
      for (const [label, attempt] of [
        ["missing", () => fixture.probe(undefined, slot)],
        ["forged", () => fixture.probe({ current: true }, slot)],
        ["proxy slot", () => fixture.mount(proxy, motion, evaluate)],
        [
          "iframe",
          () =>
            fixture.mount(
              iframe.contentDocument.querySelector("div"),
              motion,
              evaluate,
            ),
        ],
        [
          "detached document",
          () =>
            fixture.mount(
              document.implementation.createHTMLDocument().body,
              motion,
              evaluate,
            ),
        ],
      ]) {
        try {
          attempt();
        } catch (error) {
          rejected.push([label, error.category, error.stage]);
        }
      }
      remove(iframe);

      const { bind, compile } = await import("/dist/experiments/wasm.js");
      const { module } = await compile("/wasm/ordinary.wasm");
      const actual = bind(await WebAssembly.instantiate(module));
      const trap = () => {
        calls++;
        throw new Error("Ambient operation used");
      };
      const getters = [
        [window, "requestAnimationFrame"],
        [window, "cancelAnimationFrame"],
        [window, "setTimeout"],
        [window, "clearTimeout"],
        [Node.prototype, "ownerDocument"],
        [Node.prototype, "isConnected"],
        [Document.prototype, "defaultView"],
        [Document.prototype, "activeElement"],
      ];
      const descriptors = getters.map(([object, key]) =>
        Object.getOwnPropertyDescriptor(object, key),
      );
      const operations = [
        [Performance.prototype, "now"],
        [ResizeObserver.prototype, "observe"],
        [ResizeObserver.prototype, "disconnect"],
        [EventTarget.prototype, "addEventListener"],
        [EventTarget.prototype, "removeEventListener"],
        [Node.prototype, "appendChild"],
        [Node.prototype, "removeChild"],
        [Element.prototype, "attachShadow"],
        [Document.prototype, "createElement"],
        [Document.prototype, "createElementNS"],
        [WeakMap.prototype, "get"],
        [Set.prototype, "delete"],
        [Set.prototype, "forEach"],
        [JSON, "parse"],
        [Object, "getOwnPropertyDescriptor"],
      ];
      const originals = operations.map(([object, key]) => object[key]);
      const replace = (value, index) => {
        const [object, key] = operations[index];
        object[key] = value;
      };
      const startCalls = calls;
      let live;
      try {
        for (const [object, key] of getters)
          Object.defineProperty(object, key, { configurable: true, get: trap });
        for (let i = 0; i < operations.length; i++) replace(trap, i);
        slot.appendChild = trap;
        slot.removeChild = trap;
        const host = fixture.mount(slot, motion, actual.evaluate, 80);
        const request = host.show();
        for (
          let i = 0;
          i < 30 &&
          !slot.querySelector(marker) &&
          !request.diagnostics().length;
          i++
        )
          await new Promise((done) => nativeDelay(done, 20));
        const rendered = !!slot.querySelector(marker);
        request.withdraw();
        live = {
          rendered,
          withdrawn: !slot.querySelector(marker),
          diagnostic: request.diagnostics(),
        };
        host.destroy();
      } finally {
        originals.forEach(replace);
        for (const [index, [object, key]] of getters.entries()) {
          if (descriptors[index])
            Object.defineProperty(object, key, descriptors[index]);
          else Reflect.deleteProperty(object, key);
        }
        remove(slot);
      }
      let delayCoercions = 0;
      let invalidDelay;
      try {
        fixture.wake("timer", trap, {
          [Symbol.toPrimitive]() {
            delayCoercions++;
            return 0;
          },
        });
      } catch (error) {
        invalidDelay = [error.category, error.stage];
      }
      return {
        cases,
        wrapperCalls,
        late,
        rejected,
        evals,
        proxyGets,
        live,
        ambientCalls: calls - startCalls,
        invalidDelay,
        delayCoercions,
      };
    },
    { motion, marker },
  );
  assert.deepEqual(
    result.cases,
    Array(5).fill({ committed: 1, mounts: 1, remaining: 0, diagnostics: [] }),
  );
  assert.equal(result.wrapperCalls, 0);
  assert.equal(result.late, "true");
  assert.deepEqual(
    result.rejected,
    ["missing", "forged", "proxy slot", "iframe", "detached document"].map(
      (label) => [label, "initialization", "capability"],
    ),
  );
  assert.equal(result.evals, 0);
  assert.equal(result.proxyGets, 0);
  assert.deepEqual(result.live, {
    rendered: true,
    withdrawn: true,
    diagnostic: [],
  });
  assert.equal(result.ambientCalls, 0);
  assert.equal(result.delayCoercions, 0);
  assert.deepEqual(result.invalidDelay, ["initialization", "capability"]);
  console.log(
    "PASS post-capture wrappers, replaced globals, capabilities, HTML brands and deliberately late lookup control",
  );
}

async function reentry(page, origin, engine) {
  await page.goto(`${origin}/host`);
  await loadControl(page);
  await openControl(page);
  await inspect(page, "#controlled");
  await reportCapture(page, engine, "assembled", "#controlled");
  await page.evaluate(() => caseSvg.fire(385));
  await reportCapture(page, engine, "separated", "#controlled");
  const result = await page.evaluate(async () => {
    const root = svgUnderTest;
    const slot = document.querySelector("#controlled");
    const shell = caseSvg.element();
    const types = [
      "DOMNodeInserted",
      "DOMNodeRemoved",
      "DOMNodeInsertedIntoDocument",
      "DOMNodeRemovedFromDocument",
      "DOMAttrModified",
      "DOMSubtreeModified",
    ];
    let synchronous = 0;
    const listen = (target) => {
      for (const type of types)
        target.addEventListener(
          type,
          () => {
            synchronous++;
          },
          true,
        );
    };
    for (const node of [
      document,
      slot,
      shell,
      root.getRootNode(),
      root,
      ...root.children,
    ])
      listen(node);
    let observed = 0;
    const observer = new MutationObserver((records) => {
      observed += records.length;
    });
    observer.observe(root, { attributes: true, subtree: true });
    observer.observe(slot, { childList: true });

    const control = [];
    customElements.define(
      "r3-reentry-probe",
      class extends HTMLElement {
        static observedAttributes = ["d"];
        attributeChangedCallback() {
          control.push("custom-attribute");
        }
        disconnectedCallback() {
          control.push(
            root.isConnected ? "early-disconnect" : "late-disconnect",
          );
        }
      },
    );
    const foreign = document.createElement("r3-reentry-probe");
    foreign.setAttribute("d", {
      toString() {
        control.push("coercion");
        return "x";
      },
    });
    const positiveBeforeReturn = control.join(",");
    const legacyBaseline = synchronous;
    caseSvg.fire(420);
    caseSvg.notify({ width: 0 });
    caseSvg.notify({ width: 160 });
    caseSvg.fire(430);
    const present = root.isConnected;
    const syncWrites = synchronous - legacyBaseline;
    const beforeObserver = observed;
    await Promise.resolve();
    observer.disconnect();

    const container = document.createElement("section");
    document.body.appendChild(container);
    container.attachShadow({ mode: "open" }).appendChild(slot);
    caseSvg.fire(440);
    const sameDocument = root.isConnected && caseSvg.element() === shell;
    shell.appendChild(foreign);
    requestSvg.withdraw();
    const retained = requestSvg
      .diagnostics()
      .find(({ category }) => category === "cleanup");
    const afterForeign = {
      privateGone: !root.isConnected,
      foreignAlive: foreign.isConnected,
      outstanding: retained?.cause.outstandingMount === shell,
      callbacks: control.join(","),
    };
    shell.remove();
    const foreignAfterAppRemoval = control.at(-1);
    container.remove();
    return {
      present,
      sameDocument,
      syncWrites,
      beforeObserver,
      observed,
      positiveBeforeReturn,
      afterForeign,
      foreignAfterAppRemoval,
      settled: caseSvg.outstanding(),
    };
  });
  assert.equal(result.present, true);
  assert.equal(result.sameDocument, true);
  if (process.env.LOADOMETRY_4CA_TRACE)
    console.log(JSON.stringify({ case: "H-13/native-reentry", result }));
  assert.equal(result.syncWrites, 0);
  assert.equal(result.beforeObserver, 0);
  assert.ok(result.observed > 24);
  assert.equal(result.positiveBeforeReturn, "coercion,custom-attribute");
  assert.deepEqual(result.afterForeign, {
    privateGone: true,
    foreignAlive: true,
    outstanding: true,
    callbacks: "coercion,custom-attribute",
  });
  assert.equal(result.foreignAfterAppRemoval, "late-disconnect");
  assert.deepEqual(result.settled, { frames: 0, listeners: 0, live: [] });

  for (const action of ["withdraw", "publish"]) {
    await openControl(page);
    await inspect(page, "#controlled");
    const focused = await page.evaluate((action) => {
      const shell = caseSvg.element();
      const root = svgUnderTest;
      let before;
      let blurs = 0;
      let diagnosticsAtDetach;
      let focusWasSet = false;
      const mutations = new MutationObserver(() => {});
      mutations.observe(root, { attributes: true, subtree: true });
      shell.addEventListener("blur", () => {
        blurs++;
        before = root.isConnected;
      });
      const focusShell = () => {
        shell.removeAttribute("inert");
        shell.tabIndex = 0;
        shell.focus();
        focusWasSet = document.activeElement === shell;
      };
      caseSvg.hooks.beforeDetach = () => {
        diagnosticsAtDetach ??= requestSvg
          .diagnostics()
          .map(({ stage }) => stage);
      };
      if (action === "publish") {
        caseSvg.hooks.beforeGuard = focusShell;
        const originalError = window.Error;
        let ambientConstruction = 0;
        window.Error = function AmbientError(...args) {
          ambientConstruction++;
          return new originalError(...args);
        };
        try {
          caseSvg.fire(385);
        } finally {
          window.Error = originalError;
        }
        if (ambientConstruction)
          throw new Error("Ownership diagnostics used an ambient constructor");
      } else {
        focusShell();
        requestSvg.withdraw();
      }
      const immediate = {
        privateGone: !root.isConnected,
        shellRemains: shell.isConnected,
        blurs,
        retained: requestSvg
          .diagnostics()
          .some(({ cause }) => cause?.outstandingMount === shell),
      };
      const diagnostics = requestSvg.diagnostics().map(({ stage }) => stage);
      const writes = mutations.takeRecords().length;
      mutations.disconnect();
      shell.blur();
      shell.remove();
      caseSvg.destroy();
      document.querySelector("#controlled").remove();
      return {
        focusWasSet,
        immediate,
        blurs,
        before,
        diagnosticsAtDetach,
        diagnostics,
        writes,
      };
    }, action);
    if (process.env.LOADOMETRY_4CA_TRACE)
      console.log(
        JSON.stringify({ case: "H-13/focused-shell", action, focused }),
      );
    assert.deepEqual(focused, {
      focusWasSet: true,
      immediate: {
        privateGone: true,
        shellRemains: true,
        blurs: 0,
        retained: true,
      },
      blurs: 1,
      before: false,
      diagnosticsAtDetach: [],
      diagnostics: action === "publish" ? ["ownership", "detach"] : ["detach"],
      writes: 0,
    });
  }
  console.log(
    "PASS real visible writes, deferred observers, CE/coercion and blur controls, reparenting, outstanding foreign/focused shell identity",
  );
}

async function delayedAndAdopted(page, origin) {
  await page.goto(`${origin}/host`);
  await loadControl(page);
  const result = await page.evaluate(async (motion) => {
    const slot = document.createElement("div");
    document.body.appendChild(slot);
    const controlled = svgControl.create(slot, motion, 160, 160, 0.9, 25);
    const old = controlled.host.show();
    const stale = [...controlled.timers][0];
    old.withdraw();
    const latest = controlled.host.show();
    const current = [...controlled.timers][0];
    controlled.setTime(40);
    stale();
    const stillCurrent =
      controlled.timers.has(current) && controlled.samples.length === 0;
    current();
    await Promise.resolve();
    controlled.fire(40);
    const mount = controlled.element();
    const root = svgTestRoots.get(mount);
    const foreign = document.implementation.createHTMLDocument("Foreign");
    foreign.body.appendChild(foreign.adoptNode(slot));
    const records = new MutationObserver(() => {});
    records.observe(root, { attributes: true, subtree: true });
    controlled.host.theme("violet");
    stale();
    const result = {
      stillCurrent,
      timerCount: controlled.timers.size,
      oldDiagnostics: old.diagnostics(),
      actual: latest
        .diagnostics()
        .map(({ category, stage }) => [category, stage]),
      retained: latest
        .diagnostics()
        .some(({ cause }) => cause?.outstandingMount === mount),
      svgGone: root.parentNode === null,
      remaining: mount.ownerDocument === foreign && mount.isConnected,
      writes: records.takeRecords().length,
      commits: controlled.commits.length,
      outstanding: controlled.outstanding(),
    };
    records.disconnect();
    slot.remove();
    return result;
  }, motion);
  assert.deepEqual(result, {
    stillCurrent: true,
    timerCount: 0,
    oldDiagnostics: [],
    actual: [
      ["host", "ownership"],
      ["cleanup", "detach"],
    ],
    retained: true,
    svgGone: true,
    remaining: true,
    writes: 0,
    commits: 1,
    outstanding: { frames: 0, listeners: 0, live: [] },
  });
  console.log(
    "PASS stale timer identity, old activation fencing and foreign-document adoption",
  );
}

async function abortAndLateRelease(page, origin) {
  await page.goto(`${origin}/host`);
  await loadControl(page);
  const result = await page.evaluate(async (motion) => {
    const slot = document.createElement("div");
    slot.style.cssText = "width:160px;height:160px";
    document.body.appendChild(slot);
    const controlled = svgControl.create(slot, motion, 160, 160);
    const events = controlled.events;
    const owned = {};
    let returned;
    let resolveLate;
    let releaseCount = 0;
    let abortCount = 0;
    const resource = new Promise((resolve) => {
      resolveLate = resolve;
    });
    let released;
    const settlement = new Promise((resolve) => {
      released = resolve;
    });
    controlled.hooks.initialize = async (acquisitions, signal) => {
      signal.addEventListener(
        "abort",
        () => {
          abortCount++;
          events.push(`abort:${signal.aborted}:${controlled.listeners.size}`);
        },
        { once: true },
      );
      await acquisitions.acquireAsync(
        "late",
        () => {
          events.push("acquire:late");
          return resource;
        },
        (value) => {
          returned = value;
          releaseCount++;
          events.push("release:late");
          released();
          throw new Error("Old resource release fault");
        },
      );
      events.push("settle:late");
    };
    const old = controlled.host.show();
    const beforeAbort = controlled.outstanding();
    let ambientAbort = 0;
    const originalAbort = AbortController.prototype.abort;
    AbortController.prototype.abort = () => {
      ambientAbort++;
    };
    try {
      old.withdraw();
    } finally {
      AbortController.prototype.abort = originalAbort;
    }
    const afterAbort = controlled.outstanding();
    delete controlled.hooks.initialize;
    const current = controlled.host.show();
    await Promise.resolve();
    controlled.fire(10);
    const originalMount = controlled.element();
    const currentWake = [...controlled.frames][0];

    resolveLate(owned);
    await settlement;
    await Promise.resolve();
    const currentPreserved =
      controlled.element() === originalMount &&
      controlled.frames.has(currentWake);
    controlled.fire(385);
    current.withdraw();
    const afterWithdrawal = {
      mounted: !!controlled.element(),
      outstanding: controlled.outstanding(),
      old: old.diagnostics().map(({ category, stage }) => [category, stage]),
      current: current.diagnostics(),
    };
    const commitIds = controlled.commits.map(({ id }) => id);
    controlled.destroy();
    slot.remove();
    return {
      beforeAbort,
      afterAbort,
      abortCount,
      ambientAbort,
      releaseCount,
      originalIdentity: owned === returned,
      currentPreserved,
      afterWithdrawal,
      commitIds,
      events,
    };
  }, motion);
  const empty = { frames: 0, listeners: 0, live: [] };
  assert.deepEqual(result.beforeAbort, {
    frames: 0,
    listeners: 1,
    live: ["A1", "X1"],
  });
  assert.deepEqual(result.afterAbort, empty);
  assert.equal(result.abortCount, 1);
  assert.equal(result.ambientAbort, 0);
  assert.equal(result.releaseCount, 1);
  assert.equal(result.originalIdentity, true);
  assert.equal(result.currentPreserved, true);
  assert.deepEqual(result.commitIds, [2, 2]);
  assert.deepEqual(result.afterWithdrawal, {
    mounted: false,
    outstanding: empty,
    old: [["cleanup", "late"]],
    current: [],
  });
  const order = [
    "abort:true:0",
    "release:A1",
    "commit:2",
    "release:late",
    "settle:late",
  ];
  const positions = order.map((event) => result.events.indexOf(event));
  assert.ok(
    positions.every(
      (index, i) => index >= 0 && (!i || index > positions[i - 1]),
    ),
  );
  assert.ok(!result.events.includes("acquire:S1"));
  console.log(JSON.stringify({ abortAndLateRelease: result }));
}

async function documentLifecycle(page, origin) {
  await page.goto(`${origin}/host`);
  await loadControl(page);
  await openControl(page);
  await inspect(page, "#controlled");
  const revoked = await page.evaluate((motion) => {
    const epoch = loadometryFixture;
    const root = svgUnderTest;
    const slot = document.querySelector("#controlled");
    window.dispatchEvent(
      new PageTransitionEvent("pagehide", { persisted: true }),
    );
    const retired = [
      epoch.current(),
      root.isConnected,
      caseSvg.host.show() === undefined,
    ];
    window.dispatchEvent(
      new PageTransitionEvent("pageshow", { persisted: true }),
    );
    let capability;
    try {
      epoch.mount(slot, motion, () => {});
    } catch (error) {
      capability = [error.category, error.stage];
    }
    return { retired, capability };
  }, motion);
  assert.deepEqual(revoked, {
    retired: [false, false, true],
    capability: ["initialization", "capability"],
  });
  await page.goto(`${origin}/host`);
  await loadControl(page);
  await openControl(page);
  await inspect(page, "#controlled");
  const replaced = await page.evaluate(() => {
    const epoch = loadometryFixture;
    const root = svgUnderTest;
    const oldDocument = document;
    const oldRoot = document.documentElement;
    const before = epoch.current();
    epoch.revoke();
    const synchronous = [
      epoch.current(),
      root.isConnected,
      caseSvg.host.show() === undefined,
    ];
    document.open();
    document.write("<!doctype html><body>Replacement</body>");
    document.close();
    const changed = document.documentElement !== oldRoot;
    document.replaceChild(oldRoot, document.documentElement);
    return {
      before,
      synchronous,
      changed,
      sameDocument: document === oldDocument,
      oldRootRestored: document.documentElement === oldRoot,
      current: epoch.current(),
      hasVisual: root.isConnected,
    };
  });
  assert.deepEqual(replaced, {
    before: true,
    synchronous: [false, false, true],
    changed: true,
    sameDocument: true,
    oldRootRestored: true,
    current: false,
    hasVisual: false,
  });

  await page.goto(`${origin}/host`);
  const counterexample = await page.evaluate(() => {
    const epoch = loadometryFixture;
    const previous = document.documentElement;
    const oldDocument = document;
    document.open();
    document.write("<!doctype html><body>Unexpected replacement</body>");
    document.close();
    const whileChanged = epoch.current();
    document.replaceChild(previous, document.documentElement);
    const afterRestoration = epoch.current();
    epoch.revoke();
    return {
      sameDocument: document === oldDocument,
      whileChanged,
      afterRestoration,
    };
  });
  assert.deepEqual(counterexample, {
    sameDocument: true,
    whileChanged: false,
    afterRestoration: true,
  });
  console.log(
    "PASS pagehide revocation, reload requirement, controlled replacement and original-root identity-only counterexample",
  );
}

function sameNativeIds(html) {
  let modified = html.replace(
    /method\(\s*view\.(requestAnimationFrame|cancelAnimationFrame|setTimeout|clearTimeout),\s*"Window\.\1"\s*,?\s*\)/g,
    'method(view.$1, "Window.$1")',
  );
  for (const [key, method, kind] of [
    ["createFrame", "requestAnimationFrame", "frame"],
    ["createTimer", "setTimeout", "timer"],
  ]) {
    modified = editOnce(
      modified,
      `const ${key} = method(view.${method}, "Window.${method}");`,
      `const ${key} = (_, deliver) => { (globalThis.testWakes ??= []).push(["${kind}", deliver]); return 7; };`,
    );
  }
  for (const [key, method, kind] of [
    ["cancelFrame", "cancelAnimationFrame", "frame"],
    ["cancelTimer", "clearTimeout", "timer"],
  ]) {
    modified = editOnce(
      modified,
      `const ${key} = method(view.${method}, "Window.${method}");`,
      `const ${key} = (_, id) => { (globalThis.testCancels ??= []).push(["${kind}", id]); };`,
    );
  }
  return modified;
}

async function navigation(browser, origin) {
  const context = await browser.newContext();
  try {
    await context.route("**/host?ids=*", async (route) => {
      const response = await route.fetch();
      await route.fulfill({
        response,
        body: sameNativeIds(await response.text()),
      });
    });
    const opener = await context.newPage();
    await opener.goto(`${origin}/conformance`);
    const created = context.waitForEvent("page");
    await opener.evaluate((url) => {
      globalThis.peer = window.open(url);
    }, `${origin}/host?ids=old`);
    const popup = await created;
    await popup.waitForLoadState();
    await opener.evaluate(() => {
      const old = peer.loadometryFixture;
      globalThis.calls = [];
      globalThis.old = old;
      globalThis.cancelOld = old.wake("frame", () => calls.push("old-frame"));
      old.wake("timer", () => calls.push("old-timer"), 10);
      globalThis.oldDeliver = peer.testWakes.map(([, deliver]) => deliver);
    });
    await popup.goto(`${origin}/host?ids=new`);
    const state = await opener.evaluate(() => {
      const fresh = peer.loadometryFixture;
      const cancelNew = fresh.wake("timer", () => calls.push("new-timer"), 10);
      fresh.wake("frame", () => calls.push("new-frame"));
      cancelOld();
      const replaced = [
        old.current(),
        fresh.current(),
        peer.testCancels?.length ?? 0,
      ];
      oldDeliver[0]();
      oldDeliver[1]();
      // Both kinds deliberately share native numeric ID 7, as do both realms.
      cancelNew();
      for (const [name, deliver] of peer.testWakes) {
        deliver();
        if (name === "frame") deliver();
      }
      return { replaced, canceled: peer.testCancels, calls };
    });
    assert.deepEqual(state, {
      replaced: [false, true, 0],
      canceled: [["timer", 7]],
      calls: ["new-frame"],
    });
    console.log(
      "PASS real top-level navigation; stale callbacks/cancellation and deliberately colliding native IDs",
    );
  } finally {
    await context.close();
  }
}

const drivers = { chromium, webkit, firefox };
const engines =
  process.argv.length > 2 ? process.argv.slice(2) : Object.keys(drivers);
if (captureDir) await mkdir(captureDir, { recursive: true });
const server = await startServer();
try {
  for (const name of engines) {
    assert.ok(Object.hasOwn(drivers, name), `Unknown browser: ${name}`);
    const path = {
      chromium: process.env.CHROMIUM_PATH,
      webkit: process.env.WEBKIT_PATH,
    }[name];
    const browser = await drivers[name].launch({
      executablePath: path || undefined,
    });
    try {
      console.log(`Trusted realm ${name} ${browser.version()}`);
      const app = await browser.newPage({
        viewport: { width: 1200, height: 900 },
        reducedMotion: "no-preference",
      });
      await orderingAndLive(app, server.origin, name);
      await trustControls(app, server.origin);
      await unsupportedBootstrap(browser, server.origin);
      await app.close();
      const page = await browser.newPage({
        viewport: { width: 1200, height: 900 },
        reducedMotion: "no-preference",
      });
      await instrument(page, /\/(?:host|svg)$/, inspectable);
      await page.goto(`${server.origin}/host`);
      await exerciseSvg(page, browser, server.origin, inspect, inspectable);
      await reentry(page, server.origin, name);
      await delayedAndAdopted(page, server.origin);
      await abortAndLateRelease(page, server.origin);
      await documentLifecycle(page, server.origin);
      await navigation(browser, server.origin);
    } finally {
      await browser.close();
    }
  }
} finally {
  await server.close();
}
