// Phase 8F-3 Q7 appearance correctness (ADR-0011): the fixed production
// baseline against the candidate, both as packed runtime entries, in matched
// engines, viewport, DPR, fonts and logical time (show, then pause while
// pending: every held frame is logical tick 0). No reconstructed visual
// mirror: both sides are the actual production renderers.
//
//   Q7-A  default equivalence: omitted appearance, and color then removal,
//         against the baseline: DOM attributes, inline CSSOM declarations and
//         lossless pixels, six presets, 24/48/120 px, light and dark pages.
//   Q7-B  explicit roles against an independent integer oracle: every role
//         slot in the DOM, Orbit computed paint, exact role pixels, geometry,
//         depth order and culling unchanged (paint-stripped DOM equality).
//   Q7-C  strict CSP and a second document (same-origin iframe).
//   NC    negative controls that the comparators must reject: an incorrect
//         role, hidden output, incorrect default restoration, and stale
//         publication (DOM read before the redraw of a newer color).
//
// Usage (after building both packages; see README.md):
//   node research/experiments/v020-8f3-appearance/q7.mjs \
//     --baseline <baseline dist/index.js> [--engines chromium,firefox,webkit] \
//     [--out report.json]
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { decodePng } from "../../../packages/loadometry/test/png.mjs";
import { requireWeb } from "../../../packages/loadometry/test/package.mjs";
import { startServer } from "../../../packages/loadometry/test/server.mjs";
import { privatePackage } from "./package.mjs";

const playwright = requireWeb("playwright");
const args = process.argv.slice(2);
const option = (name, fallback) => {
  const index = args.indexOf(name);
  return index < 0 ? fallback : args[index + 1];
};
const baselineEntry = option("--baseline", undefined);
if (!baselineEntry) throw new Error("--baseline <dist/index.js> is required");
const engines = option("--engines", "chromium,firefox,webkit").split(",");
const outFile = option("--out", undefined);

const presets = ["block", "orbit", "helix", "crystal", "wave", "particle"];
const sizes = [24, 48, 120];
const backgrounds = { light: "#ffffff", dark: "#15171c" };
const colors = [
  "#000000",
  "#FFFFFF",
  "#FF0000",
  "#00FF00",
  "#0000FF",
  "#808080",
  "#3366CC",
  "#8B5CF6",
  "#F7F4EA",
  "#14121F",
];
// Two held poses per preset: phase 0 and an interior phase.
const poses = [{}, { object: { phase: 0.37 } }];

/** Independent oracle: the accepted table and integer rule. */
const weights = {
  block: [0, 26, -30],
  orbit: [54, 26, 0, -27, -45],
  helix: [-26, -10, 12, 32],
  crystal: [-35, 0, 22, -12, 44, 9],
  wave: [-25, -8, 22, 10],
  particle: [-30, -12, 20, 6],
};
function oracle(preset, base, table = weights) {
  const channels = [1, 3, 5].map((i) => Number.parseInt(base.substr(i, 2), 16));
  return table[preset].map((weight) => {
    const m = Math.abs(weight);
    const anchor = weight > 0 ? 255 : 0;
    return channels.map((c) => {
      const scaled = (100 - m) * c + m * anchor + 50;
      return (scaled - (scaled % 100)) / 100;
    });
  });
}
const hex = (rgb) =>
  `#${rgb.map((v) => v.toString(16).padStart(2, "0")).join("").toUpperCase()}`;
const rgbText = (rgb) => `rgb(${rgb.join(", ")})`;
const defaults = {
  block: ["#168b85", "#55c7ad", "#236375"],
  helix: ["#a13268", "#c94b7e", "#e46a97", "#f28aab"],
  crystal: ["#095793", "#238ac7", "#57bfe7", "#1278b1", "#8fd9f0", "#3d9cd1"],
  wave: ["#bb680e", "#d38713", "#efa924", "#e29a1d"],
  particle: ["#47761c", "#638f20", "#9ab338", "#7ca127"],
};

