import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium, firefox, webkit } from "playwright";
import { readClockTraces } from "./integrated-clock.mjs";
import { startServer } from "./server.mjs";
import { loadControl, openControl } from "./svg.mjs";
import { comparePixels } from "./svg-ray.mjs";

const marker = "[data-loadometry-svg]";
const hash = "867f4ada6d0375e39273066a11ab5595401684fd61043ecda621fdc8bf535683";
const sizes = {
  icon24: [24, 24],
  small48: [48, 48],
  square160: [160, 160],
  wide320: [320, 180],
  tall45: [45, 130],
  fractional72: [72.5, 48.25],
  "page-slot": [1200, 900],
};
const capture = process.env.LOADOMETRY_4CA_CAPTURE;
const drivers = { chromium, webkit, firefox };
const fixtures = await Promise.all(
  ["integrated-app.mjs", "integrated-fixture.html"].map((path) =>
    readFile(new URL(path, import.meta.url), "utf8"),
  ),
);

async function inspectable(page) {
  await page.route(/\/(?:svg|host)$/, async (route) => {
    const response = await route.fetch();
    const html = await response.text();
    // This is the existing R3 observation point, during detached allocation.
    const allocation = 'const svg = dom.svg("svg");';
    assert.equal(html.split(allocation).length, 2);
    let body = html.replace(
      allocation,
      `${allocation} (globalThis.svgTestRoots ??= new WeakMap()).set(mount, svg);`,
    );
    if (route.request().url().endsWith("/svg")) {
      assert.equal(body.split("<body>").length, 2);
      body = body.slice(0, body.indexOf("<body>")) + fixtures[1];
    }
    await route.fulfill({ response, body });
  });
  await page.route("**/dist/test/browser/svg-demo.js", (route) =>
    route.fulfill({ contentType: "text/javascript", body: fixtures[0] }),
  );
}

const layout = (page) =>
  page.evaluate((selector) => {
    const box = (node) => {
      const { x, y, width, height } = node.getBoundingClientRect();
      return [x, y, width, height];
    };
    const items = Object.fromEntries(
      [...document.querySelectorAll(".layout-slot")].map((slot) => {
        const mount = slot.querySelector(selector);
        const svg = mount && svgTestRoots.get(mount);
        const ink = svg?.getBBox();
        return [
          slot.id,
          {
            slot: box(slot),
            mount: mount && box(mount),
            svg: svg && box(svg),
            ink: ink && [ink.x, ink.y, ink.width, ink.height],
            closed: mount && mount.shadowRoot === null,
            decor: mount && [
              mount.getAttribute("aria-hidden"),
              mount.inert,
              mount.tabIndex,
              getComputedStyle(mount).pointerEvents,
            ],
            clip: svg && getComputedStyle(svg).overflow,
          },
        ];
      }),
    );
    const siblings = [
      "icon-button",
      "padded",
      "bordered",
      "entry",
      "finish",
      "scroll",
      "result",
      "dismiss",
    ];
    return {
      items,
      siblings: siblings.map((id) => box(document.getElementById(id))),
      focus: document.activeElement.id,
      styles: [...document.styleSheets].map((sheet) => sheet.cssRules.length),
    };
  }, marker);

function assertLayout(baseline, actual) {
  for (const [id, size] of Object.entries(sizes)) {
    const state = actual.items[id];
    assert.deepEqual(state.slot.slice(2), size, id);
    assert.deepEqual(state.slot, baseline.items[id].slot, id);
    assert.deepEqual(state.mount, state.slot, id);
    assert.deepEqual(state.svg, state.slot, id);
    assert.equal(state.closed, true, id);
    assert.deepEqual(state.decor, ["true", true, -1, "none"], id);
    assert.equal(state.clip, "hidden", id);
    const [x, y, w, h] = state.ink;
    assert.ok(
      x >= 0 &&
        y >= 0 &&
        w > 0 &&
        h > 0 &&
        x + w <= size[0] &&
        y + h <= size[1],
      id,
    );
    assert.ok(Math.abs(x + w / 2 - size[0] / 2) < 0.002, id);
    assert.ok(Math.abs(y + h / 2 - size[1] / 2) < 0.002, id);
    // The orthographic projection has width ratio 1.4 : 7.8/sqrt(29).
    assert.ok(Math.abs(w / h - (1.4 * Math.sqrt(29)) / 7.8) < 0.002, id);
  }
  assert.deepEqual(actual.siblings, baseline.siblings);
  assert.equal(actual.focus, baseline.focus);
  assert.deepEqual(actual.styles, baseline.styles);
}

