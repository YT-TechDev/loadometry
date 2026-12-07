import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { release, type } from "node:os";
import { resolve } from "node:path";
import { exposeSvg, loadControl, waitForMounts } from "./svg.mjs";

function git(...args) {
  return execFileSync("git", args, { encoding: "utf8" }).trim();
}

export async function captureSvg(page, browser, origin) {
  const destination = process.env.LOADOMETRY_SVG_CAPTURE;
  if (!destination)
    throw new Error("Set LOADOMETRY_SVG_CAPTURE to a local output directory");
  const revision = git("rev-parse", "HEAD");
  const tree = git("rev-parse", "HEAD^{tree}");
  const sourceStatus = git("status", "--porcelain=v1");
  if (sourceStatus && !process.env.LOADOMETRY_SVG_SOURCE)
    throw new Error(
      "Identify the pre-commit source with LOADOMETRY_SVG_SOURCE or capture from a clean checkout",
    );
  await mkdir(destination, { recursive: true });
  const path = (name) => resolve(destination, name);

  const demoScript = "**/dist/test/browser/svg-demo.js";
  await page.route(demoScript, (route) =>
    route.fulfill({ contentType: "text/javascript", body: "export {};" }),
  );
  await page.goto(`${origin}/svg`);
  const evaluator = await loadControl(page);
  const slots = await page.evaluate(async () => {
    globalThis.captureHosts = [...document.querySelectorAll(".slot")].map(
      (slot) => {
        const { width, height } = slot.getBoundingClientRect();
        const curve =
          slot.dataset.curve === "Linear" ? "Linear" : "EaseInOutSine";
        const motion = { h: 0.5, g: 0.75, duration: 1_500_000, curve };
        const fixture = svgControl.create(slot, motion, width, height);
        if (slot.id === "fractional") fixture.host.theme("violet");
        fixture.host.show();
        return { id: slot.id, width, height, motion, fixture };
      },
    );
    await Promise.resolve();
    return captureHosts.map(({ id, width, height, motion }) => ({
      id,
      width,
      height,
      motion,
    }));
  });
  const phases = [
    { label: "assembled", ms: 10, caption: "Assembled · p = 0" },
    { label: "outward", ms: 760, caption: "Outward · p = 0.50" },
    { label: "maximum", ms: 1510, caption: "Maximum separation · p = 1" },
    { label: "return", ms: 2635, caption: "Return · p = 0.25" },
    { label: "reduced", ms: 2810, caption: "Reduced motion · static" },
  ];
  for (const { label, ms, caption } of phases) {
    if (label === "reduced")
      await page.emulateMedia({ reducedMotion: "reduce" });
    await page.evaluate(
      ({ ms, caption, label }) => {
        for (const { fixture } of captureHosts) {
          if (label === "reduced") fixture.notify({ preference: "reduce" });
          fixture.fire(ms);
        }
        document.querySelector("#status").value = caption;
      },
      { ms, caption, label },
    );
    await waitForMounts(page, slots.length);
    await page.screenshot({ path: path(`phase-${label}.png`) });
    if (label === "maximum") {
      for (const { id } of slots)
        await page
          .locator(`#${id}`)
          .screenshot({ path: path(`slot-${id}.png`) });
    }
  }
  await page.evaluate(() => {
    for (const { fixture } of captureHosts) fixture.host.destroy();
  });

  await page.unroute(demoScript);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto(`${origin}/svg`);
  await waitForMounts(page, slots.length);
  await exposeSvg(page, "#wide");
  const environment = await page.evaluate(() => ({
    userAgent: navigator.userAgent,
    dpr: devicePixelRatio,
    viewport: [innerWidth, innerHeight],
    supportsReducedMotion: typeof matchMedia === "function",
  }));
  const start = await page.evaluate(() => performance.now());
  const frames = [];
  for (let index = 0; index < 8; index++) {
    const before = await page.evaluate(() => ({
      ms: performance.now(),
      path: svgUnderTest.firstElementChild.getAttribute("d"),
    }));
    const name = `live-${index + 1}.png`;
    const image = await page.screenshot({ path: path(name) });
    const after = await page.evaluate(() => performance.now());
    const digest = (value) => createHash("sha256").update(value).digest("hex");
    frames.push({
      name,
      screenshotStartMs: before.ms - start,
      screenshotEndMs: after - start,
      precedingPathSha256: digest(before.path),
      screenshotSha256: digest(image),
    });
    if (index < 7) await new Promise((done) => setTimeout(done, 160));
  }
  assert.ok(
    new Set(frames.map((frame) => frame.precedingPathSha256)).size >= 6,
  );
  assert.ok(new Set(frames.map((frame) => frame.screenshotSha256)).size >= 6);
  const manifest = {
    source: {
      head: revision,
      tree,
      worktree: sourceStatus,
      preCommitSource: process.env.LOADOMETRY_SVG_SOURCE || null,
    },
    environment: {
      os: type(),
      kernel: release(),
      chromium: browser.version(),
      ...environment,
    },
    evaluator: {
      identity: "ordinary private Rust/Wasm experiment",
      ...evaluator,
    },
    fitCoefficient: 0.9,
    slots,
    phases: phases.map(({ label, ms, caption }) => ({
      file: `phase-${label}.png`,
      clockMs: ms,
      originMs: 10,
      caption,
      evaluatorInput:
        label === "reduced" ? { phase: 0 } : { ticks: (ms - 10) * 1000 },
    })),
    frames,
    method:
      "Headless Playwright Chromium PNGs. The deterministic frames use the prototype's markup and CSS with a test Host clock. Live frames use the unmodified demo entry with native rAF. Path hashes are sampled immediately before screenshots and are not presentation timestamps.",
  };
  await writeFile(
    path("manifest.json"),
    `${JSON.stringify(manifest, null, 2)}\n`,
  );
  console.log(
    JSON.stringify({
      directory: destination,
      revision,
      tree,
      frames: frames.length,
    }),
  );
}
