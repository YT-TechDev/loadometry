import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";

const presets = ["block", "orbit", "helix", "crystal", "wave", "particle"];
const catalogPresets = presets.slice(2);
const sizes = [24, 48, 96, 160];
const geometryEdits = {
  helix: ["turns", 1.5],
  crystal: ["pulse", 0.32],
  wave: ["amplitude", 0.75],
  particle: ["seed", 18442],
};
const cameraPaths = [
  { type: "fixed" },
  ...["left", "right", "up", "down", "diagonalRight", "diagonalLeft"].map(
    (type) => ({ type, phase: 0.25 }),
  ),
  { type: "swing", phase: 0.25 },
  { type: "orbit", axis: [1, -0.5, 0.25], angleDeg: 95, phase: 0.25 },
];

const comparison = (page, preset) =>
  page.locator(`.catalog-card:has([data-preset="${preset}"]) .catalog-slot`);
const slot = (page, preset) => page.locator(`#${preset} .slot`);
const drawing = (slot, preset) =>
  slot.locator(`:scope > [data-loadometry-catalog="${preset}"]`);
const button = (panel, name) =>
  panel.getByRole("button", { name, exact: true });
const field = (panel, name) => panel.locator(`[name="${name}"]`);

async function afterFrames(page) {
  await page.evaluate(
    () =>
      new Promise((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(resolve));
      }),
  );
}

