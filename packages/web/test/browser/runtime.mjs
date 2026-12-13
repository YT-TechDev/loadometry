import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { chromium, firefox, webkit } from "playwright";
import { bind } from "../../dist/experiments/wasm.js";
import {
  bindBlock,
  bindOrbit,
  bindTrack,
  wasmReaders,
} from "../../dist/src/runtime-wasm.js";
import { verifyAppearanceHost } from "./appearance-host.mjs";
import { verifyCameraHost } from "./camera-host.mjs";
import { verifyCameraTransitionBinding } from "./camera-transition.mjs";
import { captureCatalog, exerciseCatalog } from "./catalog-runtime.mjs";
import { ordinaryWasm, runtimeWasm, startServer } from "./server.mjs";

const readers = wasmReaders(WebAssembly);

async function verifyBlockBinding() {
  const load = async (path) =>
    (await WebAssembly.instantiate(await readFile(path))).instance;
  const baseline = bind(await load(ordinaryWasm)).evaluate;
  const candidate = bindBlock(await load(runtimeWasm), readers);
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

async function verifyOrbitBinding() {
  const { instance } = await WebAssembly.instantiate(
    await readFile(runtimeWasm),
  );
  const evaluate = bindOrbit(instance, readers);
  const hash = createHash("sha256");
  for (const [count, radius, size] of [
    [1, 0.25, 0.125],
    [6, 1, 0.5 - Number.EPSILON],
    [8, 1.5, 0.25],
    [32, 3, 0.25],
  ]) {
    for (const duration of [1, 997, 1_500_000, 4_294_967_000]) {
      for (const ticks of [
        0,
        duration - 1,
        duration,
        duration + 1,
        2 * duration,
        2 ** 52 + 1,
        Number.MAX_SAFE_INTEGER,
      ]) {
        const result = evaluate(
          { count, radius, size },
          { kind: "timed", ticks, duration },
        );
        assert.equal(result.status, "success");
        const coordinates = Buffer.alloc(count * 24);
        result.frame.flat().forEach((value, index) => {
          coordinates.writeDoubleLE(value, index * 8);
        });
        hash.update(coordinates);
      }
    }
  }
  // Little-endian outputs of orbit_timed from the fixed D1 main (8fbf943),
  // rebuilt with the locked Rust 1.88.0 Wasm release profile.
  assert.equal(
    hash.digest("hex"),
    "557d687636ef7b9eb7fcff0eeb2b0590474c9cd69036d9e28d700cd8f1cfc4ea",
  );
  console.log("D2 Orbit binding matched fixed D1 Wasm in 112 exact samples");
}

async function verifyTrackBinding() {
  const { instance } = await WebAssembly.instantiate(
    await readFile(runtimeWasm),
  );
  const advance = bindTrack(instance, readers);
  const scale = 2n ** 52n;
  const limit = Number.MAX_SAFE_INTEGER;
  for (const [raw, ticks, cycleUs, velocity, expected] of [
    [0n, limit, 8_589_934_000, -25_000_000_000_000n, 870_812_661_563_354n],
    [scale - 1n, limit, 4_294_967_000, 10_000_000_000n, 2_348_380_915_507_199n],
    [scale / 4n, 400, 8000, 25_000_000_000_000n, scale / 2n],
    [scale / 2n, 1999, 2000, 1_000_000_000_000n, (999n * scale) / 2000n],
    [scale / 2n, 2000, 2000, 1_000_000_000_000n, scale / 2n],
  ]) {
    assert.equal(advance(raw, ticks, cycleUs, velocity), expected);
  }
  assert.throws(() => advance(scale, 0, 2000, 1_000_000_000_000n));
  assert.throws(() => advance(0n, limit + 1, 2000, 1_000_000_000_000n));
  console.log("D2 Wasm track binding passed exact signed reduction controls");
}

const slot = (page, preset) => page.locator(`#${preset} .slot`);
const button = (page, preset, name) =>
  page.locator(`#${preset}`).getByRole("button", { name, exact: true });
const waitForMount = (page, preset, state = "attached") =>
  slot(page, preset).locator(":scope > *").waitFor({ state });
const pixels = async (page, preset) =>
  createHash("sha256")
    .update(await slot(page, preset).screenshot())
    .digest("hex");

async function waitForFrames(page) {
  await page.evaluate(
    () =>
      new Promise((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(resolve));
      }),
  );
}