async function waitState(page, id, box) {
  await page.waitForFunction(
    ({ id, box, marker }) => {
      const mount = document.getElementById(id).querySelector(marker);
      if (box === null) return !mount;
      const svg = mount && svgTestRoots.get(mount);
      return svg?.getAttribute("viewBox") === box;
    },
    { id, box, marker },
  );
}

async function layoutAndAccessibility(page, origin, engine, dpr) {
  await page.goto(`${origin}/svg`);
  await page.waitForFunction(() => Boolean(globalThis.qualification));
  const artifact = await page.evaluate(() => qualification.artifact);
  assert.deepEqual(artifact, { bytes: 11803, sha256: hash });
  await page.locator("#open").focus();
  await page.keyboard.press("Enter");
  assert.equal(
    await page
      .locator("#dismiss")
      .evaluate((node) => node === document.activeElement),
    true,
  );
  const baseline = await layout(page);
  const a11yBefore = await page.getByRole("dialog").ariaSnapshot();
  await page.evaluate(() => qualification.mountLayout());
  await waitState(page, "wide320", "0 0 320 180");
  for (const [id, [width, height]] of Object.entries(sizes)) {
    await waitState(page, id, `0 0 ${width} ${height}`);
  }
  const actual = await layout(page);
  assertLayout(baseline, actual);
  const changed = structuredClone(actual);
  changed.items.icon24.svg[2] += 1;
  assert.throws(() => assertLayout(baseline, changed), /icon24/);
  const a11yAfter = await page.getByRole("dialog").ariaSnapshot();
  assert.equal(a11yAfter, a11yBefore);
  await page.getByRole("button", { name: "Dismiss dialog" }).click();
  assert.equal(
    await page
      .locator("#open")
      .evaluate((node) => node === document.activeElement),
    true,
  );
  const button = page.getByRole("button", { name: "Preview icon" });
  await button.focus();
  await page.keyboard.press("Tab");
  assert.equal(await page.evaluate(() => document.activeElement.id), "open");
  await button.locator("#icon24").click();
  assert.equal(
    await button.evaluate((node) => node === document.activeElement),
    true,
  );
  const buttonTree = await button.ariaSnapshot();
  assert.equal(buttonTree.trim(), '- button "Preview icon"');
  await button.evaluate((node) =>
    node.insertAdjacentHTML("beforeend", "<span>Leaked label</span>"),
  );
  assert.match(
    await page.locator("#icon-button").ariaSnapshot(),
    /Leaked label/,
  );
  await page
    .locator("#icon-button > span:last-child")
    .evaluate((node) => node.remove());

  const size = page.locator("#square160");
  await page.evaluate(() => qualification.pause("square160"));
  const transitions = [];
  for (const [w, h, display] of [
    [320, 180, ""],
    [0, 180, ""],
    [48, 48, ""],
    [48, 48, "none"],
    [48, 48, ""],
  ]) {
    await size.evaluate(
      (node, [w, h, display]) => {
        Object.assign(node.style, {
          width: `${w}px`,
          height: `${h}px`,
          display,
        });
      },
      [w, h, display],
    );
    const viewBox = w && !display ? `0 0 ${w} ${h}` : null;
    await waitState(page, "square160", viewBox);
    transitions.push({ w, h, display, viewBox });
  }
  const cssAndDpr = await page.evaluate(() => ({
    dpr: devicePixelRatio,
    forcedColors: matchMedia("(forced-colors: active)").matches,
  }));
  assert.equal(cssAndDpr.dpr, dpr);
  const last = await size.screenshot(
    capture ? { path: resolve(capture, `${engine}-dpr${dpr}-48.png`) } : {},
  );
  const raster = [last.readUInt32BE(16), last.readUInt32BE(20)];
  // Playwright rounds fractional screenshot bounds outward in CSS pixels.
  assert.ok(raster.every((pixels) => pixels >= 48 * dpr && pixels <= 49 * dpr));
  await page.emulateMedia({ forcedColors: "active" });
  const forcedColors = await page.evaluate(
    () => matchMedia("(forced-colors: active)").matches,
  );
  const forcedTree = forcedColors ? await button.ariaSnapshot() : null;
  if (forcedColors) assert.equal(forcedTree, buttonTree);
  await page.evaluate(() => qualification.destroyAll());
  assert.equal(await page.locator(marker).count(), 0);
  console.log(
    JSON.stringify({
      case: "Q01/Q04/Q18",
      engine,
      artifact,
      dpr,
      raster,
      baseline,
      actual,
      transitions,
      buttonTree,
      a11yBefore,
      a11yAfter,
      forcedTree,
      negativeControls: ["wrong CSS width rejected", "exposed label detected"],
    }),
  );
}

