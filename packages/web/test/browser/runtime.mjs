import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium, firefox, webkit } from "playwright";
import { bind } from "../../dist/experiments/wasm.js";
import { bindBlock } from "../../dist/src/runtime-wasm.js";
import { ordinaryWasm, runtimeWasm, startServer } from "./server.mjs";

async function verifyBlockBinding() {
  const load = async (path) =>
    (await WebAssembly.instantiate(await readFile(path))).instance;
  const baseline = bind(await load(ordinaryWasm)).evaluate;
  const candidate = bindBlock(await load(runtimeWasm));
  for (const duration of [1, 1_500_000, 4_294_967_000]) {
    const samples = [
      { kind: "direct", phase: 0 },
      ...[
        0,
        duration - 1,
        duration,
        duration + 1,
        2 * duration,
        Number.MAX_SAFE_INTEGER,
      ].map((ticks) => ({ kind: "timed", duration, ticks })),
    ];
    for (const curve of ["Linear", "EaseInOutSine"]) {
      for (const [h, g] of [
        [0.5, 0.75],
        [1 / 1024, 4],
        [1, 0],
      ]) {
        const motion = { h, g, duration, curve };
        for (const sample of samples)
          assert.deepEqual(candidate(motion, sample), baseline(motion, sample));
      }
    }
  }
  console.log(
    "D1 Block binding matched ordinary Wasm in 126 exact comparisons",
  );
}

const slot = (page, preset) => page.locator(`#${preset} .slot`);
const button = (page, preset, name) =>
  page.locator(`#${preset}`).getByRole("button", { name, exact: true });
const waitForMount = (page, preset, state = "attached") =>
  slot(page, preset).locator(":scope > *").waitFor({ state });
const pixels = (page, preset) => slot(page, preset).screenshot();

async function waitForFrames(page) {
  await page.evaluate(
    () =>
      new Promise((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(resolve));
      }),
  );
}

