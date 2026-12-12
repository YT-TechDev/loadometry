import assert from "node:assert/strict";
import { comparePixels } from "./svg-ray.mjs";

const mount = "[data-loadometry-svg]";
const motion = { h: 0.5, g: 0.75, duration: 1_500_000, curve: "Linear" };
const empty = { frames: 0, listeners: 0, live: [] };

export async function loadControl(page) {
  return page.evaluate(async () => {
    globalThis.svgControl = await loadometryFixture.loadControl();
    return { sha256: svgControl.sha256, exports: svgControl.exports };
  });
}

// Chromium DevTools exposes the private shadow root to this test only.
export async function exposeSvg(page, selector, name = "svgUnderTest") {
  const client = await page.context().newCDPSession(page);
  try {
    const { root } = await client.send("DOM.getDocument");
    const { nodeId } = await client.send("DOM.querySelector", {
      nodeId: root.nodeId,
      selector: `${selector} > ${mount}`,
    });
    assert.ok(nodeId, `mount exists in ${selector}`);
    const { node } = await client.send("DOM.describeNode", {
      nodeId,
      depth: 2,
      pierce: true,
    });
    const [shadow] = node.shadowRoots;
    assert.equal(shadow.shadowRootType, "closed");
    const [svg] = shadow.children;
    assert.equal(svg.nodeName.toLowerCase(), "svg");
    const { object } = await client.send("DOM.resolveNode", {
      backendNodeId: svg.backendNodeId,
    });
    const { exceptionDetails } = await client.send("Runtime.callFunctionOn", {
      objectId: object.objectId,
      functionDeclaration: "function (name) { globalThis[name] = this; }",
      arguments: [{ value: name }],
    });
    assert.equal(exceptionDetails, undefined);
  } finally {
    await client.detach();
  }
}

export async function openControl(page, config = motion, coefficient = 0.9) {
  await page.evaluate(
    async ({ config, coefficient }) => {
      const slot = document.createElement("div");
      slot.id = "controlled";
      slot.style.cssText = "width:160px;height:160px;background:white";
      document.body.append(slot);
      globalThis.caseSvg = svgControl.create(
        slot,
        config,
        160,
        160,
        coefficient,
      );
      globalThis.requestSvg = caseSvg.host.show();
      await Promise.resolve();
      caseSvg.fire(10);
    },
    { config, coefficient },
  );
}
const counts = (events, entry) =>
  events.filter((event) => event === entry).length;

