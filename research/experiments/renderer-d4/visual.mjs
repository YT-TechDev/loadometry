// Visual captures of the actual D3 runtime on the D4 page (headless software
// evidence). Usage: node visual.mjs <output-dir>
import { mkdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { root } from "./build.mjs";
import { startServer } from "./server.mjs";

const require = createRequire(`${root}packages/web/package.json`);
const { chromium } = require("playwright");
const outDir = process.argv[2];
await mkdir(outDir, { recursive: true });
const presets = ["block", "orbit", "helix", "crystal", "wave", "particle"];
const spatial = presets.slice(1);
const server = await startServer();
const browser = await chromium.launch();
const notes = [];

async function capture(name, { dpr = 2, bg = "#ffffff", variant = "plain", rows }) {
  const context = await browser.newContext({
    viewport: { width: 1100, height: 900 },
    deviceScaleFactor: dpr,
    // Static pose path: traversal zero unless a configured phase is given.
    reducedMotion: "no-preference",
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`${server.origin}/d4?variant=${variant}`);
  await page.waitForFunction(() => document.documentElement.dataset.ready === "true");
  await page.evaluate((bg) => {
    document.body.style.setProperty("--bg", bg);
    document.body.style.setProperty("--fg", bg === "#ffffff" ? "#1d1d1f" : "#f2f2f2");
    document.getElementById("app").hidden = true;
  }, bg);
  for (const row of rows) {
    await page.evaluate((row) => d4.mount({ ...row, count: row.configs.length, paused: true, lineBreak: true }), row);
  }
  await page.evaluate(() => d4.ready());
  await page.waitForTimeout(150);
  const states = await page.evaluate(() => d4.control("noop"));
  const png = await page.locator("#grid").screenshot();
  await writeFile(`${outDir}/${name}.png`, png);
  await page.evaluate(() => d4.destroyAll());
  await context.close();
  notes.push({ name, dpr, bg, variant, errors, states: [...new Set(states.map((s) => s.status))] });
  return png;
}

const sizes = [24, 48, 96, 160];
const defaults = (size) => ({ size: [size, size], configs: presets.map((preset) => ({ preset })) });
for (const dpr of [1, 2])
  for (const [bgName, bg] of [["light", "#ffffff"], ["dark", "#16161a"]])
    await capture(`defaults-${bgName}-dpr${dpr}`, { dpr, bg, rows: sizes.map(defaults) });

// Loop closure and traversal: object phases at 96 px, fixed camera.
const phases = [0, 0.25, 0.5, 0.75, 0.999];
await capture("object-phases-96", {
  rows: presets.map((preset) => ({
    size: [96, 96],
    configs: phases.map((phase) => ({ preset, object: { phase } })),
  })),
});

// Representative camera orientations and admitted zoom bounds, 96 px.
const views = [
  { yawDeg: 20, pitchDeg: 25 },
  { yawDeg: 0, pitchDeg: 0 },
  { yawDeg: 90, pitchDeg: 0 },
  { yawDeg: 0, pitchDeg: 90 },
  { yawDeg: 45, pitchDeg: -35, rollDeg: 30 },
  { yawDeg: 20, pitchDeg: 25, zoom: 0.25 },
];
await capture("camera-views-96", {
  rows: spatial.map((preset) => ({
    size: [96, 96],
    configs: views.map((camera) => ({ preset, camera })),
  })),
});

// D3Q-N01: amplitude-zero Wave along its axis, and Crystal/marks at 24 px.
await capture("d3q-n01-24-48", {
  rows: [24, 48].map((size) => ({
    size: [size, size],
    configs: [
      { preset: "wave", object: { amplitude: 0 } },
      { preset: "wave", object: { amplitude: 0 }, camera: { yawDeg: 90, pitchDeg: 0 } },
      { preset: "wave", object: { amplitude: 0 }, camera: { yawDeg: 90, pitchDeg: 10 } },
      { preset: "crystal" },
      { preset: "helix", object: { count: 32 } },
      { preset: "particle", object: { count: 64 } },
    ],
  })),
});

// SVG versus research Canvas 2D for the catalog presets at matched poses.
const catalogRows = (dpr) =>
  [24, 48, 160].map((size) => ({
    size: [size, size],
    configs: [
      ...["helix", "crystal", "wave", "particle"].map((preset) => ({ preset })),
      { preset: "crystal", object: { phase: 0.12 }, camera: { yawDeg: 60, pitchDeg: -20 } },
      { preset: "particle", object: { count: 64, phase: 0.3 } },
    ],
  }));
const pairs = [];
for (const dpr of [1, 2]) {
  const svg = await capture(`renderer-svg-dpr${dpr}`, { dpr, rows: catalogRows(dpr) });
  const canvas = await capture(`renderer-canvas-dpr${dpr}`, { dpr, variant: "canvas", rows: catalogRows(dpr) });
  pairs.push([dpr, svg, canvas]);
}

// Pixel comparison in the browser (decoder only; no runtime involved).
const page = await browser.newPage();
for (const [dpr, a, b] of pairs) {
  const diff = await page.evaluate(
    async ([a, b]) => {
      const load = async (base64) => {
        const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${base64}`)).blob());
        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
        const context = canvas.getContext("2d");
        context.drawImage(bitmap, 0, 0);
        return context.getImageData(0, 0, bitmap.width, bitmap.height);
      };
      const [x, y] = [await load(a), await load(b)];
      if (x.width !== y.width || x.height !== y.height) return { mismatch: true };
      let differing = 0;
      let over32 = 0;
      let max = 0;
      let inked = 0;
      for (let i = 0; i < x.data.length; i += 4) {
        let d = 0;
        for (let c = 0; c < 3; c++) d = Math.max(d, Math.abs(x.data[i + c] - y.data[i + c]));
        if (x.data[i] < 250 || x.data[i + 1] < 250 || x.data[i + 2] < 250) inked++;
        if (d > 0) differing++;
        if (d > 32) over32++;
        max = Math.max(max, d);
      }
      return { width: x.width, height: x.height, inked, differing, over32, max };
    },
    [a.toString("base64"), b.toString("base64")],
  );
  notes.push({ name: `svg-vs-canvas-dpr${dpr}`, diff });
}
await writeFile(`${outDir}/visual.json`, `${JSON.stringify({ browser: browser.version(), notes }, null, 2)}\n`);
console.log(JSON.stringify(notes));
await browser.close();
await server.close();
