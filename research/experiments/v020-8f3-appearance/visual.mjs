// Phase 8F-3 visual review set (ADR-0011, O3). Renders the actual candidate
// package (production renderer, packed tarball) in a grid: six presets ×
// default, custom, very light and very dark base colors, and the default
// restored after removal; at 24 and 48 px on light and dark pages. Every
// cell is held at logical tick 0 (show, then pause while pending). Writes
// lossless PNGs and a manifest of the inputs. Screenshots support Owner
// review of the provisional role coefficients only: they are not an
// accessibility or contrast certification.
//
// Usage (after building the package; see README.md):
//   node research/experiments/v020-8f3-appearance/visual.mjs --out <dir>
//     [--engines chromium,firefox,webkit] [--candidate <commit>]
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { requireWeb } from "../../../packages/loadometry/test/package.mjs";
import { startServer } from "../../../packages/loadometry/test/server.mjs";
import { privatePackage } from "./package.mjs";

const playwright = requireWeb("playwright");
const args = process.argv.slice(2);
const option = (name, fallback) => {
  const index = args.indexOf(name);
  return index < 0 ? fallback : args[index + 1];
};
const outDir = option("--out", undefined);
if (!outDir) throw new Error("--out <dir> is required");
const engines = option("--engines", "chromium,firefox,webkit").split(",");
const candidate = option("--candidate", "unrecorded");

const presets = ["block", "orbit", "helix", "crystal", "wave", "particle"];
const columns = [
  { label: "default", color: undefined },
  { label: "#3366CC", color: "#3366CC" },
  { label: "#E4572E", color: "#E4572E" },
  { label: "#2A9D8F", color: "#2A9D8F" },
  { label: "#7A7A7A", color: "#7A7A7A" },
  { label: "very light #F4F1E8", color: "#F4F1E8" },
  { label: "very dark #16131F", color: "#16131F" },
  { label: "removed → default", color: "#E4572E", remove: true },
];
const sizes = [24, 48];
const backgrounds = { light: "#ffffff", dark: "#15171c" };
const deviceScaleFactor = 2;
const gap = 8;

async function grid(page, size, background) {
  return page.evaluate(
    async ({ presets, columns, size, background, gap }) => {
      const h = window.__harness;
      document.documentElement.style.background = background;
      document.body.style.background = background;
      for (const node of document.querySelectorAll(".slot")) node.remove();
      const loaders = [];
      for (const [row, preset] of presets.entries())
        for (const [column, cell] of columns.entries()) {
          const slot = h.slot({
            width: size,
            height: size,
            left: gap + column * (size + gap),
            top: gap + row * (size + gap),
          });
          const config = cell.color
            ? { preset, appearance: { baseColor: cell.color } }
            : { preset };
          const loader = window.L.createLoader({ container: slot, config });
          loader.show();
          loader.pause();
          loaders.push([loader, cell, preset]);
        }
      for (const [loader] of loaders) await h.until(loader, ["submitted"]);
      await h.frames(3);
      for (const [loader, cell, preset] of loaders)
        if (cell.remove) loader.configure({ preset });
      await h.frames(3);
      const states = loaders.map(([loader]) => loader.getState().status);
      const configs = loaders.map(([loader]) => loader.getConfig());
      window.__loaders = loaders.map(([loader]) => loader);
      return { states, configs };
    },
    { presets, columns, size, background, gap },
  );
}

const { dir, manifest } = await privatePackage();
const server = await startServer({ packageDir: dir, testBuildDir: dir });
const entry = createHash("sha256")
  .update(await readFile(`${dir}dist/index.js`))
  .digest("hex");
await mkdir(outDir, { recursive: true });
const record = {
  study: "Phase 8F-3 appearance visual review set",
  candidate,
  entrySha256: entry,
  tarballSha256: manifest.tarball.sha256,
  logicalTick: 0,
  deviceScaleFactor,
  rows: presets,
  columns,
  sizes,
  backgrounds,
  note: "Production renderer screenshots for Owner review of provisional role coefficients; not a contrast or accessibility certification.",
  images: [],
};
try {
  for (const name of engines) {
    const browser = await playwright[name].launch();
    for (const size of sizes) {
      const width = gap + columns.length * (size + gap);
      const height = gap + presets.length * (size + gap);
      const context = await browser.newContext({
        viewport: { width, height },
        deviceScaleFactor,
      });
      const page = await context.newPage();
      await page.goto(
        `${server.origins[0]}/page?${new URLSearchParams({ pkg: "pkg", csp: "strict" })}`,
      );
      await page.waitForFunction(() => window.__ready === true);
      for (const [bgName, background] of Object.entries(backgrounds)) {
        const { states } = await grid(page, size, background);
        if (!states.every((s) => s === "submitted"))
          throw new Error(`${name} ${size} ${bgName}: ${states}`);
        const png = await page.screenshot({
          clip: { x: 0, y: 0, width, height },
        });
        await page.evaluate(() => {
          for (const loader of window.__loaders) loader.destroy();
        });
        const file = `${name}-${size}px-${bgName}.png`;
        await writeFile(`${outDir}/${file}`, png);
        record.images.push({
          file,
          engine: name,
          version: browser.version(),
          size,
          background,
          viewport: `${width}x${height}`,
          sha256: createHash("sha256").update(png).digest("hex"),
        });
        console.log(`${file} (${png.length} B)`);
      }
      await context.close();
    }
    await browser.close();
  }
} finally {
  await server.close();
}
await writeFile(
  `${outDir}/manifest.json`,
  `${JSON.stringify(record, null, 2)}\n`,
);