async function currentContext(page, inspect) {
  await openControl(page);
  await inspect(page, "#controlled");
  const observed = await page.evaluate(async () => {
    const root = svgUnderTest;
    const paths = [...root.children];
    const mutations = [];
    const observer = new MutationObserver((records) =>
      mutations.push(...records),
    );
    observer.observe(root, { attributes: true, subtree: true });
    const slot = document.querySelector("#controlled");
    let overrides = 0;
    const unexpected = () => {
      overrides++;
      throw new Error("Overridable DOM method used");
    };
    const replaceAttr = Element.prototype.setAttribute;
    // The already acquired surface must use captured native implementations.
    root.setAttribute = unexpected;
    paths[0].setAttribute = unexpected;
    slot.appendChild = unexpected;
    slot.removeChild = unexpected;
    Element.prototype.setAttribute = unexpected;
    const firstPaths = paths.map((path) => path.getAttribute("d"));
    const equalPaths = () =>
      paths.every((path, i) => path.getAttribute("d") === firstPaths[i]);
    const late = [...caseSvg.frames][0];
    caseSvg.hooks.prepare = () => {
      caseSvg.notify({ width: 48, height: 48 });
      caseSvg.notify({ width: 96, height: 96 });
      caseSvg.host.theme("violet");
      late();
    };
    caseSvg.fire(14);
    delete caseSvg.hooks.prepare;
    const current = [...caseSvg.frames][0];
    late();
    await Promise.resolve();
    const resize = {
      unchanged: equalPaths(),
      writes: mutations.length,
      stillOwned: caseSvg.frames.has(current),
      commits: caseSvg.commits.length,
    };
    caseSvg.fire(15);
    await Promise.resolve();
    const committed = {
      viewBox: root.getAttribute("viewBox"),
      color: paths[0].getAttribute("fill"),
      owned: root.isConnected && root.children.length === 24,
      writes: mutations.length,
    };
    mutations.length = 0;
    caseSvg.hooks.beforeGuard = () => {
      // Away-and-back must invalidate the already decoded batch.
      caseSvg.notify({ width: 48 });
      caseSvg.notify({ width: 96 });
    };
    caseSvg.fire(16);
    delete caseSvg.hooks.beforeGuard;
    await Promise.resolve();
    const finalGuard = {
      writes: mutations.length,
      commits: caseSvg.commits.length,
    };
    caseSvg.hooks.prepare = () => caseSvg.notify({ preference: "reduce" });
    caseSvg.fire(18);
    delete caseSvg.hooks.prepare;
    await Promise.resolve();
    const afterReduction = {
      writes: mutations.length,
      commits: caseSvg.commits.length,
    };
    caseSvg.fire(19);
    const reduced = {
      sample: caseSvg.samples.at(-1),
      faces: paths.filter((path) => path.getAttribute("d") !== "").length,
      frames: caseSvg.frames.size,
    };
    caseSvg.notify({ width: 0 });
    const suspended = {
      root: root.isConnected,
      shell: !!caseSvg.element(),
      frames: caseSvg.frames.size,
    };
    caseSvg.notify({ width: 48, height: 48, preference: "full" });
    caseSvg.fire(25);
    const restored = {
      dimensions: root.getAttribute("viewBox"),
      sample: caseSvg.samples.at(-1),
      root: root.isConnected,
      sameNodes: paths.every((path, i) => root.children[i] === path),
    };
    caseSvg.host.destroy();
    caseSvg.host.destroy();
    Element.prototype.setAttribute = replaceAttr;
    observer.disconnect();
    const { events } = caseSvg;
    const diagnostics = requestSvg.diagnostics();
    const outstanding = caseSvg.outstanding();
    slot.remove();
    return {
      resize,
      committed,
      finalGuard,
      afterReduction,
      reduced,
      suspended,
      restored,
      overrides,
      events,
      diagnostics,
      outstanding,
    };
  });
  if (process.env.LOADOMETRY_4CA_TRACE)
    console.log(JSON.stringify({ case: "R1/R2/R6/R8", observed }));
  assert.deepEqual(observed.resize, {
    unchanged: true,
    writes: 0,
    stillOwned: true,
    commits: 1,
  });
  assert.deepEqual(observed.committed, {
    viewBox: "0 0 96 96",
    color: "#777bdc",
    owned: true,
    writes: 49,
  });
  assert.deepEqual(observed.finalGuard, { writes: 0, commits: 2 });
  assert.deepEqual(observed.afterReduction, { writes: 0, commits: 2 });
  assert.deepEqual(observed.reduced, {
    sample: { kind: "direct", phase: 0 },
    faces: 3,
    frames: 0,
  });
  assert.deepEqual(observed.suspended, {
    root: false,
    shell: false,
    frames: 0,
  });
  assert.deepEqual(observed.restored, {
    dimensions: "0 0 48 48",
    sample: { kind: "timed", ticks: 15_000, duration: motion.duration },
    root: true,
    sameNodes: true,
  });
  assert.equal(observed.overrides, 0);
  assert.deepEqual(observed.outstanding, empty);
  assert.deepEqual(observed.diagnostics, []);
  assert.equal(counts(observed.events, "release:S1"), 1);
  console.log(
    "PASS SVG R1/R2/R6/R8 resize, post-decode invalidation, coalescing, reduction, stale frames, zero-size restoration and native method capture",
  );
}

