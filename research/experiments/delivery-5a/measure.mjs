// Phase 5A module-sharing and delivery runner (see PREREGISTRATION.md).
//   node research/experiments/delivery-5a/measure.mjs functional [engines...]
//   node research/experiments/delivery-5a/measure.mjs timing [engines...]
// Writes JSON Lines to research/evidence/phase-5a/raw/.
import { appendFile, mkdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { buildAll, root } from "./build.mjs";
import { startServer } from "./server.mjs";

const require = createRequire(`${root}packages/web/package.json`);
const playwright = require("playwright");
const raw = `${root}research/evidence/phase-5a/raw/`;
const blocks = Number(process.env.LOADOMETRY_5A_BLOCKS ?? 20);
const permutations = [
  ["E", "S", "F"],
  ["E", "F", "S"],
  ["S", "E", "F"],
  ["S", "F", "E"],
  ["F", "E", "S"],
  ["F", "S", "E"],
];
const workloads = [
  ["single", 1],
  ["concurrent", 32],
];

async function page(browser, origin) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const tab = await context.newPage();
  const errors = [];
  tab.on("pageerror", (error) => errors.push(String(error)));
  await tab.goto(`${origin}/app`, { timeout: 30_000 });
  await tab.waitForFunction(() => document.documentElement.dataset.ready === "true");
  return { context, tab, errors };
}

async function timing(name, browser, origin) {
  const file = `${raw}init-${name}.jsonl`;
  await writeFile(file, "");
  const queue = [];
  for (let block = 0; block < blocks; block++)
    for (const [workload, count] of workloads)
      permutations[block % permutations.length].forEach((variant, position) =>
        queue.push({ block, workload, count, variant, position }),
      );
  const retries = [];
  const execute = async (item, retry) => {
    const { context, tab, errors } = await page(browser, origin);
    try {
      const result = await tab.evaluate(
        ([variant, count]) => window.harness.run(variant, count, 4),
        [item.variant, item.count],
      );
      const [cold, ...warm] = result.rounds;
      const row = {
        engine: name,
        version: browser.version(),
        ...item,
        retry,
        coldMs: cold.ms,
        warmMs: warm.map((round) => round.ms),
        importMs: result.importMs,
        crossOriginIsolated: result.crossOriginIsolated,
        submitted: result.rounds.every((round) =>
          round.states.every((status) => status === "submitted"),
        ),
        compiles: result.rounds.map((round) => round.probe.compiles),
        decodeMs: result.rounds.map((round) => round.probe.decode),
        compileMs: result.rounds.map((round) => round.probe.compile),
        instantiateMaxMs: result.rounds.map((round) =>
          Math.max(...round.probe.instantiate),
        ),
        errors,
      };
      await appendFile(file, `${JSON.stringify(row)}\n`);
    } finally {
      await context.close();
    }
  };
  for (const item of queue) {
    try {
      await execute(item, false);
    } catch (error) {
      console.warn(`${name} infrastructure failure`, item, String(error));
      retries.push(item);
    }
  }
  for (const item of retries) await execute(item, true);
  console.log(`${name}: ${queue.length} runs, ${retries.length} repeated`);
}

async function functional(name, browser, origin) {
  const result = { engine: name, version: browser.version() };
  for (const check of ["peerIsolation", "staleCompletion"])
    for (const variant of ["E", "S", "F"]) {
      const { context, tab, errors } = await page(browser, origin);
      try {
        result[`${check}-${variant}`] = {
          ...(await tab.evaluate(([c, v]) => window.harness[c](v), [check, variant])),
          errors,
        };
      } finally {
        await context.close();
      }
    }
  // Failure injection is implemented for the embedded variants only.
  for (const variant of ["E", "S"]) {
    const { context, tab, errors } = await page(browser, origin);
    try {
      result[`failureRetry-${variant}`] = {
        ...(await tab.evaluate((v) => window.harness.failureRetry(v), variant)),
        errors,
      };
    } finally {
      await context.close();
    }
  }
  const shots = {};
  for (const variant of ["E", "S", "F"]) {
    const { context, tab, errors } = await page(browser, origin);
    try {
      const states = await tab.evaluate((v) => window.harness.independence(v), variant);
      shots[variant] = [];
      for (let i = 0; i < states.length; i++)
        shots[variant].push(await tab.locator(`[data-slot="${i}"]`).screenshot());
      result[`independence-${variant}`] = { states, errors };
    } finally {
      await context.close();
    }
  }
  const equal = (a, b) => a.every((shot, i) => shot.equals(b[i]));
  const distinct = shots.E.every((shot, i) =>
    shots.E.every((other, j) => i === j || !shot.equals(other)),
  );
  result.independence = {
    sharedEqualsBaseline: equal(shots.S, shots.E),
    fetchEqualsBaseline: equal(shots.F, shots.E),
    distinctConfigurationsDiffer: distinct,
  };
  await writeFile(`${raw}functional-${name}.json`, `${JSON.stringify(result, null, 2)}\n`);
  console.log(name, JSON.stringify(result.independence));
}

const [mode = "functional", ...selected] = process.argv.slice(2);
const engines = selected.length ? selected : ["chromium", "firefox", "webkit"];
await mkdir(raw, { recursive: true });
await buildAll();
const { origin, server } = await startServer();
try {
  for (const name of engines) {
    const browser = await playwright[name].launch();
    try {
      if (mode === "functional") await functional(name, browser, origin);
      else if (mode === "timing") await timing(name, browser, origin);
      else throw new Error(`Unknown mode ${mode}`);
    } finally {
      await browser.close();
    }
  }
} finally {
  server.close();
}
