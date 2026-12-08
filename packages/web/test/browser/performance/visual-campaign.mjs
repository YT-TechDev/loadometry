import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { gzipSync } from "node:zlib";
import { chromium, firefox, webkit } from "playwright";
import { startPerformanceServer } from "./server.mjs";
import { observeInputVisuals, observeStartupVisuals } from "./visual.mjs";

const [mode, name, destination] = process.argv.slice(2);
const drivers = { chromium, webkit, firefox };
const executablePath = {
  chromium: process.env.CHROMIUM_PATH,
  webkit: process.env.WEBKIT_PATH,
};
const total = { pilot: 1, main: 4 }[mode];
assert.ok(
  total && drivers[name] && destination,
  "Usage: visual-campaign.mjs pilot|main chromium|webkit|firefox OUTPUT.json.gz",
);
await mkdir(dirname(destination), { recursive: true });
const server = await startPerformanceServer();
const evidence = {
  schema: 1,
  engine: name,
  mode,
  total,
  start: new Date().toISOString(),
  trials: [],
};

async function run(count) {
  const browser = await drivers[name].launch({
    executablePath: executablePath[name],
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 1200, height: 900 },
      deviceScaleFactor: 1,
      reducedMotion: "no-preference",
    });
    page.setDefaultTimeout(5500);
    await page.goto(`${server.origin}/performance/minimal`, {
      waitUntil: "domcontentloaded",
    });
    await page.waitForFunction(() => Boolean(globalThis.loadometryPerformance));
    let startup;
    if (count === 0) {
      await page.evaluate(() => loadometryPerformance.start("text", 0, 80));
    } else {
      startup = await observeStartupVisuals(page, count, 80);
      for (const { startup: trial } of Object.values(startup)) {
        assert.equal(
          trial.artifact?.sha256,
          "867f4ada6d0375e39273066a11ab5595401684fd61043ecda621fdc8bf535683",
        );
        assert.deepEqual(trial.faults, []);
      }
    }
    await page.waitForFunction(
      (slots) => loadometryPerformance.counters().mountedShells === slots,
      count,
      { polling: 32 },
    );
    await sleep(400);
    const input = await observeInputVisuals(page);
    assert.ok(Object.values(input).every(({ event }) => event.trusted));
    return { count, version: browser.version(), startup, input };
  } finally {
    await browser.close();
  }
}

const save = () => writeFile(destination, gzipSync(JSON.stringify(evidence)));
try {
  for (let block = 0; block < total; block++) {
    const order = [
      [0, 1, 8, 32],
      [32, 8, 1, 0],
      [8, 32, 0, 1],
      [1, 0, 32, 8],
    ][block];
    for (const count of order) {
      evidence.trials.push({ block, ...(await run(count)) });
    }
    console.log(name, mode, "visual cohort", block);
    await save();
  }
  evidence.end = new Date().toISOString();
} catch (error) {
  evidence.failure = String(error);
  throw error;
} finally {
  await save();
  await server.close();
}