async function retirement(page, inspect) {
  await openControl(page);
  await inspect(page, "#controlled");
  const observed = await page.evaluate(async (motion) => {
    const root = svgUnderTest;
    const paths = [...root.children];
    const before = paths.map((path) => path.getAttribute("d"));
    const old = requestSvg;
    const peerSlot = document.createElement("div");
    document.body.append(peerSlot);
    const peer = svgControl.create(peerSlot, motion, 48, 48);
    peer.host.show();
    await Promise.resolve();
    peer.fire(12);
    const peerMount = peer.element();
    let detach;
    let next;
    const stale = [...caseSvg.frames][0];
    caseSvg.hooks.failRelease = true;
    caseSvg.hooks.prepare = () => {
      old.withdraw();
      next = caseSvg.host.show();
      detach = {
        root: root.isConnected,
        shell: !!caseSvg.element(),
        peer: peerMount.isConnected,
        live: [...caseSvg.live],
        frames: caseSvg.frames.size,
      };
    };
    caseSvg.fire(375);
    caseSvg.hooks.failRelease = false;
    delete caseSvg.hooks.prepare;
    await Promise.resolve();
    stale();
    caseSvg.fire(500);
    const replacement = {
      root: root.isConnected,
      commitIds: caseSvg.commits.map((entry) => entry.id),
      sample: caseSvg.samples.at(-1),
      live: [...caseSvg.live],
      oldPathsUnchanged: paths.every(
        (path, i) => path.getAttribute("d") === before[i],
      ),
      peer:
        peer.element() === peerMount &&
        peer.frames.size === 1 &&
        peer.commits.length === 1,
    };
    const newMount = caseSvg.element();
    let insideDestroy;
    caseSvg.hooks.prepare = () => {
      caseSvg.host.destroy();
      caseSvg.host.destroy();
      insideDestroy = { mount: newMount.isConnected, live: [...caseSvg.live] };
    };
    caseSvg.fire(800);
    peer.host.destroy();
    return {
      detach,
      replacement,
      insideDestroy,
      oldDiagnostics: old
        .diagnostics()
        .map(({ category, stage, cause }) => [category, stage, cause.message]),
      newDiagnostics: next.diagnostics(),
      settled: caseSvg.outstanding(),
      peerSettled: peer.outstanding(),
      events: caseSvg.events,
    };
  }, motion);
  assert.deepEqual(observed.detach, {
    root: false,
    shell: false,
    peer: true,
    live: ["A1", "X1", "A2", "X2"],
    frames: 0,
  });
  assert.deepEqual(observed.replacement, {
    root: false,
    commitIds: [1, 2],
    sample: { kind: "timed", ticks: 0, duration: motion.duration },
    live: ["A2", "X2", "S2"],
    oldPathsUnchanged: true,
    peer: true,
  });
  assert.deepEqual(observed.insideDestroy, {
    mount: false,
    live: ["A2", "X2"],
  });
  assert.deepEqual(observed.oldDiagnostics, [
    ["cleanup", "A", "Test release failure for A1"],
  ]);
  assert.deepEqual(observed.newDiagnostics, []);
  assert.deepEqual(observed.settled, empty);
  assert.deepEqual(observed.peerSettled, empty);
  for (const id of [1, 2]) {
    for (const resource of ["S", "A", "X"])
      assert.equal(counts(observed.events, `release:${resource}${id}`), 1);
    const sequence = [
      `detach:S${id}`,
      `unwind:${id}`,
      `release:A${id}`,
      `release:X${id}`,
    ];
    // First preparation also unwrapped during the initial successful frame.
    const order = sequence.map((event) => observed.events.lastIndexOf(event));
    assert.ok(
      order[0] < order[1] && order[1] < order[2] && order[2] < order[3],
    );
  }
  await page.locator("#controlled").evaluate((slot) => slot.remove());
  console.log(
    "PASS SVG R3/R4/R5/R7 synchronous withdrawal/destroy, replacement and peer isolation, deferred original-identity release and independent cleanup failure",
  );
}