async function appOperation(page) {
  await page.locator("#entry").pressSequentially("independent");
  await page.locator("#scroll").hover();
  await page.mouse.wheel(0, 90);
  await page.waitForFunction(
    () => document.querySelector("#scroll").scrollTop > 0,
  );
  const statuses = page.getByRole("status");
  assert.deepEqual(await statuses.allTextContents(), [
    "Waiting for input",
    "Waiting for separate work",
  ]);
  await page.getByRole("button", { name: "Finish separate work" }).click();
  assert.deepEqual(await statuses.allTextContents(), [
    "Waiting for input",
    "Separate work done",
  ]);
  await page.getByRole("button", { name: "Finish work", exact: true }).click();
  return page.evaluate(() => ({
    value: document.querySelector("#entry").value,
    result: document.querySelector("#result").textContent,
    secondResult: document.querySelector("#second-result").textContent,
    status: [...document.querySelectorAll('[role="status"]')].map(
      (node) => node.id,
    ),
    focus: document.activeElement.id,
    scroll: document.querySelector("#scroll").scrollTop > 0,
  }));
}

async function peerIsolation(page, origin, engine) {
  const open = async () => {
    await page.goto(`${origin}/svg`);
    await page.waitForFunction(() => Boolean(globalThis.qualification));
  };
  await open();
  const baseline = await appOperation(page);
  assert.deepEqual(baseline, {
    value: "independent",
    result: "Completed 1: independent",
    status: ["result", "second-result"],
    secondResult: "Separate work done",
    focus: "finish",
    scroll: true,
  });
  for (const count of [1, 8, 32]) {
    await open();
    await page.evaluate((count) => qualification.startPeers(count), count);
    await page.waitForFunction(
      ({ count, marker }) =>
        document.querySelectorAll(`#peers ${marker}`).length === count,
      { count, marker },
    );
    if (count > 1) {
      await page.evaluate(
        (last) => {
          qualification.destroy(last);
          qualification.fail("peer-1");
        },
        `peer-${count - 1}`,
      );
      await waitState(page, "peer-1", null);
      assert.deepEqual(
        await page.evaluate(() => qualification.diagnostic("peer-1")),
        [{ category: "binding", stage: "evaluate" }],
      );
    }
    const moving = count > 1 ? count - 2 : count;
    assert.equal(await page.locator(`#peers ${marker}`).count(), moving);
    const states = await page.evaluate(async (marker) => {
      const paths = () =>
        Array.from(document.querySelectorAll(`#peers ${marker}`), (mount) =>
          [...svgTestRoots.get(mount).children]
            .map((path) => path.getAttribute("d"))
            .join(" "),
        );
      const previous = paths();
      const changed = previous.map(() => false);
      for (let frame = 0; frame < 12; frame++) {
        await new Promise(requestAnimationFrame);
        paths().forEach((path, index) => {
          changed[index] ||= path !== previous[index];
        });
      }
      return changed;
    }, marker);
    assert.deepEqual(states, Array(moving).fill(true));
    const operated = await appOperation(page);
    assert.deepEqual(operated, baseline);
    await page.evaluate(() => qualification.destroyAll());
    const after = await waitState(page, "peer-0", null).then(() =>
      page.locator(marker).count(),
    );
    assert.equal(after, 0);
    console.log(
      JSON.stringify({
        case: "Q15/Q18",
        engine,
        count,
        moving,
        states,
        baseline,
        operated,
        mountsAfterDestroy: after,
      }),
    );
  }
}