/** The default DOM with each default role replaced by an explicit role. */
function mapRoles(preset, dom, roles) {
  let mapped = dom;
  defaults[preset].forEach((value, role) => {
    mapped = mapped.replaceAll(`fill="${value}"`, `fill="\u0000${role}"`);
  });
  roles.forEach((value, role) => {
    mapped = mapped.replaceAll(`fill="\u0000${role}"`, `fill="${value}"`);
  });
  return mapped;
}
/** Paint-free geometry: fills and Orbit background declarations removed. */
const geometryOf = (dom) =>
  dom
    .replace(/ fill="[^"]*"/g, "")
    .replace(/background-(color|image):[^;"]*(\([^"]*?\)[^;"]*)?;?\s?/g, "");

async function render(page, request) {
  return page.evaluate(
    async ({ preset, size, config, steps, background, staleRead }) => {
      const h = window.__harness;
      document.documentElement.style.background = background;
      document.body.style.background = background;
      for (const node of document.querySelectorAll(".slot")) node.remove();
      const slot = h.slot({ width: size, height: size, left: 8, top: 8 });
      const rootOf = () => {
        for (const [host, root] of h.shadows)
          if (host.parentNode === slot) return root;
        return null;
      };
      const serialize = () =>
        `${slot.innerHTML}||${rootOf()?.innerHTML ?? "<none>"}`;
      const loader = window.L.createLoader({
        container: slot,
        config: { preset, ...config },
      });
      // Paused while pending: the held frame is logical tick 0.
      loader.show();
      loader.pause();
      await h.until(loader, ["submitted"]);
      await h.frames(3);
      let stale;
      for (const step of steps) {
        loader.configure({ preset, ...config, ...step });
        if (staleRead) stale = serialize();
        await h.frames(3);
      }
      const root = rootOf();
      const fills = root
        ? [...root.querySelectorAll("[fill]")].map((n) => n.getAttribute("fill"))
        : [];
      const discs = root
        ? [...root.querySelectorAll("span span")].map((disc) => {
            const style = getComputedStyle(disc);
            return [style.backgroundColor, style.backgroundImage];
          })
        : [];
      window.__current = loader;
      return {
        dom: serialize(),
        stale,
        fills,
        discs,
        state: loader.getState(),
        config: loader.getConfig(),
      };
    },
    request,
  );
}

async function shot(page, size) {
  return decodePng(
    await page.screenshot({ clip: { x: 8, y: 8, width: size, height: size } }),
  );
}
const samePixels = (a, b) => Buffer.compare(a.pixels, b.pixels) === 0;
const pixelHash = (png) =>
  createHash("sha256").update(png.pixels).digest("hex").slice(0, 16);

async function engineRun(name, origin) {
  const browser = await playwright[name].launch();
  const context = await browser.newContext({
    viewport: { width: 400, height: 300 },
    deviceScaleFactor: 1,
  });
  const open = async (pkg, csp = "strict") => {
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(String(error)));
    await page.goto(
      `${origin}/page?${new URLSearchParams({ pkg, csp, mode: "inspect" })}`,
    );
    await page.waitForFunction(() => window.__ready === true);
    page.errors = errors;
    return page;
  };
  const base = await open("baseline");
  const cand = await open("pkg");
  const tally = { checks: 0, failures: [] };
  const check = (ok, label, details) => {
    tally.checks++;
    if (!ok) tally.failures.push({ label, details });
  };
  const negatives = [];
  const negative = (rejected, label) => negatives.push({ label, rejected });

  // Q7-A: default equivalence (omitted, and color then removal).
  let defaultCases = 0;
  for (const preset of presets)
    for (const size of sizes)
      for (const [bgName, background] of Object.entries(backgrounds))
        for (const config of poses) {
          const request = { preset, size, config, steps: [], background };
          const a = await render(base, request);
          const aPng = await shot(base, size);
          const b = await render(cand, request);
          const bPng = await shot(cand, size);
          const removed = await render(cand, {
            ...request,
            steps: [{ appearance: { baseColor: "#3366CC" } }, {}],
          });
          const rPng = await shot(cand, size);
          const label = `${preset} ${size}px ${bgName} ${JSON.stringify(config)}`;
          check(a.state.status === "submitted", `baseline submitted ${label}`);
          check(b.dom === a.dom, `Q7-A default DOM/CSSOM ${label}`);
          check(samePixels(aPng, bPng), `Q7-A default pixels ${label}`);
          check(removed.dom === a.dom, `Q7-A removal DOM/CSSOM ${label}`);
          check(samePixels(aPng, rPng), `Q7-A removal pixels ${label}`, {
            base: pixelHash(aPng),
            removed: pixelHash(rPng),
          });
          check(
            !Object.hasOwn(b.config, "appearance") &&
              !Object.hasOwn(removed.config, "appearance"),
            `Q7-A normalized omission ${label}`,
          );
          defaultCases++;
          // NC: incorrect default restoration (no removal step).
          if (size === 120 && bgName === "light" && !config.object) {
            const kept = await render(cand, {
              ...request,
              steps: [{ appearance: { baseColor: "#3366CC" } }],
            });
            const kPng = await shot(cand, size);
            negative(
              kept.dom !== a.dom && !samePixels(aPng, kPng),
              `incorrect default restoration rejected (${preset})`,
            );
            // NC: hidden output (withdrawn before capture).
            await cand.evaluate(() => window.__current.hide());
            const hPng = await shot(cand, size);
            negative(
              !samePixels(aPng, hPng),
              `hidden output rejected (${preset})`,
            );
          }
        }

  // Q7-B: explicit roles against the oracle; geometry unchanged.
  let explicitCases = 0;
  for (const preset of presets)
    for (const color of colors)
      for (const config of poses) {
        const size = 120;
        const background = backgrounds.light;
        const request = { preset, size, config, steps: [], background };
        const a = await render(base, request);
        const b = await render(cand, {
          ...request,
          steps: [{ appearance: { baseColor: color.toLowerCase() } }],
        });
        const png = await shot(cand, size);
        const roles = oracle(preset, color);
        const expected = roles.map(hex);
        const label = `${preset} ${color} ${JSON.stringify(config)}`;
        check(
          b.config.appearance?.baseColor === color,
          `Q7-B normalized ${label}`,
        );
        check(
          geometryOf(b.dom) === geometryOf(a.dom),
          `Q7-B geometry, depth order and culling ${label}`,
        );
        if (preset === "orbit") {
          const rgb = roles.map(rgbText);
          const ordered = (image) => {
            let at = 0;
            for (const value of rgb) {
              at = image.indexOf(value, at);
              if (at < 0) return false;
              at += value.length;
            }
            return true;
          };
          check(
            b.discs.length === 8 &&
              b.discs.every(
                ([c, image]) =>
                  c === rgb[2] &&
                  image.startsWith("radial-gradient(") &&
                  ordered(image),
              ),
            `Q7-B Orbit computed paint ${label}`,
            b.discs[0],
          );
          // Stop locations and center are kept: the gradient text only
          // differs from the default in its colors.
          const strip = (s) => s.replace(/rgb\([^)]*\)/g, "C");
          const defaultImage = a.discs?.[0]?.[1];
          if (defaultImage !== undefined)
            check(
              strip(b.discs[0][1]) === strip(defaultImage),
              `Q7-B Orbit gradient geometry ${label}`,
              [b.discs[0][1], defaultImage],
            );
          if (color === "#3366CC" && !config.object) {
            const wrong = oracle(preset, color, {
              ...weights,
              orbit: [54, 25, 0, -27, -45],
            }).map(rgbText);
            negative(
              !b.discs.every(([, image]) => wrong.every((v) => image.includes(v))),
              "incorrect role rejected (orbit)",
            );
          }
        } else {
          check(
            b.dom === mapRoles(preset, a.dom, expected),
            `Q7-B role-mapped DOM ${label}`,
          );
          check(
            b.fills.length > 0 && b.fills.every((f) => expected.includes(f)),
            `Q7-B role fills ${label}`,
          );
          if (color === "#3366CC" && !config.object) {
            const perturbed = { ...weights };
            perturbed[preset] = weights[preset].map((w, i) =>
              i === 0 ? w + 1 : w,
            );
            const wrong = oracle(preset, color, perturbed).map(hex);
            negative(
              b.dom !== mapRoles(preset, a.dom, wrong),
              `incorrect role rejected (${preset})`,
            );
          }
        }
        // Pixels: exact role colors present; no exact default role pixels.
        const seen = new Set();
        const legacy = new Set((defaults[preset] ?? []).map((v) => v.toUpperCase()));
        let stale = 0;
        for (let i = 0; i < png.pixels.length; i += 4) {
          const value = hex([png.pixels[i], png.pixels[i + 1], png.pixels[i + 2]]);
          if (expected.includes(value)) seen.add(value);
          if (legacy.has(value) && !expected.includes(value)) stale++;
        }
        check(seen.size > 0, `Q7-B role pixels ${label}`);
        check(stale === 0, `Q7-B no default pixels ${label}`, stale);
        explicitCases++;
      }

  // NC: stale publication. The DOM read synchronously after configure still
  // shows the previous color; the role comparator must reject it.
  for (const preset of ["block", "helix"]) {
    const a = await render(base, {
      preset,
      size: 120,
      config: {},
      steps: [],
      background: backgrounds.light,
    });
    const b = await render(cand, {
      preset,
      size: 120,
      config: {},
      steps: [
        { appearance: { baseColor: "#FF0000" } },
        { appearance: { baseColor: "#0000FF" } },
      ],
      background: backgrounds.light,
      staleRead: true,
    });
    const blue = mapRoles(preset, a.dom, oracle(preset, "#0000FF").map(hex));
    check(b.dom === blue, `NC baseline: fresh publication accepted (${preset})`);
    negative(b.stale !== blue, `stale publication rejected (${preset})`);
  }

  // Q7-C: a second same-origin document under strict CSP.
  const frameResult = await cand.evaluate(async (origin) => {
    const frame = document.createElement("iframe");
    frame.style.cssText = "position:absolute;left:150px;top:0;width:200px;height:150px;border:0";
    const loaded = new Promise((r) => frame.addEventListener("load", r, { once: true }));
    frame.src = `${origin}/page?pkg=pkg&csp=strict&mode=inspect`;
    document.body.append(frame);
    await loaded;
    const w = frame.contentWindow;
    while (w.__ready !== true) await new Promise((r) => setTimeout(r, 10));
    const h = w.__harness;
    const slot = h.slot({ width: 120, height: 120 });
    const loader = w.L.createLoader({
      container: slot,
      config: { preset: "crystal", appearance: { baseColor: "#2A9D8F" } },
    });
    loader.show();
    await h.until(loader, ["submitted", "failed"]);
    await h.frames(3);
    let root = null;
    for (const [host, r] of h.shadows) if (host.parentNode === slot) root = r;
    const fills = [...root.querySelectorAll("[fill]")].map((n) => n.getAttribute("fill"));
    const status = loader.getState().status;
    loader.destroy();
    frame.remove();
    return { status, fills, errors: h.errors.slice() };
  }, origin);
  const crystal = oracle("crystal", "#2A9D8F").map(hex);
  check(
    frameResult.status === "submitted" &&
      frameResult.fills.length > 0 &&
      frameResult.fills.every((f) => crystal.includes(f)),
    "Q7-C second document renders oracle roles",
    frameResult,
  );
  check(base.errors.length + cand.errors.length === 0, "no page errors", [
    ...base.errors,
    ...cand.errors,
  ]);
  const version = browser.version();
  await browser.close();
  return {
    engine: name,
    version,
    viewport: "400x300",
    deviceScaleFactor: 1,
    defaultCases,
    explicitCases,
    checks: tally.checks,
    failures: tally.failures,
    negativeControls: negatives,
  };
}