async function ownershipAndRefusal(page, inspect) {
  await openControl(page);
  await inspect(page, "#controlled");
  const lost = await page.evaluate(() => {
    caseSvg.element().remove();
    caseSvg.host.theme("violet");
    caseSvg.host.destroy();
    return {
      visualGone: svgUnderTest.parentNode === null,
      terminal: caseSvg.host.show() === undefined,
      diagnostics: requestSvg
        .diagnostics()
        .map(({ category, stage }) => [category, stage]),
      settled: caseSvg.outstanding(),
    };
  });
  assert.deepEqual(lost, {
    visualGone: true,
    terminal: true,
    diagnostics: [["host", "ownership"]],
    settled: empty,
  });
  await page.locator("#controlled").evaluate((slot) => slot.remove());
  await openControl(page);
  await inspect(page, "#controlled");
  const guarded = await page.evaluate(() => {
    let during;
    caseSvg.hooks.beforeGuard = () => {
      caseSvg.host.destroy();
      during = { visible: svgUnderTest.isConnected, live: [...caseSvg.live] };
    };
    caseSvg.fire(100);
    return {
      during,
      settled: caseSvg.outstanding(),
      commits: caseSvg.commits.length,
      diagnostics: requestSvg.diagnostics(),
    };
  });
  assert.deepEqual(guarded, {
    during: { visible: false, live: ["S1"] },
    settled: empty,
    commits: 1,
    diagnostics: [],
  });
  await page.locator("#controlled").evaluate((slot) => slot.remove());
  await openControl(page);
  await inspect(page, "#controlled");
  const foreign = await page.evaluate(() => {
    let disconnected = 0;
    customElements.define(
      "svg-foreign-probe",
      class extends HTMLElement {
        disconnectedCallback() {
          disconnected++;
        }
      },
    );
    const child = document.createElement("svg-foreign-probe");
    const shell = caseSvg.element();
    shell.append(child);
    caseSvg.host.theme("violet");
    const result = {
      visualGone: svgUnderTest.parentNode === null,
      foreignIntact: child.isConnected,
      disconnected,
      settled: caseSvg.outstanding(),
      diagnostics: requestSvg
        .diagnostics()
        .map(({ category, stage }) => [category, stage]),
    };
    document.querySelector("#controlled").remove();
    return result;
  });
  assert.deepEqual(foreign, {
    visualGone: true,
    foreignIntact: true,
    disconnected: 0,
    settled: empty,
    diagnostics: [
      ["host", "ownership"],
      ["cleanup", "detach"],
    ],
  });
  await openControl(page);
  const invalidStage = await page.evaluate(() => {
    caseSvg.hooks.alterStaging = (text) => {
      const frame = JSON.parse(text);
      frame[3][0] = -1;
      return JSON.stringify(frame);
    };
    caseSvg.fire(300);
    const result = {
      diagnostics: requestSvg
        .diagnostics()
        .map(({ category, stage }) => [category, stage]),
      settled: caseSvg.outstanding(),
      shell: !!caseSvg.element(),
      commits: caseSvg.commits.length,
    };
    document.querySelector("#controlled").remove();
    return result;
  });
  assert.deepEqual(invalidStage, {
    diagnostics: [["presentation", "stage"]],
    settled: empty,
    shell: false,
    commits: 1,
  });
  const provenance = await page.evaluate(async (motion) => {
    const original = Element.prototype.setAttribute;
    let calls = 0;
    Element.prototype.setAttribute = new Proxy(original, {
      apply(target, self, args) {
        calls++;
        return Reflect.apply(target, self, args);
      },
    });
    try {
      const slot = document.createElement("div");
      document.body.append(slot);
      const fixture = svgControl.create(slot, motion, 48, 48);
      const request = fixture.host.show();
      await Promise.resolve();
      fixture.fire(10);
      const attached = !!fixture.element();
      request.withdraw();
      const result = {
        calls,
        attached,
        shell: !!fixture.element(),
        settled: fixture.outstanding(),
        diagnostics: request
          .diagnostics()
          .map(({ category, stage }) => [category, stage]),
      };
      slot.remove();
      return result;
    } finally {
      Element.prototype.setAttribute = original;
    }
  }, motion);
  assert.deepEqual(provenance, {
    calls: 0,
    attached: true,
    shell: false,
    settled: empty,
    diagnostics: [],
  });
  console.log(
    "PASS SVG terminal root loss, guarded stage lifetime, foreign-node handling, staging validation, and captured native provenance",
  );
}