async function topologyChecks(page, origin, engine) {
  await page.goto(`${origin}/host`);
  assert.equal((await loadControl(page)).sha256, hash);
  await openControl(page);
  const crop = () => page.locator("#controlled").screenshot();
  const clean = await comparePixels(page, await crop(), 0.5);
  assert.equal(clean.wrong, 0);
  const seam = await page.evaluate(() => {
    const root = svgTestRoots.get(caseSvg.element());
    const face = root.children[0];
    const bounds = face.getBBox();
    // Draw an artificial high-contrast seam through the filled face. Leave
    // the production geometry and three-face topology in place.
    const line = document.createElementNS(root.namespaceURI, "path");
    const y = bounds.y + bounds.height / 2;
    line.setAttribute("d", `M${bounds.x} ${y}h${bounds.width}`);
    line.setAttribute("style", "fill:none;stroke:white;stroke-width:3");
    root.append(line);
    return {
      nonemptyBeforeInjection: [...root.children]
        .slice(0, -1)
        .filter((path) => path.getAttribute("d")).length,
    };
  });
  const wrong = await comparePixels(page, await crop(), 0.5);
  assert.equal(seam.nonemptyBeforeInjection, 3);
  assert.ok(
    wrong.wrong > 0,
    "Injected visible seam must change interior pixels",
  );
  await page.evaluate(() => {
    caseSvg.host.destroy();
    document.querySelector("#controlled").remove();
  });

  const config = { h: 1, g: 2 ** -30, duration: 1_500_000, curve: "Linear" };
  await openControl(page, config);
  const narrowing = await page.evaluate(async (config) => {
    const { bind, compile } = await import("/dist/experiments/wasm.js");
    const { module, bytes, sha256 } = await compile("/wasm/ordinary.wasm");
    const { evaluate } = bind(await WebAssembly.instantiate(module));
    const center = (phase) =>
      evaluate(config, { kind: "direct", phase }).pose.find(
        ({ sign }) => sign === "+++",
      ).center[0];
    const faces = () =>
      [...svgTestRoots.get(caseSvg.element()).children].filter((path) =>
        path.getAttribute("d"),
      ).length;
    const rest = faces();
    caseSvg.fire(1510);
    const maximum = faces();
    const before = center(1);
    const displayCopy = Math.fround(before);
    const repeat = [center(0), center(1), center(0), center(1)];
    caseSvg.host.destroy();
    document.querySelector("#controlled").remove();
    return { bytes, sha256, rest, maximum, before, displayCopy, repeat };
  }, config);
  assert.deepEqual(narrowing, {
    bytes: 11803,
    sha256: hash,
    rest: 3,
    maximum: 24,
    before: 1 + 2 ** -30,
    displayCopy: 1,
    repeat: [1, 1 + 2 ** -30, 1, 1 + 2 ** -30],
  });
  console.log(
    JSON.stringify({ case: "Q03/Q21", engine, clean, wrong, seam, narrowing }),
  );
}