async function observeCatalog(page, origin) {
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
        globalThis.catalogFactory = createLoader;
        globalThis.catalogEditors = new Map();
        const factory = createLoader;
        createLoader = (options) => {
          const handle = factory(options);
          const panel = options.container.closest("section.panel");
          if (panel) globalThis.catalogEditors.set(panel.id, handle);
          return handle;
        };
        globalThis.catalogLateReads = 0;
        const originalSetAttribute = Element.prototype.setAttribute;
        Element.prototype.setAttribute = function (key, value) {
          if (this.namespaceURI === "http://www.w3.org/2000/svg" ||
              key.startsWith("data-loadometry-") || key === "inert") {
            globalThis.catalogLateReads++;
            throw new Error("Unexpected late surface attribute write");
          }
          return originalSetAttribute.call(this, key, value);
        };
        for (const [prototype, key] of [
          [WebAssembly.Instance.prototype, "exports"],
          [WebAssembly.Memory.prototype, "buffer"],
          [DataView.prototype, "getFloat64"],
        ]) {
          Object.defineProperty(prototype, key, {
            configurable: true,
            get() {
              globalThis.catalogLateReads++;
              throw new Error("Unexpected late Wasm read: " + key);
            },
          });
        }
        `,
      ),
    });
  });
  for (const file of ["catalog.js", "catalog-surface.js"]) {
    assert.equal(
      (await page.request.get(`${origin}/dist/src/${file}`)).status(),
      404,
      file,
    );
  }
  await page.goto(`${origin}/runtime`);
  for (const preset of presets) {
    await comparison(page, preset).locator(":scope > *").waitFor();
  }
  await page.addStyleTag({
    content:
      ".stage { background: #171a22 } .slot { outline: none !important }",
  });
}

async function exerciseEditor(page, preset) {
  const panel = page.locator(`#${preset}`);
  const preview = slot(page, preset);
  const surface = drawing(preview, preset);
  const image = () => preview.screenshot();
  const config = () =>
    page.evaluate(
      (id) => globalThis.catalogEditors.get(id).getConfig(),
      preset,
    );
  const configure = (input) =>
    page.evaluate((input) => {
      globalThis.catalogEditors.get(input.preset).configure(input);
    }, input);

  await page.locator(`.catalog button[data-preset="${preset}"]`).click();
  await surface.waitFor();
  assert.equal(await surface.getAttribute("aria-hidden"), "true");
  assert.equal(await surface.evaluate((mount) => mount.inert), true);
  assert.equal(await surface.evaluate((mount) => mount.shadowRoot), null);
  await button(panel, "Pause").click();
  const [geometryField, value] = geometryEdits[preset];
  await field(panel, geometryField).fill(String(value));
  assert.equal((await config()).object[geometryField], value);
  await field(panel, "example").selectOption("default");
  for (const extent of sizes) {
    await field(panel, "previewSize").selectOption(String(extent));
    await afterFrames(page);
    const box = await preview.boundingBox();
    assert.equal(box.width, extent);
    assert.equal(box.height, extent);
    assert.equal(await surface.count(), 1);
  }

  const admitted = await config();
  assert.equal(admitted.version, 1);
  const base = {
    ...admitted,
    object: { ...admitted.object, durationMs: 1900, phase: 0 },
    camera: {
      yawDeg: 14,
      pitchDeg: 28,
      rollDeg: 17,
      zoom: 0.91,
      motion: { type: "fixed" },
    },
  };
  const originalMount = await surface.elementHandle();
  await configure(base);
  await afterFrames(page);
  const initial = await image();
  for (const motion of cameraPaths) {
    const next = {
      ...base,
      camera: { ...base.camera, motion },
    };
    await configure(next);
    await afterFrames(page);
    const current = await config();
    assert.deepEqual(current.object, base.object);
    assert.equal(current.camera.motion.type, motion.type);
    assert.equal(
      await originalMount.evaluate((mount) => mount.isConnected),
      true,
      `${preset}: ${motion.type} camera edit retains the surface`,
    );
  }
  const turned = await image();
  assert.notDeepEqual(
    turned,
    initial,
    `${preset}: camera alone changes pixels`,
  );

  const cameraOnly = await config();
  const advanced = {
    ...cameraOnly,
    object: { ...base.object, phase: 0.23 },
  };
  await configure(advanced);
  await afterFrames(page);
  const moved = await image();
  assert.deepEqual((await config()).camera, cameraOnly.camera);
  assert.notDeepEqual(moved, turned, `${preset}: object alone changes pixels`);
  await button(panel, "Reset").evaluate((control) => control.click());
  await afterFrames(page);
  assert.deepEqual(
    await image(),
    moved,
    `${preset}: reset keeps explicit pose`,
  );

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.waitForFunction(() =>
    document.getElementById("motion").textContent.startsWith("Reduced motion"),
  );
  await afterFrames(page);
  const still = await image();
  await configure({ ...advanced, object: { ...advanced.object, phase: 0.6 } });
  await afterFrames(page);
  assert.deepEqual(
    await image(),
    still,
    `${preset}: reduced motion ignores phase`,
  );
  await configure(advanced);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.waitForFunction(() =>
    document.getElementById("motion").textContent.startsWith("Motion enabled"),
  );
  await afterFrames(page);
  assert.deepEqual(await image(), moved, `${preset}: paused pose returns`);

  // Import rejection must be atomic even after both tracks have been edited.
  await panel
    .locator("summary")
    .filter({ hasText: "Configuration JSON" })
    .click();
  const json = field(panel, "configJson");
  await json.fill(
    JSON.stringify({
      ...advanced,
      camera: {
        motion: { type: "swing", loop: "repeat" },
      },
    }),
  );
  await button(panel, "Import JSON").click();
  assert.match(
    await panel.getByRole("status").textContent(),
    /unsupported-config/,
  );
  assert.deepEqual(await config(), advanced);
  assert.equal(
    await originalMount.evaluate((mount) => mount.isConnected),
    true,
  );
  await button(panel, "Export JSON").click();
  assert.deepEqual(JSON.parse(await json.inputValue()), advanced);

  await preview.evaluate((element) => {
    element.style.width = "0px";
    element.style.height = "0px";
  });
  await page.waitForFunction(
    (id) => globalThis.catalogEditors.get(id).getState().status === "suspended",
    preset,
  );
  await field(panel, "previewSize").selectOption("96");
  await page.waitForFunction(
    (id) => globalThis.catalogEditors.get(id).getState().status === "submitted",
    preset,
  );

  if (preset !== "crystal") {
    const replacement = {
      ...advanced,
      object: { ...advanced.object, count: 2 },
    };
    assert.equal(
      await page.evaluate((input) => {
        globalThis.catalogEditors.get(input.preset).configure(input);
        return document.querySelector(`#${input.preset} .slot`)
          .childElementCount;
      }, replacement),
      0,
      `${preset}: count replacement withdraws synchronously`,
    );
    await surface.waitFor();
    assert.equal(
      await originalMount.evaluate((mount) => mount.isConnected),
      false,
    );
    assert.deepEqual(await config(), replacement);
  }

  await button(panel, "Resume").evaluate((control) => control.click());
  const resumed = await image();
  await page.waitForTimeout(120);
  assert.notDeepEqual(await image(), resumed, `${preset}: resume moves pixels`);
}

