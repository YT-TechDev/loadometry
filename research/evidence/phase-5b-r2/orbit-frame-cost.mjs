// Bounded Phase 5B-R2 comparison of Orbit per-frame main-thread cost: the
// Phase 5B-R1 package (tolerance verification) versus the Phase 5B-R2 package
// (browser-canonical reference and exact verification), Chromium only. The
// same harness, page, loader count and window as the Phase 5B-R1 comparison.
// Usage: node research/evidence/phase-5b-r2/orbit-frame-cost.mjs <old package dir> <new package dir> <test dir> <out.json>
import { writeFile } from "node:fs/promises";
import { requireWeb } from "../../../packages/loadometry/test/package.mjs";
import { startServer } from "../../../packages/loadometry/test/server.mjs";

const [oldDir, newDir, testDir, outFile] = process.argv.slice(2);
const { chromium } = requireWeb("playwright");
const loaders = 16;
const windowMs = 4000;

// Wraps requestAnimationFrame before the package enrolls, so the package's
// captured scheduler times each callback. Test observation only.
const instrument = () => {
  const native = window.requestAnimationFrame;
  const spans = new Map();
  window.__spans = spans;
  window.__measuring = false;
  window.requestAnimationFrame = function requestAnimationFrame(callback) {
    return native.call(window, (time) => {
      const start = performance.now();
      try {
        callback(time);
      } finally {
        if (window.__measuring) {
          const end = performance.now();
          const span = spans.get(time) ?? { start, end, callbacks: 0, busy: 0 };
          span.end = end;
          span.callbacks++;
          span.busy += end - start;
          spans.set(time, span);
        }
      }
    });
  };
};

async function measure(browser, origin, label) {
  const page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
  await page.addInitScript(instrument);
  await page.goto(`${origin}/page?pkg=pkg&csp=none`);
  await page.waitForFunction(() => window.__ready === true);
  const result = await page.evaluate(
    async ({ loaders, windowMs }) => {
      const h = window.__harness;
      const handles = [];
      for (let index = 0; index < loaders; index++) {
        const loader = window.L.createLoader({
          container: h.slot({
            left: (index % 4) * 245,
            top: Math.floor(index / 4) * 165,
          }),
          config: { preset: "orbit" },
        });
        loader.show();
        handles.push(loader);
      }
      for (const loader of handles) await h.until(loader, ["submitted", "failed"]);
      await h.sleep(500);
      window.__spans.clear();
      window.__measuring = true;
      await h.sleep(windowMs);
      window.__measuring = false;
      const spans = [...window.__spans.values()].filter(
        (span) => span.callbacks === loaders,
      );
      const busy = spans.map((span) => span.busy).sort((a, b) => a - b);
      const at = (q) => busy[Math.min(busy.length - 1, Math.floor(q * busy.length))];
      const statuses = handles.map((loader) => loader.getState().status);
      for (const loader of handles) loader.destroy();
      return {
        frames: spans.length,
        meanFrameMs: busy.reduce((a, b) => a + b, 0) / busy.length,
        medianFrameMs: at(0.5),
        p95FrameMs: at(0.95),
        submitted: statuses.filter((status) => status === "submitted").length,
        errors: h.errors.slice(),
      };
    },
    { loaders, windowMs },
  );
  await page.close();
  return { label, ...result, perLoaderMeanMs: result.meanFrameMs / loaders };
}

const oldServer = await startServer({ packageDir: oldDir, testBuildDir: testDir });
const newServer = await startServer({ packageDir: newDir, testBuildDir: testDir });
const browser = await chromium.launch();
const runs = [];
try {
  for (let round = 0; round < 3; round++)
    for (const [label, server] of [
      ["phase-5b-r1", oldServer],
      ["phase-5b-r2", newServer],
    ]) {
      const run = await measure(browser, server.origins[0], label);
      runs.push({ round, ...run });
      console.log(JSON.stringify({ round, ...run }));
    }
} finally {
  await browser.close();
  await oldServer.close();
  await newServer.close();
}
const summary = {};
for (const label of ["phase-5b-r1", "phase-5b-r2"]) {
  const mine = runs.filter((run) => run.label === label);
  summary[label] = {
    meanFrameMs: mine.reduce((a, run) => a + run.meanFrameMs, 0) / mine.length,
    medianFrameMs: mine.map((run) => run.medianFrameMs),
    p95FrameMs: mine.map((run) => run.p95FrameMs),
  };
}
await writeFile(
  outFile,
  `${JSON.stringify(
    {
      browser: "chromium (Playwright headless)",
      loaders,
      windowMs,
      note: "rAF callback busy time summed per frame across all loaders; performance.now is coarsened in a non-isolated page",
      runs,
      summary,
    },
    null,
    2,
  )}\n`,
);
console.log(JSON.stringify(summary));