async function nativeFailure(browser, origin, partial, inspect, modify) {
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    await page.route("**/host", async (route) => {
      const response = await route.fetch();
      const script = await response.text();
      const [find, inject] = partial
        ? [
            'const path = dom.svg("path");',
            'const path = dom.svg(index === 5 ? "!" : "path");',
          ]
        : [
            'dom.attr(paths[index], "d", data.paths[index]);',
            'dom.attr(paths[index], index === 1 && drawing.attached ? " " : "d", data.paths[index]);',
          ];
      assert.equal(script.split(find).length, 2, "one native failure site");
      await route.fulfill({
        response,
        body: modify(script.replace(find, inject)),
      });
    });
    await page.goto(`${origin}/host`);
    await loadControl(page);
    if (partial) {
      const result = await page.evaluate(async (motion) => {
        const slot = document.createElement("div");
        document.body.append(slot);
        const fixture = svgControl.create(slot, motion, 48, 48);
        const request = fixture.host.show();
        await Promise.resolve();
        return {
          shell: !!fixture.element(),
          settled: fixture.outstanding(),
          events: fixture.events,
          diagnostics: request
            .diagnostics()
            .map(({ category, stage, cause }) => [category, stage, cause.name]),
        };
      }, motion);
      if (process.env.LOADOMETRY_4CA_TRACE)
        console.log(JSON.stringify({ case: "Q20/partial-init", result }));
      assert.deepEqual(result, {
        shell: false,
        settled: empty,
        events: ["acquire:A1", "acquire:X1", "release:A1", "release:X1"],
        diagnostics: [["initialization", "acquire", "InvalidCharacterError"]],
      });
    } else {
      await openControl(page);
      await inspect(page, "#controlled");
      const result = await page.evaluate(async () => {
        const mutations = [];
        const observer = new MutationObserver((records) => {
          if (records.some((record) => record.attributeName === "d")) {
            mutations.push({
              attributes: records.length,
              atCallback: svgUnderTest.isConnected,
            });
          }
        });
        observer.observe(svgUnderTest, { attributes: true, subtree: true });
        caseSvg.fire(385);
        const immediate = {
          root: svgUnderTest.isConnected,
          shell: !!caseSvg.element(),
        };
        await Promise.resolve();
        observer.disconnect();
        return {
          immediate,
          mutations,
          settled: caseSvg.outstanding(),
          commits: caseSvg.commits.length,
          evaluations: caseSvg.events.filter((event) =>
            event.startsWith("evaluate"),
          ),
          diagnostics: requestSvg
            .diagnostics()
            .map(({ category, stage, cause }) => [category, stage, cause.name]),
        };
      });
      if (process.env.LOADOMETRY_4CA_TRACE)
        console.log(
          JSON.stringify({ case: "Q20/second-attached-write", result }),
        );
      assert.deepEqual(result, {
        immediate: { root: false, shell: false },
        mutations: [{ attributes: 1, atCallback: false }],
        settled: empty,
        commits: 1,
        evaluations: ["evaluate:1:success", "evaluate:1:success"],
        diagnostics: [["presentation", "publish", "InvalidCharacterError"]],
      });
    }
  } finally {
    await context.close();
  }
}