async function exerciseStaleInitialization(page) {
  // This fixture delays exactly one network response while a different preset
  // acquires the same slot and commits. It never receives private capabilities.
  const { promise: blocked, resolve: onBlocked } = Promise.withResolvers();
  const { promise: release, resolve: releaseBlocked } = Promise.withResolvers();
  const { promise: completed, resolve: onCompleted } = Promise.withResolvers();
  await page.route(
    "**/wasm/runtime.wasm",
    async (route) => {
      try {
        const response = await route.fetch({ timeout: 10_000 });
        onBlocked(response.status());
        await release;
        await route.fulfill({ response });
      } catch (error) {
        onBlocked(error.message);
      } finally {
        onCompleted();
      }
    },
    { times: 1 },
  );

  const preview = page.locator("#catalog-race-slot");
  try {
    await page.evaluate(() => {
      const container = document.createElement("div");
      container.id = "catalog-race-slot";
      container.style.width = "96px";
      container.style.height = "96px";
      document.body.append(container);
      globalThis.catalogRacePublications = [];
      new MutationObserver((changes) => {
        for (const change of changes) {
          for (const node of change.addedNodes) {
            globalThis.catalogRacePublications.push(
              node.getAttribute("data-loadometry-catalog"),
            );
          }
        }
      }).observe(container, { childList: true });
      const loader = globalThis.catalogFactory({
        container,
        config: { preset: "particle" },
      });
      globalThis.catalogRace = loader;
      loader.show();
    });
    assert.equal(await blocked, 200);
    await page.evaluate(() => {
      const loader = globalThis.catalogRace;
      loader.pause();
      loader.configure({ preset: "crystal", object: { phase: 0.29 } });
    });
    const current = drawing(preview, "crystal");
    await current.waitFor();
    const crystal = await current.elementHandle();
    releaseBlocked();
    await completed;
    await afterFrames(page);
    assert.equal(await preview.locator(":scope > *").count(), 1);
    assert.equal(await crystal.evaluate((mount) => mount.isConnected), true);
    assert.deepEqual(
      await page.evaluate(() => globalThis.catalogRacePublications),
      ["crystal"],
    );
    assert.deepEqual(
      await page.evaluate(() => globalThis.catalogRace.getState()),
      {
        status: "submitted",
        paused: true,
      },
    );
    assert.equal(
      await page.evaluate(() => {
        globalThis.catalogRace.configure({ preset: "wave" });
        return document.querySelector("#catalog-race-slot").childElementCount;
      }),
      0,
    );
    await drawing(preview, "wave").waitFor();
    assert.equal(await crystal.evaluate((mount) => mount.isConnected), false);
    assert.equal(
      await page.evaluate(() => {
        globalThis.catalogRace.destroy();
        return document.querySelector("#catalog-race-slot").childElementCount;
      }),
      0,
    );
  } finally {
    releaseBlocked();
  }
}

export async function exerciseCatalog(page, origin) {
  await observeCatalog(page, origin);
  for (const preset of catalogPresets) await exerciseEditor(page, preset);
  await exerciseStaleInitialization(page);
  assert.equal(await page.evaluate(() => globalThis.catalogLateReads), 0);
}

export async function captureCatalog(page, origin, directory) {
  await mkdir(directory, { recursive: true });
  await page.goto(`${origin}/runtime`);
  const panel = page.locator(".catalog");
  for (const preset of presets) {
    await comparison(page, preset).locator(":scope > *").waitFor();
  }
  await field(panel, "comparisonMotion").selectOption("hold");
  for (const extent of sizes) {
    await field(panel, "comparisonSize").selectOption(String(extent));
    await afterFrames(page);
    for (const preset of presets) {
      const box = await comparison(page, preset).boundingBox();
      assert.equal(box.width, extent);
      assert.equal(box.height, extent);
    }
    await panel.screenshot({
      path: join(directory, `comparison-${extent}.png`),
    });
  }
  await page.locator('.catalog button[data-preset="crystal"]').click();
  const editor = page.locator("#crystal");
  await drawing(slot(page, "crystal"), "crystal").waitFor();
  await field(editor, "previewSize").selectOption("160");
  await button(editor, "Pause").click();
  await field(editor, "objectPhase").fill("0.12");
  await field(editor, "cameraPhase").fill("0.15");
  await button(editor, "Reset").click();
  await afterFrames(page);
  await editor.screenshot({ path: join(directory, "crystal-editor-160.png") });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await field(panel, "comparisonMotion").selectOption("play");
  await field(panel, "comparisonSize").selectOption("48");
  await afterFrames(page);
  await panel.screenshot({
    path: join(directory, "comparison-reduced-48.png"),
  });
}
