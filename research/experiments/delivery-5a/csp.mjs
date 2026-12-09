// Phase 5A CSP probe runner for the packed prototype builds.
//   node research/experiments/delivery-5a/csp.mjs [engines...]
// Writes research/evidence/phase-5a/raw/csp-<engine>.json.
import { mkdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { buildAll, root } from "./build.mjs";
import { policies, startServer } from "./server.mjs";

const require = createRequire(`${root}packages/web/package.json`);
const playwright = require("playwright");
const raw = `${root}research/evidence/phase-5a/raw/`;
const engines = process.argv.slice(2).length
  ? process.argv.slice(2)
  : ["chromium", "firefox", "webkit"];

await mkdir(raw, { recursive: true });
await buildAll();
const { origin, server } = await startServer();
try {
  for (const name of engines) {
    const browser = await playwright[name].launch();
    const result = { engine: name, version: browser.version(), runs: {} };
    try {
      for (const variant of ["embedded", "external"]) {
        let reference;
        for (const policy of Object.keys(policies)) {
          const context = await browser.newContext({ viewport: { width: 900, height: 400 } });
          try {
            const page = await context.newPage();
            const errors = [];
            page.on("pageerror", (error) => errors.push(String(error)));
            await page.goto(`${origin}/csp?csp=${policy}&variant=${variant}`);
            await page.waitForFunction(() => document.documentElement.dataset.done === "true", null, { timeout: 15_000 });
            const report = await page.evaluate(() => window.cspReport);
            const shots = [];
            for (let i = 0; i < 6; i++)
              shots.push(await page.locator(`[data-slot="${i}"]`).screenshot());
            if (policy === "none") reference = shots;
            report.identicalToNoPolicy = shots.map((shot, i) => shot.equals(reference[i]));
            report.pageErrors = errors;
            result.runs[`${variant} ${policy}`] = report;
          } finally {
            await context.close();
          }
        }
      }
    } finally {
      await browser.close();
    }
    await writeFile(`${raw}csp-${name}.json`, `${JSON.stringify(result, null, 2)}\n`);
    console.log(`${name} ${result.version}`);
    for (const [key, run] of Object.entries(result.runs)) {
      const states = Object.values(run.presets ?? {}).map((p) => `${p.status}${p.error ? `:${p.error}` : ""}`);
      const styling = Object.entries(run.styleMechanisms ?? {})
        .map(([mechanism, ok]) => `${mechanism}=${ok}`)
        .join(" ");
      console.log(`  ${key.padEnd(30)} ${[...new Set(states)].join(",")} same=${run.identicalToNoPolicy.filter(Boolean).length}/6 violations=${[...new Set(run.runtimeViolations.map((v) => v.split(" ")[0]))].join("|")}`);
      if (key.startsWith("embedded")) console.log(`  ${"".padEnd(30)} ${styling}`);
    }
  }
} finally {
  server.close();
}