async function paint(page, inspect) {
  await openControl(page);
  await inspect(page, "#controlled");
  const slot = page.locator("#controlled");
  const hits = [];
  for (const [ms, rho, faces] of [
    [10, 0.5, 3],
    [385, 0.6875, 24],
    [1510, 1.25, 24],
  ]) {
    if (ms !== 10) await page.evaluate((time) => caseSvg.fire(time), ms);
    const result = await page.evaluate(() => {
      const root = svgUnderTest;
      const { x, y, width, height } = root.getBBox();
      const rect = root.getBoundingClientRect();
      return {
        faces: [...root.children].filter(
          (path) => path.getAttribute("d") !== "",
        ).length,
        contained: x >= 0 && y >= 0 && x + width <= 160 && y + height <= 160,
        centered:
          Math.abs(x + width / 2 - 80) < 0.001 &&
          Math.abs(y + height / 2 - 80) < 0.001,
        size: [rect.width, rect.height],
        clip: getComputedStyle(root).overflow,
      };
    });
    assert.deepEqual(result, {
      faces,
      contained: true,
      centered: true,
      size: [160, 160],
      clip: "hidden",
    });
    const comparison = await comparePixels(page, await slot.screenshot(), rho);
    assert.ok(comparison.checked > 4000 && comparison.ink > 400);
    assert.equal(comparison.wrong, 0, JSON.stringify(comparison));
    hits.push({ rho, ...comparison });
  }
  // Reversing cubes preserves face orientation and geometry, so this control
  // can differ from the ray reference only where the wrong cube paints over.
  await page.evaluate(() => {
    caseSvg.fire(2635); // same rho on return as at 385ms
    const paths = [...svgUnderTest.children];
    const d = paths.map((path) => path.getAttribute("d"));
    paths.forEach((path, index) => {
      path.setAttribute("d", d[3 * (7 - Math.floor(index / 3)) + (index % 3)]);
    });
  });
  const reversed = await comparePixels(page, await slot.screenshot(), 0.6875);
  assert.ok(reversed.wrong > 20, JSON.stringify(reversed));
  // Use the near-contact tiles as a wrong-topology control for the exact-contact probe.
  const contactProbe = await page.evaluate(async () => {
    caseSvg.fire(3010);
    const paths = [...svgUnderTest.children];
    const faceCount = () =>
      paths.filter((path) => path.getAttribute("d") !== "").length;
    const actual = faceCount();
    caseSvg.fire(3010.5);
    const almostContact = paths.map((path) => path.getAttribute("d"));
    caseSvg.fire(6010);
    paths.forEach((path, index) => {
      path.setAttribute("d", almostContact[index]);
    });
    return { actual, wrong: faceCount() };
  });
  assert.deepEqual(contactProbe, { actual: 3, wrong: 24 });

  // Put a face outside the local viewport as a clip control. Paint must stay
  // within the local 160px box despite geometry extending 100px on every side.
  const clip = await page.evaluate(() => {
    document.body.style.background = "white";
    svgUnderTest.children[0].setAttribute(
      "d",
      "M-100 -100L260 -100L260 260L-100 260Z",
    );
    return document
      .querySelector("#controlled")
      .getBoundingClientRect()
      .toJSON();
  });
  const crop = await page.screenshot({
    clip: { x: clip.left - 4, y: clip.top - 4, width: 168, height: 168 },
  });
  const [outside, inside] = await page.evaluate(async (encoded) => {
    const bytes = Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0));
    const image = await createImageBitmap(
      new Blob([bytes], { type: "image/png" }),
    );
    const context = new OffscreenCanvas(image.width, image.height).getContext(
      "2d",
    );
    context.drawImage(image, 0, 0);
    return [2, 6].map((x) => [...context.getImageData(x, 8, 1, 1).data]);
  }, crop.toString("base64"));
  assert.deepEqual(outside, [255, 255, 255, 255]);
  assert.deepEqual(inside, [22, 139, 133, 255]);
  await page.evaluate(() => {
    caseSvg.host.destroy();
    document.querySelector("#controlled").remove();
  });

  await openControl(page, { ...motion, h: 1, g: Number.EPSILON }, 1);
  await inspect(page, "#controlled");
  const nearContact = await page.evaluate(() => {
    const count = () =>
      [...svgUnderTest.children].filter((node) => node.getAttribute("d"))
        .length;
    caseSvg.fire(385);
    const roundedContact = count();
    caseSvg.fire(1135);
    const firstGap = count();
    caseSvg.fire(1510);
    const { x, y, width, height } = svgUnderTest.getBBox();
    caseSvg.host.destroy();
    document.querySelector("#controlled").remove();
    return {
      roundedContact,
      firstGap,
      k1Contained: x >= 0 && y >= 0 && x + width <= 160 && y + height <= 160,
    };
  });
  assert.deepEqual(nearContact, {
    roundedContact: 3,
    firstGap: 24,
    k1Contained: true,
  });
  console.log(
    JSON.stringify({
      raySamples: hits,
      wrongPaintOrder: reversed,
      wrongContact: contactProbe,
    }),
  );
  console.log(
    "PASS SVG browser paint, independent ray masks and negative controls, parsed viewBox containment, clip and ordinary Wasm near-contact topology",
  );
}

export async function waitForMounts(page, count) {
  await page.waitForFunction(
    ({ selector, count }) =>
      document.querySelectorAll(selector).length === count,
    { selector: mount, count },
  );
}