async function renderedDelta(page, before, after) {
  return page.evaluate(
    async (captures) => {
      const decode = async (capture) => {
        const blob = await (
          await fetch(`data:image/png;base64,${capture}`)
        ).blob();
        const bitmap = await createImageBitmap(blob);
        const canvas = document.createElement("canvas");
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        const context = canvas.getContext("2d");
        context.drawImage(bitmap, 0, 0);
        bitmap.close();
        return {
          width: canvas.width,
          height: canvas.height,
          pixels: context.getImageData(0, 0, canvas.width, canvas.height).data,
        };
      };
      const [a, b] = await Promise.all(captures.map(decode));
      if (a.width !== b.width || a.height !== b.height) return 255;
      let largest = 0;
      for (let i = 0; i < a.pixels.length; i++)
        largest = Math.max(largest, Math.abs(a.pixels[i] - b.pixels[i]));
      return largest;
    },
    [before.toString("base64"), after.toString("base64")],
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
        const fixtureFactory = createLoader;
        globalThis.runtimeFixture = new Map();
        createLoader = (options) => {
          const instance = fixtureFactory(options);
          globalThis.runtimeFixture.set(options.container.closest("section").id, instance);
          return instance;
        };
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
    await page.locator(`#${preset} [name=example]`).selectOption("default");
    await waitForMount(page, preset);
    await waitForFrames(page);
    const defaults = await pixels(page, preset);
    await page.waitForTimeout(100);
    assert.deepEqual(
      await pixels(page, preset),
      defaults,
      `${preset} stays static`,
    );
    await page.locator(`#${preset} [name=example]`).selectOption("custom");
    await waitForMount(page, preset);
    await waitForFrames(page);
    assert.notDeepEqual(
      await pixels(page, preset),
      defaults,
      "custom shape changes",
    );
    assert.equal(
      await page.evaluate(
        (id) => globalThis.runtimeFixture.get(id).getConfig().version,
        preset,
      ),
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

async function exerciseComposition(page) {
  await page.setViewportSize({ width: 1200, height: 900 });
  const panel = page.locator("#orbit");
  const field = (name) => panel.locator(`[name=${name}]`);
  const config = () =>
    page.evaluate(() => globalThis.runtimeFixture.get("orbit").getConfig());
  const status = panel.getByRole("status");
  // The slot is transparent. Give it a uniform backdrop for comparisons when
  // interacting with inputs scrolls the page to a different subpixel offset.
  await page.addStyleTag({
    content:
      "#orbit .stage { background: #171a22 } #orbit .slot { outline: none }",
  });
  await panel
    .locator("summary")
    .filter({ hasText: "Configuration JSON" })
    .click();
  await button(page, "orbit", "Pause").click();
  await field("previewSize").selectOption("160");

  const input = {
    preset: "orbit",
    object: { count: 1, durationMs: 2000, phase: 0.125 },
    camera: {
      yawDeg: 13,
      pitchDeg: 32,
      rollDeg: 21,
      motion: { type: "orbit", axis: [1, 0, 0], durationMs: 5000 },
    },
  };
  await field("configJson").fill(JSON.stringify(input));
  await button(page, "orbit", "Import JSON").evaluate((control) => {
    const slot = document.querySelector("#orbit .slot");
    if (slot.childElementCount !== 1)
      throw new Error("Import fixture expected an existing surface");
    control.click();
    if (slot.childElementCount !== 0)
      throw new Error("Structural import did not withdraw the old surface");
  });
  await waitForMount(page, "orbit");
  assert.match(await status.textContent(), /imported/i);
  assert.equal(
    await page.evaluate(
      () => globalThis.runtimeFixture.get("orbit").getState().paused,
    ),
    true,
  );

  const initialConfig = await config();
  assert.equal(initialConfig.object.durationMs, 2000);
  assert.equal(initialConfig.camera.motion.durationMs, 5000);
  const initial = await pixels(page, "orbit");
  await field("cameraPhase").fill("0.25");
  await waitForFrames(page);
  const cameraOnly = await config();
  const turned = await pixels(page, "orbit");
  assert.deepEqual(
    cameraOnly.object,
    initialConfig.object,
    "camera control leaves object settings alone",
  );
  assert.equal(cameraOnly.camera.motion.phase, 0.25);
  assert.notDeepEqual(turned, initial, "camera alone changes the projection");

  await field("objectPhase").fill("0.25");
  await waitForFrames(page);
  const objectOnly = await config();
  const moved = await pixels(page, "orbit");
  assert.deepEqual(
    objectOnly.camera,
    cameraOnly.camera,
    "object control leaves camera settings alone",
  );
  assert.equal(objectOnly.object.phase, 0.25);
  assert.notDeepEqual(moved, turned, "object traverses while camera is held");

  await field("speed").fill("2");
  await field("direction").selectOption("reverse");
  await button(page, "orbit", "Reset").click();
  await waitForFrames(page);
  assert.deepEqual((await config()).playback, {
    speed: 2,
    direction: "reverse",
  });
  assert.deepEqual(
    await pixels(page, "orbit"),
    moved,
    "reset keeps configured phases and pause",
  );

  const beforeInvalid = await config();
  const previousMount = await slot(page, "orbit")
    .locator(":scope > *")
    .elementHandle();
  const beforeImage = await slot(page, "orbit").screenshot();
  await field("configJson").evaluate(
    (input, value) => {
      input.value = value;
    },
    JSON.stringify({
      ...objectOnly,
      camera: { motion: { type: "swing", loop: "repeat" } },
    }),
  );
  await button(page, "orbit", "Import JSON").evaluate((control) =>
    control.click(),
  );
  assert.match(await status.textContent(), /unsupported-config/);
  assert.deepEqual(await config(), beforeInvalid);
  assert.equal(
    await previousMount.evaluate((mount) => mount.isConnected),
    true,
  );
  const afterImage = await slot(page, "orbit").screenshot();
  assert.ok(
    (await renderedDelta(page, beforeImage, afterImage)) <= 1,
    "invalid import leaves the complete visual",
  );
  await button(page, "orbit", "Export JSON").click();
  assert.deepEqual(
    JSON.parse(await field("configJson").inputValue()),
    await config(),
  );
  assert.deepEqual((await config()).camera, cameraOnly.camera);

  for (const preset of ["block", "orbit"]) {
    const size = page.locator(`#${preset} [name=previewSize]`);
    for (const extent of [24, 48, 96, 160]) {
      await size.selectOption(String(extent));
      await waitForFrames(page);
      const box = await slot(page, preset).boundingBox();
      assert.equal(box.width, extent);
      assert.equal(box.height, extent);
      assert.equal(await slot(page, preset).locator(":scope > *").count(), 1);
    }
  }
}

await verifyBlockBinding();
await verifyOrbitBinding();
await verifyTrackBinding();
await verifyCameraTransitionBinding(runtimeWasm);
await verifyCameraHost(runtimeWasm);
await verifyAppearanceHost(runtimeWasm);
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
      await exerciseComposition(page);
      assert.deepEqual(errors, []);
      console.log(
        `D1 lifecycle and D2 motion playground passed in ${engine.name()}`,
      );
      await page.close();
      const catalog = await browser.newPage({
        viewport: { width: 1200, height: 900 },
        reducedMotion: "no-preference",
      });
      const catalogErrors = [];
      catalog.on("pageerror", (error) => catalogErrors.push(error.message));
      await exerciseCatalog(catalog, server.origin);
      assert.deepEqual(catalogErrors, []);
      console.log(
        `D3 catalog runtime and playground passed in ${engine.name()}`,
      );
      const captureDirectory = process.env.LOADOMETRY_D3_CAPTURE_DIR;
      if (engine === chromium && captureDirectory) {
        const pristine = await browser.newPage({
          viewport: { width: 1280, height: 900 },
          deviceScaleFactor: 1,
          reducedMotion: "no-preference",
        });
        await captureCatalog(pristine, server.origin, captureDirectory);
        await pristine.close();
      }
    } finally {
      await browser.close();
    }
  }
} finally {
  await server.close();
}
