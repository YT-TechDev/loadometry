import assert from "node:assert/strict";
import { ink } from "../png.mjs";

// Control the captured monotonic source before enrollment. Keep native
// rendering and record outstanding frame requests independently of the loader.
async function open(browser, url) {
  const page = await browser.newPage({ reducedMotion: "no-preference" });
  await page.addInitScript(() => {
    window.tick = 0;
    Performance.prototype.now = () => window.tick;
    const request = window.requestAnimationFrame.bind(window);
    const cancel = window.cancelAnimationFrame.bind(window);
    const pending = new Set();
    window.pending = pending;
    window.requestAnimationFrame = (callback) => {
      const id = request((time) => {
        pending.delete(id);
        callback(time);
      });
      pending.add(id);
      return id;
    };
    window.cancelAnimationFrame = (id) => {
      pending.delete(id);
      cancel(id);
    };
  });
  await page.goto(url);
  await submitted(page);
  return page;
}

const submitted = (page) =>
  page.waitForFunction(() => window.fixture?.loader?.getState().status === "submitted", null, {
    polling: 20,
    timeout: 10000,
  });

async function pixels(page) {
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );
  const png = await page.locator("#spinner").screenshot();
  assert.ok(ink(png).count > 0, "blank camera output");
  return png;
}

async function start(page) {
  assert.equal(
    await page.evaluate(() => {
      const loader = window.fixture.loader;
      const target = { ...loader.getCameraPose(), zoom: 0.25 };
      return loader.transitionCamera({ target, durationMs: 600 });
    }),
    true,
  );
}

async function sample(page, tick, zoom) {
  const pose = await page.evaluate((ms) => {
    window.tick = ms;
    return window.fixture.loader.getCameraPose();
  }, tick);
  assert.equal(pose.zoom, zoom, `zoom at ${tick} ms`);
  return pose;
}

export async function vanillaCamera(browser, url) {
  const page = await open(browser, url);
  try {
    assert.equal(await page.getByRole("status").innerText(), "Loading…");
    const initial = await pixels(page);
    await start(page);
    const mid = await sample(page, 200, 0.75);
    const box = await page.locator("#spinner").boundingBox();
    await page.mouse.move(box.x + 32, box.y + 64);
    await page.mouse.down();
    assert.deepEqual(await sample(page, 400, 0.75), mid);
    await page.mouse.move(box.x + 92, box.y + 64);
    await page.mouse.up();
    const dragged = await sample(page, 600, 0.75);
    assert.notDeepEqual(dragged.orientation, mid.orientation);
    const held = await pixels(page);
    assert.ok(!held.equals(initial));
    await page.evaluate(() => window.fixture.tint(true));
    assert.ok(!(await pixels(page)).equals(held));
    await page.evaluate(() => window.fixture.tint(false));
    assert.ok((await pixels(page)).equals(held));
    await page.locator("#scroll").hover();
    await page.mouse.wheel(0, 100);
    await page.waitForFunction(() => document.querySelector("#scroll").scrollTop > 0);
    assert.deepEqual(await sample(page, 700, 0.75), dragged);
    await page.getByRole("button").click();
    await sample(page, 1000, 0.875);
    await sample(page, 1300, 1);
    assert.ok((await pixels(page)).equals(initial));
    assert.equal(
      await page.evaluate(() => {
        window.fixture.finish();
        return document.querySelector("#spinner").childElementCount;
      }),
      0,
    );
    assert.equal(await page.getByRole("status").innerText(), "Ready");
  } finally {
    await page.close();
  }
}

// Compare with an uninterrupted activation in the same engine at common ticks.
export async function reactCamera(browser, url) {
  const page = await open(browser, url);
  const control = await open(browser, url);
  const configure = (config) => page.evaluate((config) => window.fixture.set({ config }), config);
  const orbit = { preset: "orbit" };
  try {
    const initial = await page.evaluate(() => window.fixture.snapshot());
    assert.equal(initial.handles, 2);
    assert.match(initial.log.join(","), /^create #1 orbit,destroy #1 \w+,create #2 orbit$/);
    await start(control);
    await start(page);
    for (const tick of [100, 200, 300, 400, 500, 600, 700]) {
      const zoom = 1 - Math.min(tick, 600) / 800;
      await sample(page, tick, zoom);
      await configure(orbit);
      if (tick === 200) await configure({ ...orbit, appearance: { baseColor: "#FF0000" } });
      if (tick === 400) {
        await configure({ ...orbit, appearance: { baseColor: "red" } });
        assert.deepEqual(await page.evaluate(() => window.fixture.snapshot().reported), [
          "LoaderError:invalid-config",
        ]);
      }
      assert.deepEqual(await sample(page, tick, zoom), await sample(control, tick, zoom));
      const same = (await pixels(page)).equals(await pixels(control));
      assert.equal(same, tick !== 200, `render at ${tick} ms`);
    }
    // A different base must interrupt an active transition.
    await page.evaluate(() => {
      const loader = window.fixture.loader;
      loader.transitionCamera({ target: { ...loader.getCameraPose(), zoom: 1 }, durationMs: 600 });
    });
    await sample(page, 800, 0.375);
    await configure({ ...orbit, camera: { zoom: 0.75 } });
    await sample(page, 900, 0.75);
    await start(page);
    await sample(page, 1200, 0.5);
    assert.equal(
      await page.evaluate(() => {
        window.fixture.set({
          config: { preset: "orbit", camera: { zoom: 0.75 }, object: { count: 6 } },
        });
        return window.fixture.snapshot().children;
      }),
      0,
    );
    await submitted(page);
    await sample(page, 1500, 0.75);
    await pixels(page);
    assert.deepEqual(
      await page.evaluate(() => {
        const before = window.pending.size;
        window.fixture.set({ mounted: false });
        const { children, status, cleanup, errors } = window.fixture.snapshot();
        return {
          active: before > 0,
          remaining: window.pending.size,
          children,
          status,
          cleanup,
          errors,
        };
      }),
      { active: true, remaining: 0, children: 0, status: "destroyed", cleanup: 0, errors: [] },
    );
  } finally {
    await page.close();
    await control.close();
  }
}