const { dir, manifest } = await privatePackage();
const server = await startServer({
  packageDir: dir,
  testBuildDir: dir,
  baseline: baselineEntry,
});
const sha = async (path) =>
  createHash("sha256").update(await readFile(path)).digest("hex");
const report = {
  study: "Phase 8F-3 Q7 appearance correctness",
  baseline: { entry: await sha(baselineEntry) },
  candidate: {
    entry: await sha(`${dir}dist/index.js`),
    tarball: manifest.tarball.sha256,
  },
  logicalTick: 0,
  poses,
  sizes,
  backgrounds,
  colors,
  engines: [],
};
try {
  for (const name of engines) {
    const result = await engineRun(name, server.origins[0]);
    report.engines.push(result);
    const rejected = result.negativeControls.filter((n) => n.rejected).length;
    console.log(
      `${name} ${result.version}: ${result.checks - result.failures.length}/${result.checks} checks, ` +
        `${result.defaultCases} default and ${result.explicitCases} explicit cases, ` +
        `negative controls rejected ${rejected}/${result.negativeControls.length}`,
    );
    for (const failure of result.failures.slice(0, 10))
      console.log(`  FAIL ${failure.label} ${JSON.stringify(failure.details ?? "")}`);
  }
} finally {
  await server.close();
}
if (outFile) await writeFile(outFile, `${JSON.stringify(report, null, 2)}\n`);
const failed =
  report.engines.some((e) => e.failures.length) ||
  report.engines.some((e) => e.negativeControls.some((n) => !n.rejected));
process.exitCode = failed ? 1 : 0;
