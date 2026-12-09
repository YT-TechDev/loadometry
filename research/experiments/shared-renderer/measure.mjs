import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { availableParallelism, cpus, release } from "node:os";
import { setTimeout as delay } from "node:timers/promises";

const require = createRequire(new URL("../../../packages/web/package.json", import.meta.url));
const { chromium } = require("playwright");
const paths = new Map([
  ["/", ["index.html", "text/html"]],
  ["/fixture.mjs", ["fixture.mjs", "text/javascript"]],
  ["/renderer.mjs", ["renderer.mjs", "text/javascript"]],
]);
const server = createServer(async (request, response) => {
  const path = paths.get(new URL(request.url, "http://localhost").pathname);
  if (!path) {
    response.writeHead(404).end();
    return;
  }
  const [file, type] = path;
  try {
    const body = await readFile(new URL(file, import.meta.url));
    response.writeHead(200, { "content-type": type, "cache-control": "no-store" }).end(body);
  } catch {
    response.writeHead(500).end();
  }
});
const serve = process.argv.includes("--serve");
await new Promise((resolve, reject) => {
  server.once("error", reject);
  server.listen(serve ? Number(process.env.PORT ?? 3000) : 0, "127.0.0.1", resolve);
});
const origin = `http://127.0.0.1:${server.address().port}`;
if (serve) {
  console.log(origin);
} else {
  try {
    await measure();
  } finally {
    server.close();
  }
}

function distribution(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const at = p => Number(sorted[Math.max(0, Math.ceil(p * sorted.length) - 1)]?.toFixed(3));
  return sorted.length ? { n: sorted.length, p50: at(0.5), p95: at(0.95), max: at(1) } : null;
}

async function measure() {
  const hardware = process.argv.includes("--hardware");
  const browser = await chromium.launch({
    headless: !process.argv.includes("--headed"),
    args: hardware ? [] : ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
  try {
    const viewport = { width: 1440, height: 1100 };
    const context = await browser.newContext({
      viewport, deviceScaleFactor: 2, reducedMotion: "no-preference",
    });
    const page = await context.newPage();
    const errors = [];
    await page.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      const contexts = new WeakSet();
      let contextCount = 0;
      HTMLCanvasElement.prototype.getContext = function (type, ...args) {
        const result = Reflect.apply(original, this, [type, ...args]);
        if (type === "webgl2" && result && !contexts.has(result)) {
          contexts.add(result);
          contextCount++;
        }
        return result;
      };
      window.webglContextCount = () => contextCount;
    });
    page.on("pageerror", error => errors.push(String(error)));
    await load(page);
    const info = await page.evaluate(() => window.poc.info);
    const webglContexts = await page.evaluate(() => window.webglContextCount());
    assert.equal(webglContexts, 1);
    const environment = {
      browser: browser.version(), node: process.version, os: release(),
      cpu: cpus()[0]?.model, parallelism: availableParallelism(),
      headless: !process.argv.includes("--headed"), viewport, dpr: 2, webglContexts, ...info,
    };
    emit("environment", environment);
    const checks = await page.evaluate(() => window.poc.functional());
    const cdp = await context.newCDPSession(page);
    await cdp.send("Emulation.setDeviceMetricsOverride", {
      ...viewport, deviceScaleFactor: 1, mobile: false,
    });
    await page.waitForFunction(() =>
      devicePixelRatio === 1 && Array.from(document.querySelectorAll("canvas"))
        .every(canvas => canvas.width === 48));
    await cdp.send("Emulation.setDeviceMetricsOverride", {
      ...viewport, deviceScaleFactor: 2, mobile: false,
    });
    await page.waitForFunction(() =>
      devicePixelRatio === 2 && Array.from(document.querySelectorAll("canvas"))
        .every(canvas => canvas.width === 96));
    checks.push("DPR-only invalidation with paused slots at 2 → 1 → 2");

    await page.evaluate(() => window.poc.begin(3, 48));
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.evaluate(() => window.poc.waitFrames(8));
    const still = await page.evaluate(() => window.poc.reducedSnapshot());
    await page.evaluate(() => window.poc.waitFrames(8));
    assert.deepEqual(await page.evaluate(() => window.poc.reducedSnapshot()), still);
    assert.equal(still.matches, true);
    assert.equal(still.pending, false);
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.waitForFunction(previous => window.poc.reducedSnapshot().commits > previous, still.commits);
    page.on("console", message => {
      if (message.type() === "error") console.error(message.text());
    });
    checks.push("reduced-motion transition settles; preference removal resumes commits");
    emit("functional", { checks });

    const button = page.locator("#app");
    const trials = [];
    for (const count of [0, 1, 8, 32]) {
      for (const size of count === 0 ? [48] : [24, 48, 160]) {
        await page.evaluate(({ count, size }) => window.poc.begin(count, size), { count, size });
        const wallMs = [];
        for (let i = 0; i < 10; i++) {
          await delay(75);
          const start = performance.now();
          await button.click({ timeout: 4000 });
          wallMs.push(performance.now() - start);
        }
        const { samples, responses, slots } = await page.evaluate(() => window.poc.end());
        assert.equal(responses.length, 10);
        assert.equal(await page.locator("#response").textContent(), String((trials.length + 1) * 10));
        assert.ok(samples.every(sample => sample.frames === count));
        assert.ok(slots.every(slot => slot.width === size * 2 && slot.height === size * 2));
        if (count > 0) assert.ok(samples.length > 1, "Expected multiple moving batches");
        else assert.equal(samples.length, 0, "Idle application has no renderer work");
        const result = {
          count, size, pixelsPerBatch: count * 4 * size * size,
          renderMs: distribution(samples.map(x => x.render)),
          transferMs: distribution(samples.map(x => x.transfer)),
          callbackMs: distribution(samples.map(x => x.total)),
          intervalMs: distribution(samples.slice(1).map((x, i) => x.start - samples[i].start)),
          clickToDOMMs: distribution(responses),
          driverClickMs: distribution(wallMs),
        };
        trials.push(result);
        emit("trial", result);
      }
    }
    assert.equal(await page.evaluate(() => window.webglContextCount()), 1);
    const lost = await page.evaluate(() => window.poc.contextLoss());
    if (lost.supported) {
      assert.equal(lost.contextLost, true);
      assert.equal(lost.disposed, true);
      assert.equal(lost.pending, false);
      assert.equal(lost.activeSlots, 0);
      assert.equal(lost.gpuHandles, 0);
      assert.equal(lost.canvases, 0);
    }
    emit("contextLoss", lost);

    await page.reload();
    await load(page);
    await page.evaluate(() => window.poc.begin(3, 48));
    const { idle, disposed, canvases } = await page.evaluate(() => window.poc.cleanup());
    assert.equal(idle.activeSlots, 0);
    assert.equal(idle.pending, false);
    assert.equal(disposed.gpuHandles, 0);
    assert.equal(disposed.disposed, true);
    assert.equal(canvases, 0);
    emit("cleanup", { idle, disposed, canvases });
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}

async function load(page) {
  await page.goto(`${origin}/?test`);
  await page.waitForFunction(() => window.poc || window.pocError, null, { timeout: 5000 });
  assert.equal(await page.evaluate(() => window.pocError), undefined);
}

function emit(kind, data) {
  console.log(JSON.stringify({ kind, ...data }));
}