async function ordinaryAnimation(page, origin, inspect) {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`${origin}/svg`);
  await waitForMounts(page, 6);
  await inspect(page, "#wide", "wideSvg");
  await inspect(page, "#fractional", "fractionalSvg");
  const initial = await page.evaluate(() => {
    const slot = document.querySelector("#fractional");
    const shell = slot.firstElementChild;
    const rect = (node) => {
      const { width, height } = node.getBoundingClientRect();
      return [width, height];
    };
    return {
      slot: rect(slot),
      shell: rect(shell),
      svg: rect(fractionalSvg),
      viewBox: fractionalSvg.getAttribute("viewBox"),
      ariaHidden: shell.getAttribute("aria-hidden"),
      inert: shell.inert,
      tabIndex: shell.tabIndex,
      pointer: getComputedStyle(shell).pointerEvents,
    };
  });
  assert.deepEqual(initial, {
    slot: [72.5, 48.25],
    shell: [72.5, 48.25],
    svg: [72.5, 48.25],
    viewBox: "0 0 72.5 48.25",
    ariaHidden: "true",
    inert: true,
    tabIndex: -1,
    pointer: "none",
  });
  const continuous = await page.evaluate(async () => {
    const frames = new Set();
    for (let i = 0; i < 16; i++) {
      await new Promise(requestAnimationFrame);
      frames.add(wideSvg.firstElementChild.getAttribute("d"));
    }
    return frames.size;
  });
  assert.ok(continuous >= 8, `observed ${continuous} moving path states`);
  const button = page.getByRole("button", { name: "Preview icon" });
  await button.focus();
  const before = await button.boundingBox();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.waitForFunction(
    () =>
      [...wideSvg.children].filter((path) => path.getAttribute("d")).length ===
      3,
  );
  await page.evaluate(async () => {
    globalThis.reducedWrites = 0;
    const observer = new MutationObserver((records) => {
      globalThis.reducedWrites += records.length;
    });
    observer.observe(wideSvg, { attributes: true, subtree: true });
    for (let i = 0; i < 6; i++) await new Promise(requestAnimationFrame);
    observer.disconnect();
  });
  assert.equal(await page.evaluate(() => reducedWrites), 0);
  assert.deepEqual(await button.boundingBox(), before);
  assert.equal(
    await button.evaluate((element) => document.activeElement === element),
    true,
  );
  await button.press("Space");
  assert.equal(await page.locator("#status").textContent(), "Button activated");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.waitForFunction(
    () =>
      [...wideSvg.children].filter((path) => path.getAttribute("d")).length ===
      24,
  );
  await page.locator("#conceal").click();
  await waitForMounts(page, 5);
  await page.locator("#conceal").click();
  await waitForMounts(page, 6);
  await page.locator("#pause").click();
  const stopped = await page.evaluate(async () => {
    const frames = new Set();
    for (let i = 0; i < 8; i++) {
      await new Promise(requestAnimationFrame);
      if (i > 1) frames.add(wideSvg.firstElementChild.getAttribute("d"));
    }
    return frames.size;
  });
  assert.equal(stopped, 1);
  await page.locator("#resume").click();
  const held = await page.evaluate(() =>
    wideSvg.firstElementChild.getAttribute("d"),
  );
  await page.waitForFunction(
    (path) => wideSvg.firstElementChild.getAttribute("d") !== path,
    held,
  );
  const withdrawal = await page.evaluate((selector) => {
    const cancel = window.cancelAnimationFrame;
    let overrides = 0;
    window.cancelAnimationFrame = () => {
      overrides++;
    };
    try {
      document.querySelector("#withdraw").click();
      return { overrides, mounts: document.querySelectorAll(selector).length };
    } finally {
      window.cancelAnimationFrame = cancel;
    }
  }, mount);
  assert.deepEqual(withdrawal, { overrides: 0, mounts: 0 });
  await waitForMounts(page, 0);
  await page.locator("#activate").click();
  await waitForMounts(page, 6);
  await page.locator("#destroy").click();
  await page.locator("#destroy").click();
  await waitForMounts(page, 0);
  assert.deepEqual(errors, []);
  console.log(
    `PASS ordinary Wasm animation (${continuous}/16 distinct callback samples), controls, six independent slots, fractional rendering, focus and reduced motion`,
  );
}

export async function exerciseSvg(
  page,
  browser,
  origin,
  inspect = exposeSvg,
  modify = (html) => html,
) {
  const artifact = await loadControl(page);
  assert.ok(!artifact.exports.some((name) => name.startsWith("test_")));
  console.log(
    JSON.stringify({ browserVersion: browser.version(), wasm: artifact }),
  );
  await currentContext(page, inspect);
  await retirement(page, inspect);
  await ownershipAndRefusal(page, inspect);
  await nativeFailure(browser, origin, true, inspect, modify);
  await nativeFailure(browser, origin, false, inspect, modify);
  console.log(
    "PASS SVG detached partial initialization and real native failure after one attached write, before observer delivery",
  );
  await paint(page, inspect);
  await ordinaryAnimation(page, origin, inspect);
}
