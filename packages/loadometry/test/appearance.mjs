// Phase 8F-3 packed-package appearance acceptance (ADR-0011): explicit roles
// against an independent integer oracle in the DOM, CSSOM and pixels, exact
// default restoration, strict CSP, paint-only updates on both factories, and
// hidden, replaced and retired activations. Runs under item 1 of
// acceptance.mjs. The fixed-baseline comparison (Q7) and the visual review
// set live in research/experiments/v020-8f3-appearance.
import { expect, open, presets } from "./common.mjs";
import { decodePng } from "./png.mjs";

/** The accepted rule and table, restated independently of the package. */
const weights = {
  block: [0, 26, -30],
  orbit: [54, 26, 0, -27, -45],
  helix: [-26, -10, 12, 32],
  crystal: [-35, 0, 22, -12, 44, 9],
  wave: [-25, -8, 22, 10],
  particle: [-30, -12, 20, 6],
};
export function oracleRoles(preset, base) {
  const channels = [1, 3, 5].map((i) => Number.parseInt(base.substr(i, 2), 16));
  return weights[preset].map((weight) => {
    const m = Math.abs(weight);
    const anchor = weight > 0 ? 255 : 0;
    return channels.map((c) => {
      const scaled = (100 - m) * c + m * anchor + 50;
      return (scaled - (scaled % 100)) / 100;
    });
  });
}
export const hex = (rgb) =>
  `#${rgb.map((v) => v.toString(16).padStart(2, "0")).join("").toUpperCase()}`;

/** The legacy default palettes, as the baseline source declares them. */
export const defaults = {
  block: ["#168b85", "#55c7ad", "#236375"],
  helix: ["#a13268", "#c94b7e", "#e46a97", "#f28aab"],
  crystal: ["#095793", "#238ac7", "#57bfe7", "#1278b1", "#8fd9f0", "#3d9cd1"],
  wave: ["#bb680e", "#d38713", "#efa924", "#e29a1d"],
  particle: ["#47761c", "#638f20", "#9ab338", "#7ca127"],
};

/** Page helpers, installed once per page. */
async function install(page) {
  await page.evaluate(() => {
    const h = window.__harness;
    window.__violations = [];
    document.addEventListener("securitypolicyviolation", (event) =>
      window.__violations.push(event.violatedDirective),
    );
    // Playwright's WebKit screenshots inject an inline style element, which
    // a strict page reports as a violation. Each package step therefore
    // drains the journal on entry and must leave it empty on exit.
    h.drain = () => window.__violations.splice(0);
    window.__packageViolations = [];
    h.settle = () => window.__packageViolations.push(...h.drain());
    // The closed shadow root of the mount the package appended to `slot`.
    h.rootOf = (slot) => {
      for (const [host, root] of h.shadows)
        if (host.parentNode === slot) return root;
      return null;
    };
    // Light DOM plus the owned shadow tree, including inline declarations.
    h.serialize = (slot) =>
      `${slot.innerHTML}||${h.rootOf(slot)?.innerHTML ?? "<none>"}`;
    h.paint = (slot) => {
      const root = h.rootOf(slot);
      if (!root) return null;
      const fills = [...root.querySelectorAll("[fill]")].map((node) =>
        node.getAttribute("fill"),
      );
      const discs = [...root.querySelectorAll("span span")].map((disc) => {
        const style = getComputedStyle(disc);
        return [style.backgroundColor, style.backgroundImage];
      });
      return { fills, discs };
    };
  });
}

const colors = ["#3366cc", "#000000", "#FFFFFF", "#ff0000", "#8B5CF6"];