async function clockChecks(page, origin, engine) {
  await page.goto(`${origin}/host`);
  assert.equal((await loadControl(page)).sha256, hash);
  const traces = await readClockTraces(page);
  const {
    denseSteps,
    sparseSteps,
    longSteps,
    staticFirst,
    paused,
    otherAfterPause,
    max,
    overflow,
    overflowDiagnostics,
    invalid,
    steps,
  } = traces;
  const ticks = (observed) => observed.map((step) => step.sample.ticks);
  assert.deepEqual(ticks(denseSteps), [0, 500, 500, 1000, 2000, 33500]);
  assert.deepEqual(ticks(sparseSteps), [0, 1000, 2000, 33500]);
  assert.deepEqual(ticks(longSteps), ticks(denseSteps));
  assert.deepEqual(
    denseSteps.map(({ faces }) => faces),
    [3, 24, 24, 24, 3, 24],
  );
  assert.equal(denseSteps[0].path, denseSteps[4].path, "cycle endpoint");
  assert.equal(
    denseSteps[1].path,
    denseSteps[2].path,
    "duplicate clock sample",
  );
  assert.deepEqual(
    sparseSteps.map(({ path }) => path),
    [0, 3, 4, 5].map((i) => denseSteps[i].path),
  );
  assert.notEqual(longSteps[3].path, denseSteps[3].path);
  assert.deepEqual(
    denseSteps.map(({ commits }) => commits),
    [1, 2, 3, 4, 5, 6],
  );
  assert.ok(denseSteps.concat(longSteps).every(({ frames }) => frames === 1));
  assert.equal(paused.frames, 0);
  assert.equal(otherAfterPause.frames, 1);
  assert.equal(staticFirst.faces, 3);
  assert.equal(staticFirst.frames, 0);
  assert.deepEqual(ticks(steps), [0, 1]);
  assert.deepEqual(max.sample, {
    kind: "timed",
    duration: 3,
    ticks: Number.MAX_SAFE_INTEGER,
  });
  assert.equal(max.faces, 24);
  for (const { after, diagnostics } of [
    { after: overflow, diagnostics: overflowDiagnostics },
    ...invalid,
  ]) {
    assert.deepEqual(diagnostics, [["host", "clock"]]);
    assert.equal(after.faces, 0);
    assert.equal(after.frames, 0);
    assert.equal(after.samples, after.commits);
  }
  assert.equal(overflow.samples, max.samples);
  assert.equal(overflow.commits, max.commits);
  assert.ok(invalid.every(({ after }) => after.samples === 1));
  console.log(JSON.stringify({ case: "Q06/Q07/Q09", engine, ...traces }));
}