async function exercise(page, origin) {
  const html = await (await page.request.get(`${origin}/runtime`)).text();
  assert.equal(html.match(/<script\b/gi)?.length, 1);
  assert.ok(html.indexOf("<script>") < html.indexOf("<body>"));
  for (const path of [
    "/dist/private/runtime.js",
    "/dist/src/browser-loader.js",
    "/dist/src/loader.js",
    "/dist/src/orbit-surface.js",
    "/dist/src/runtime-wasm.js",
    "/dist/test/browser/runtime-bootstrap.js",
  ]) {
    assert.equal((await page.request.get(origin + path)).status(), 404, path);
  }
  await page.route("**/dist/test/browser/runtime-demo.js", async (route) => {
    const response = await route.fetch();
    const app = await response.text();
    const entry = "export function run(createLoader) {";
    assert.ok(app.includes(entry));
    await route.fulfill({
      response,
      body: app.replace(
        entry,
        `${entry}
        const container = document.querySelector("#block .slot");
        const options = { container, config: { preset: "block" } };
        const first = createLoader(options);
        if (container.childElementCount !== 0)
          throw new Error("createLoader mounted before show");
        try {
          createLoader({ container, config: { preset: "orbit" } });
          throw new Error("duplicate slot was accepted");
        } catch (error) {
          if (error.code !== "invalid-container") throw error;
        }
        first.destroy();
        globalThis.lateAttributeWrites = 0;
        globalThis.lateBindingReads = 0;
        Element.prototype.setAttribute = () => globalThis.lateAttributeWrites++;
        for (const [prototype, name] of [
          [WebAssembly.Instance.prototype, "exports"],
          [WebAssembly.Memory.prototype, "buffer"],
          [DataView.prototype, "getFloat64"],
        ]) {
          Object.defineProperty(prototype, name, {
            configurable: true,
            get() {
              globalThis.lateBindingReads++;
              throw new Error("Late binding method was used: " + name);
            },
          });
        }
      `,
      ),
    });
  });
  await page.route("**/wasm/runtime.wasm", (route) => route.abort());
  const failure = page.waitForEvent("requestfailed", {
    predicate: (request) => request.url().endsWith("/wasm/runtime.wasm"),
  });
  await page.goto(`${origin}/runtime`);
  await failure;
  await waitForFrames(page);
  for (const preset of ["block", "orbit"]) {
    assert.equal(await slot(page, preset).locator(":scope > *").count(), 0);
  }
  await page.unroute("**/wasm/runtime.wasm");
  await button(page, "block", "Show").click();
  await button(page, "orbit", "Show").click();
  for (const preset of ["block", "orbit"]) {
    await waitForMount(page, preset);
    const owned = slot(page, preset).locator(":scope > *");
    assert.equal(await owned.count(), 1);
    assert.equal(await owned.getAttribute("aria-hidden"), "true");
    assert.equal(await owned.evaluate((mount) => mount.shadowRoot), null);
    const a = await pixels(page, preset);
    await page.waitForTimeout(150);
    assert.notDeepEqual(await pixels(page, preset), a, `${preset} animates`);
  }

  await button(page, "block", "Hide").evaluate((control) => {
    control.click();
    if (document.querySelector("#block .slot").childElementCount !== 0)
      throw new Error("hide did not withdraw synchronously");
  });
  assert.equal(await slot(page, "orbit").locator(":scope > *").count(), 1);
  await button(page, "block", "Show").click();
  await waitForMount(page, "block");
  await button(page, "orbit", "Pause").click();
  await waitForFrames(page);
  const paused = await pixels(page, "orbit");
  await page.waitForTimeout(120);
  assert.deepEqual(
    await pixels(page, "orbit"),
    paused,
    "paused pose is stable",
  );
  await button(page, "orbit", "Resume").click();
  await page.waitForTimeout(150);
  assert.notDeepEqual(await pixels(page, "orbit"), paused, "resume progresses");

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.waitForFunction(() =>
    document.getElementById("motion").textContent.startsWith("Reduced motion"),
  );
  await waitForFrames(page);
  for (const preset of ["block", "orbit"]) {
    const defaults = await pixels(page, preset);
    await page.waitForTimeout(100);
    assert.deepEqual(
      await pixels(page, preset),
      defaults,
      `${preset} stays static`,
    );
    await page.locator(`#${preset} select`).selectOption("custom");
    await waitForMount(page, preset);
    assert.notDeepEqual(
      await pixels(page, preset),
      defaults,
      "custom shape changes",
    );
    assert.equal(
      JSON.parse(await page.locator(`#${preset} pre`).textContent()).version,
      1,
    );
    await button(page, preset, "Destroy").click();
    await waitForMount(page, preset, "detached");
    await button(page, preset, "Remount").click();
    await waitForMount(page, preset);
  }

  assert.deepEqual(
    await page.evaluate(() => [
      globalThis.lateAttributeWrites,
      globalThis.lateBindingReads,
    ]),
    [0, 0],
  );

  const desktop = await slot(page, "orbit").boundingBox();
  await page.setViewportSize({ width: 360, height: 800 });
  await waitForFrames(page);
  const mobile = await slot(page, "orbit").boundingBox();
  assert.ok(mobile.width > 200 && mobile.width < desktop.width);
  assert.ok(mobile.height > 100 && mobile.height < desktop.height);
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth),
    360,
  );
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await waitForFrames(page);
  const a = await pixels(page, "orbit");
  await page.waitForTimeout(160);
  assert.notDeepEqual(await pixels(page, "orbit"), a, "motion returns");
}

await verifyBlockBinding();
const server = await startServer();
try {
  for (const engine of [chromium, firefox, webkit]) {
    const executablePath =
      engine === chromium ? process.env.CHROMIUM_PATH : undefined;
    const browser = await engine.launch({ executablePath });
    try {
      const page = await browser.newPage({
        viewport: { width: 1200, height: 900 },
        reducedMotion: "no-preference",
      });
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await exercise(page, server.origin);
      assert.deepEqual(errors, []);
      console.log(`D1 runtime example passed in ${engine.name()}`);
    } finally {
      await browser.close();
    }
  }
} finally {
  await server.close();
}
