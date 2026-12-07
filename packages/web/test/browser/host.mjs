import assert from "node:assert/strict";

const marker = "[data-loadometry-stub]";
const waitMarker = (page, predicate, selector = marker) =>
  page.waitForFunction(predicate, selector, { polling: 50 });

export async function exercise(page) {
  const browser = await page.evaluate(async () => {
    const [{ Host }, { browserPlatform }, { stubSurfaces }, { bind, compile }] =
      await Promise.all([
        import("/dist/src/host.js"),
        import("/dist/src/browser.js"),
        import("/dist/test/browser/stub.js"),
        import("/dist/experiments/wasm.js"),
      ]);
    const blob = await compile("/wasm/ordinary.wasm");
    const { evaluate } = bind(await WebAssembly.instantiate(blob.module));
    document.body.innerHTML = `
      <button aria-label="Search" type="button">Search<span id="slot" style="display:block;box-sizing:content-box;width:160.5px;height:48.25px;padding:10px;border:2px solid;writing-mode:vertical-rl;transform:scale(.9)"></span></button>
      <input aria-label="Result filter"><p role="status">Waiting</p>
      <div id="second" style="width:48px;height:48px"></div>`;
    const slot = document.querySelector("#slot");
    const second = document.querySelector("#second");
    const input = document.querySelector("input");
    input.focus();
    const motion = {
      h: 0.5,
      g: 0.75,
      curve: "EaseInOutSine",
      duration: 1_500_000,
    };
    const init = async () => ({
      evaluate,
      prepare: (pose, context, sample) =>
        JSON.stringify({ context, sample, first: pose[0] }),
    });
    const host = new Host(
      browserPlatform(slot, stubSurfaces(slot)),
      init,
      motion,
    );
    const spare = new Host(
      browserPlatform(second, stubSurfaces(second)),
      init,
      motion,
    );
    const originalStyle = slot.getAttribute("style");
    const originalRect = slot.getBoundingClientRect().toJSON();
    const request = host.show();
    const other = spare.show();
    globalThis.fixture = {
      host,
      spare,
      request,
      other,
      originalStyle,
      originalRect,
    };
    return {
      userAgent: navigator.userAgent,
      sha256: blob.sha256,
      bytes: blob.bytes,
      dpr: devicePixelRatio,
    };
  });
  console.log(JSON.stringify(browser));
  await waitMarker(
    page,
    (selector) => document.querySelectorAll(selector).length === 2,
  );
  let observed = await page.evaluate((selector) => {
    const root = document.querySelector(`#slot ${selector}`);
    const slot = document.querySelector("#slot");
    const input = document.querySelector("input");
    const data = JSON.parse(root.dataset.loadometryStub);
    const button = document.querySelector("button");
    return {
      width: data.context.width,
      height: data.context.height,
      sample: data.sample.kind,
      h: data.first.halfEdge,
      sign: data.first.sign,
      hidden: root.getAttribute("aria-hidden"),
      inert: root.inert,
      tabIndex: root.tabIndex,
      pointerEvents: getComputedStyle(root).pointerEvents,
      sameStyle: slot.getAttribute("style") === fixture.originalStyle,
      sameRect:
        JSON.stringify(slot.getBoundingClientRect()) ===
        JSON.stringify(fixture.originalRect),
      sameFocus: document.activeElement === input,
      name: button.getAttribute("aria-label"),
      text: button.textContent,
      status: document.querySelector("[role=status]").textContent,
    };
  }, marker);
  assert.deepEqual(observed, {
    width: 160.5,
    height: 48.25,
    sample: "timed",
    h: 0.5,
    sign: "---",
    hidden: "true",
    inert: true,
    tabIndex: -1,
    pointerEvents: "none",
    sameStyle: true,
    sameRect: true,
    sameFocus: true,
    name: "Search",
    text: "Search",
    status: "Waiting",
  });
  console.log(
    "PASS host attachment, physical fractional content box, focus, caller DOM and decorative attributes",
  );

  await page.emulateMedia({ reducedMotion: "reduce" });
  await waitMarker(page, (selector) => {
    const root = document.querySelector(`#slot ${selector}`);
    return (
      root && JSON.parse(root.dataset.loadometryStub).sample.kind === "direct"
    );
  });
  await page.locator("#slot").evaluate((slot) => {
    slot.style.width = "48.25px";
  });
  await waitMarker(page, (selector) => {
    const root = document.querySelector(`#slot ${selector}`);
    return (
      root && JSON.parse(root.dataset.loadometryStub).context.width === 48.25
    );
  });
  await page.locator("#slot").evaluate((slot) => {
    slot.style.display = "none";
  });
  await waitMarker(
    page,
    (selector) => !document.querySelector(`#slot ${selector}`),
  );
  await page.locator("#slot").evaluate((slot) => {
    slot.style.display = "block";
  });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await waitMarker(page, (selector) => {
    const root = document.querySelector(`#slot ${selector}`);
    if (!root) return false;
    const { context, sample } = JSON.parse(root.dataset.loadometryStub);
    return (
      context.width === 48.25 && sample.kind === "timed" && sample.ticks > 0
    );
  });
  console.log(
    "PASS native ResizeObserver, display:none, matchMedia reduction and elapsed restoration",
  );

  const otherTab = await page.context().newPage();
  await otherTab.bringToFront();
  const nativeHidden = await page.evaluate(
    () => document.visibilityState === "hidden",
  );
  if (nativeHidden) {
    await waitMarker(page, (selector) => !document.querySelector(selector));
  }
  await otherTab.close();
  await page.bringToFront();
  if (nativeHidden) {
    await waitMarker(
      page,
      (selector) => document.querySelectorAll(selector).length === 2,
    );
    console.log("PASS native tab visibility transition");
  } else {
    observed = await page.evaluate((selector) => {
      Object.defineProperty(document, "visibilityState", {
        configurable: true,
        value: "hidden",
      });
      document.dispatchEvent(new Event("visibilitychange"));
      const removed = !document.querySelector(selector);
      Reflect.deleteProperty(document, "visibilityState");
      document.dispatchEvent(new Event("visibilitychange"));
      return removed;
    }, marker);
    assert.equal(observed, true);
    await waitMarker(
      page,
      (selector) => document.querySelectorAll(selector).length === 2,
    );
    console.log(
      "PASS browser visibility listener with controlled document state/event; native background transition unavailable",
    );
  }

  const result = await page.evaluate((selector) => {
    const root = document.querySelector(`#slot ${selector}`);
    const peer = document.querySelector(`#second ${selector}`);
    fixture.request.withdraw();
    document.querySelector("[role=status]").textContent = "Done";
    const immediate = !root.isConnected && peer.isConnected;
    peer.remove();
    fixture.spare.theme("check lost root");
    fixture.spare.destroy();
    fixture.host.destroy();
    return {
      immediate,
      status: document.querySelector("[role=status]").textContent,
      lost: fixture.other.diagnostics().map((diagnostic) => diagnostic.stage),
      remaining: document.querySelectorAll(selector).length,
    };
  }, marker);
  assert.deepEqual(result, {
    immediate: true,
    status: "Done",
    lost: ["ownership"],
    remaining: 0,
  });
  console.log(
    "PASS same-turn withdrawal, independent app result, sibling ownership and terminal root loss",
  );
}