async function lifecycleCycles(page, origin, engine) {
  await page.goto(`${origin}/host`);
  assert.equal((await loadControl(page)).sha256, hash);
  const cycles = await page.evaluate(async () => {
    const rows = [];
    const settle = async () => {
      for (let turn = 0; turn < 12; turn++) await Promise.resolve();
    };
    const check = (condition, message) => {
      if (!condition) throw new Error(message);
    };
    for (let cycle = 0; cycle < 1000; cycle++) {
      const slot = document.createElement("div");
      slot.style.cssText = "width:48px;height:48px";
      document.body.append(slot);
      const kind = ["delay", "late", "committed"][cycle % 3];
      const scenario = svgControl.create(
        slot,
        { h: 0.5, g: 0.75, curve: "Linear", duration: 1_500_000 },
        48,
        48,
        0.9,
        kind === "delay" ? 100 : 0,
      );
      const counts = () => ({
        ...scenario.outstanding(),
        timers: scenario.timers.size,
        mounts: slot.querySelectorAll("[data-loadometry-svg]").length,
      });
      const before = counts();
      const id = { cycle };
      let releaseLate;
      let obligations = 0;
      let releases = 0;
      if (kind === "late") {
        scenario.hooks.initialize = (resources) => {
          obligations++;
          return resources.acquireAsync(
            "late",
            () =>
              new Promise((resolve) => {
                releaseLate = () => resolve(id);
              }),
            (value) => {
              check(value === id, `Original late resource ${cycle}`);
              releases++;
              obligations--;
            },
          );
        };
      }
      const first = scenario.host.show();
      check(scenario.host.show() === first, `Duplicate show ${cycle}`);
      const stale = [...scenario.timers][0];
      let current = first;
      if (stale && cycle % 2 === 0) {
        current = scenario.host.replace();
        scenario.setTime(120);
        stale();
        check(
          scenario.events.length === 0 && scenario.timers.size === 1,
          `Superseded delay ${cycle}`,
        );
      }
      if (kind === "committed") {
        await settle();
        scenario.fire(10);
        check(counts().mounts === 1, `Initial SVG ${cycle}`);
      }
      const active = counts();
      if (cycle % 2) scenario.host.destroy();
      else current.withdraw();
      current.withdraw();
      first.withdraw();
      scenario.host.destroy();
      scenario.host.destroy();
      const retired = counts();
      const pendingAtRetirement = obligations;
      scenario.setTime(150);
      stale?.();
      releaseLate?.();
      await settle();
      const settled = counts();
      const zero = (record) =>
        Object.values(record).every(
          (value) =>
            value === 0 || (Array.isArray(value) && value.length === 0),
        );
      check(
        zero(before) && zero(retired) && zero(settled),
        `Owned counts ${cycle}`,
      );
      check(
        obligations === 0 &&
          releases === pendingAtRetirement &&
          pendingAtRetirement === (kind === "late" ? 1 : 0),
        `Settlements ${cycle}`,
      );
      check(
        !first.diagnostics().length && !current.diagnostics().length,
        `Diagnostics ${cycle}`,
      );
      const acquired = scenario.events
        .filter((event) => event.startsWith("acquire:"))
        .map((event) => event.slice(8))
        .sort();
      const released = scenario.events
        .filter((event) => event.startsWith("release:"))
        .map((event) => event.slice(8))
        .sort();
      check(
        acquired.join() === released.join(),
        `Original acquisition release ${cycle}`,
      );
      check(
        scenario.commits.length === (kind === "committed" ? 1 : 0),
        `No retired commit ${cycle}`,
      );
      rows.push({
        cycle,
        kind,
        before,
        active,
        retired,
        settled,
        pendingAtRetirement,
        releases,
        acquired,
        released,
        commits: scenario.commits.length,
      });
      slot.remove();
    }
    return rows;
  });
  for (const entry of cycles)
    console.log(JSON.stringify({ case: "Q14", engine, ...entry }));
}

if (capture) await mkdir(capture, { recursive: true });
const server = await startServer();
try {
  const selected = process.argv.slice(2);
  for (const engine of selected.length ? selected : Object.keys(drivers)) {
    assert.ok(Object.hasOwn(drivers, engine), engine);
    const executablePath = {
      chromium: process.env.CHROMIUM_PATH,
      webkit: process.env.WEBKIT_PATH,
    }[engine];
    const browser = await drivers[engine].launch({ executablePath });
    try {
      console.log(JSON.stringify({ engine, version: browser.version() }));
      for (const dpr of [1, 2]) {
        const page = await browser.newPage({
          viewport: { width: 1200, height: 900 },
          deviceScaleFactor: dpr,
          reducedMotion: "reduce",
        });
        await inspectable(page);
        await layoutAndAccessibility(page, server.origin, engine, dpr);
        await page.close();
      }
      const page = await browser.newPage({
        viewport: { width: 1200, height: 900 },
        reducedMotion: "no-preference",
      });
      await inspectable(page);
      await peerIsolation(page, server.origin, engine);
      await topologyChecks(page, server.origin, engine);
      await clockChecks(page, server.origin, engine);
      await lifecycleCycles(page, server.origin, engine);
    } finally {
      await browser.close();
    }
  }
} finally {
  await server.close();
}