export async function appearanceChecks(check, context, origin) {
  await check(
    1,
    "appearance: explicit roles, exact default restoration, strict CSP (six presets, both factories)",
    async () => {
      const page = await open(context, origin, {
        mode: "inspect",
        csp: "strict",
      });
      await install(page);
      const details = {};
      for (const [index, preset] of presets.entries()) {
        const clip = { x: 10, y: 10 + index * 130, width: 120, height: 120 };
        const run = await page.evaluate(
          async ({ preset, clip, colors, factory }) => {
            const h = window.__harness;
            h.drain();
            const create = window.L[factory];
            const slot = h.slot({
              left: clip.x,
              top: clip.y,
              width: clip.width,
              height: clip.height,
            });
            const config = { preset };
            const loader = create({ container: slot, config });
            // Paused while pending: the held frame is logical tick 0.
            loader.show();
            loader.pause();
            await h.until(loader, ["submitted"]);
            await h.frames(3);
            window.__current = { loader, slot, config };
            const states = [];
            const record = () => ({
              dom: h.serialize(slot),
              paint: h.paint(slot),
              config: loader.getConfig(),
              state: loader.getState(),
            });
            states.push(record());
            for (const baseColor of colors) {
              loader.configure({ ...config, appearance: { baseColor } });
              await h.frames(3);
              states.push(record());
            }
            h.settle();
            return states;
          },
          {
            preset,
            clip,
            colors,
            factory: index % 2 ? "createCameraLoader" : "createLoader",
          },
        );
        // Before removal: a screenshot of the default and of the last color.
        const explicit = decodePng(await page.screenshot({ clip }));
        const removed = await page.evaluate(async () => {
          const h = window.__harness;
          h.drain();
          const { loader, slot, config } = window.__current;
          loader.configure({ ...config, appearance: undefined });
          await h.frames(3);
          h.settle();
          return { dom: h.serialize(slot), paint: h.paint(slot) };
        });
        const restored = decodePng(await page.screenshot({ clip }));
        const [initial] = run;
        expect(
          removed.dom === initial.dom,
          `${preset}: removal restores the exact default DOM and declarations`,
        );
        // A fresh default loader at the same held tick, for pixel equality.
        const fresh = await page.evaluate(
          async ({ preset, clip }) => {
            const h = window.__harness;
            h.drain();
            const { loader } = window.__current;
            loader.destroy();
            const slot = h.slot({
              left: clip.x,
              top: clip.y,
              width: clip.width,
              height: clip.height,
            });
            const other = window.L.createLoader({
              container: slot,
              config: { preset },
            });
            other.show();
            other.pause();
            await h.until(other, ["submitted"]);
            await h.frames(3);
            window.__current = { loader: other };
            h.settle();
            return h.serialize(slot);
          },
          { preset, clip },
        );
        const baseline = decodePng(await page.screenshot({ clip }));
        await page.evaluate(() => window.__current.loader.destroy());
        expect(fresh === initial.dom, `${preset}: default DOM is reproducible`);
        expect(
          Buffer.compare(baseline.pixels, restored.pixels) === 0,
          `${preset}: restored pixels equal a fresh default rendering`,
        );
        expect(
          Buffer.compare(explicit.pixels, restored.pixels) !== 0,
          `${preset}: negative control, explicit pixels differ`,
        );
        for (let step = 1; step < run.length; step++) {
          const baseColor = colors[step - 1];
          const roles = oracleRoles(preset, baseColor);
          const expected = roles.map(hex);
          const { dom, paint, config, state } = run[step];
          expect(state.status === "submitted", `${preset}: still submitted`);
          expect(
            config.appearance?.baseColor === baseColor.toUpperCase(),
            `${preset}: normalized color`,
            config.appearance,
          );
          if (preset === "orbit") {
            const rgb = roles.map((c) => `rgb(${c.join(", ")})`);
            const ordered = (image) => {
              let at = 0;
              for (const value of rgb) {
                at = image.indexOf(value, at);
                if (at < 0) return false;
                at += value.length;
              }
              return true;
            };
            const gradient = paint.discs.every(
              ([color, image]) =>
                color === rgb[2] &&
                image.startsWith("radial-gradient(") &&
                ordered(image),
            );
            expect(
              paint.discs.length > 0 && gradient,
              `orbit ${baseColor}: computed disc paint follows the oracle`,
              { discs: paint.discs.slice(0, 1), rgb },
            );
            expect(dom !== initial.dom, "orbit: declarations changed");
          } else {
            // The held frame is the same: exactly the default DOM with each
            // default role replaced by its explicit counterpart.
            let mapped = initial.dom;
            defaults[preset].forEach((value, role) => {
              mapped = mapped.replaceAll(
                `fill="${value}"`,
                `fill="\u0000${role}"`,
              );
            });
            expected.forEach((value, role) => {
              mapped = mapped.replaceAll(`fill="\u0000${role}"`, `fill="${value}"`);
            });
            expect(
              dom === mapped,
              `${preset} ${baseColor}: explicit DOM is the role-mapped default DOM`,
            );
            expect(
              paint.fills.every((fill) => expected.includes(fill)),
              `${preset} ${baseColor}: fills are oracle roles`,
            );
          }
        }
        // Pixels of the last explicit color: some exact role pixels, and no
        // exact default-palette pixels remain.
        const last = oracleRoles(preset, colors.at(-1)).map(hex);
        const seen = new Set();
        const legacy = new Set((defaults[preset] ?? []).map((v) => v.toUpperCase()));
        let stale = 0;
        for (let i = 0; i < explicit.pixels.length; i += 4) {
          const value = hex([
            explicit.pixels[i],
            explicit.pixels[i + 1],
            explicit.pixels[i + 2],
          ]);
          if (last.includes(value)) seen.add(value);
          if (legacy.has(value)) stale++;
        }
        expect(seen.size > 0, `${preset}: explicit role pixels are present`);
        expect(stale === 0, `${preset}: no default palette pixels remain`);
        details[preset] = { rolePixels: [...seen].length };
      }
      const violations = await page.evaluate(() => window.__packageViolations);
      expect(violations.length === 0, "no CSP violations", violations);
      expect(page.pageErrors.length === 0, "no page errors", page.pageErrors);
      await page.close();
      return details;
    },
  );

  await check(
    1,
    "appearance: hidden, suspended, replaced and destroyed activations write no stale paint",
    async () => {
      const page = await open(context, origin, { mode: "inspect" });
      await install(page);
      const result = await page.evaluate(async () => {
        const h = window.__harness;
        const out = {};
        const slot = h.slot({ width: 120, height: 120 });
        const loader = window.L.createCameraLoader({
          container: slot,
          config: { preset: "helix", object: { count: 6 } },
        });
        // Hidden: the configured color is held, nothing is written.
        loader.configure({
          preset: "helix",
          object: { count: 6 },
          appearance: { baseColor: "#224466" },
        });
        out.hiddenChildren = slot.childNodes.length;
        loader.show();
        await h.until(loader, ["submitted"]);
        await h.frames(2);
        out.firstFills = [...new Set(h.paint(slot).fills)].sort();
        // A color edit followed by a synchronous hide: no publication.
        loader.configure({
          preset: "helix",
          object: { count: 6 },
          appearance: { baseColor: "#AA0000" },
        });
        loader.hide();
        await h.frames(3);
        out.afterHide = slot.childNodes.length;
        // Show again: the newest configuration only.
        loader.show();
        await h.until(loader, ["submitted"]);
        await h.frames(2);
        out.showFills = [...new Set(h.paint(slot).fills)].sort();
        // Suspended (zero size): no writes until drawable. Paused first, so
        // the held frame is the only reason the DOM could change.
        loader.pause();
        await h.frames(3);
        slot.style.width = "0px";
        await h.frames(3);
        // A zero-size activation is suspended and withdrawn; it must stay so.
        const before = h.serialize(slot);
        out.suspendedChildren = slot.childNodes.length;
        loader.configure({
          preset: "helix",
          object: { count: 6 },
          appearance: { baseColor: "#00AA00" },
        });
        await h.frames(3);
        out.suspended = loader.getState().status;
        out.suspendedUnchanged = h.serialize(slot) === before;
        slot.style.width = "120px";
        await h.until(loader, ["submitted"]);
        await h.frames(3);
        out.resumedFills = [...new Set(h.paint(slot).fills)].sort();
        // Structural replacement with a new color.
        loader.configure({
          preset: "helix",
          object: { count: 9 },
          appearance: { baseColor: "#0000AA" },
        });
        await h.until(loader, ["submitted"]);
        await h.frames(3);
        out.replacedFills = [...new Set(h.paint(slot).fills)].sort();
        out.replacedCount = h.paint(slot).fills.length;
        out.mounts = slot.childNodes.length;
        loader.destroy();
        out.destroyedChildren = slot.childNodes.length;
        return out;
      });
      const roles = (color) => oracleRoles("helix", color).map(hex).sort();
      const subset = (fills, color) =>
        fills.length > 0 && fills.every((fill) => roles(color).includes(fill));
      expect(result.hiddenChildren === 0, "hidden: nothing written", result);
      expect(subset(result.firstFills, "#224466"), "first frame color", result);
      expect(result.afterHide === 0, "hide withdraws synchronously", result);
      expect(subset(result.showFills, "#AA0000"), "show uses newest", result);
      expect(
        result.suspended === "suspended" &&
          result.suspendedUnchanged &&
          result.suspendedChildren === 0,
        "suspended: no writes",
        result,
      );
      expect(subset(result.resumedFills, "#00AA00"), "resume paints", result);
      expect(
        subset(result.replacedFills, "#0000AA") &&
          result.replacedCount === 9 &&
          result.mounts === 1,
        "replacement paints its first frame",
        result,
      );
      expect(result.destroyedChildren === 0, "destroy withdraws", result);
      await page.close();
      return result;
    },
  );
}
