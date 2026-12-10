// Item 8: S-1 renderer tests for the six presets (ADR-0009). Pages use the
// extracted packed tarball. Strict policy: style-src 'self' (no
// 'unsafe-inline') with script-src 'self' 'wasm-unsafe-eval'.
import { createHash } from "node:crypto";
import { expect, open, presets, screenshotInk } from "./common.mjs";
import { decodePng } from "./png.mjs";

const viewport = { width: 1000, height: 700 };
const cell = (index) => ({
  left: (index % 3) * 250,
  top: Math.floor(index / 3) * 170,
});
const clip = (index, width = 240, height = 160) => ({
  x: cell(index).left,
  y: cell(index).top,
  width,
  height,
});
const pixelHash = (png) =>
  createHash("sha256").update(decodePng(png).pixels).digest("hex");

/** Shows all six presets in a grid and returns their statuses. */
async function showGrid(page) {
  return page.evaluate(async (presets) => {
    const h = window.__harness;
    window.__loaders = presets.map((preset, index) =>
      window.L.createLoader({
        container: h.slot({
          left: (index % 3) * 250,
          top: Math.floor(index / 3) * 170,
        }),
        config: { preset },
      }),
    );
    for (const loader of window.__loaders) loader.show();
    const states = [];
    for (const loader of window.__loaders)
      states.push((await h.until(loader, ["submitted", "failed"])).status);
    await h.frames(3);
    return states;
  }, presets);
}

async function gridShots(page) {
  const shots = [];
  for (let index = 0; index < presets.length; index++)
    shots.push(await page.screenshot({ clip: clip(index) }));
  return shots;
}

/** Former style attribute values (main c68301b), for the reference elements. */
const formerStyles = {
  svgMount:
    "display:block;width:100%;height:100%;contain:strict;overflow:hidden;pointer-events:none",
  svgRoot: "display:block;overflow:hidden;pointer-events:none",
  orbitMount:
    "display:block;position:relative;width:100%;height:100%;contain:strict;overflow:hidden;pointer-events:none",
  orbitLayer: "position:absolute;inset:0;overflow:hidden",
  sphere:
    "position:absolute;top:0;left:0;border-radius:50%;background:#8b5cf6 radial-gradient(circle at 34% 29%,#d8c9ff 0%,#a180ff 29%,#8b5cf6 49%,#5134a1 79%,#37216d 100%)",
};

/** Effective styles of the loader nodes, read through recorded shadow roots. */
async function effectiveStyles(page, compareFormer) {
  return page.evaluate(
    ({ formerStyles, compareFormer }) => {
      const h = window.__harness;
      const pick = (element, names) => {
        const style = getComputedStyle(element);
        return Object.fromEntries(
          names.map((name) => [name, style.getPropertyValue(name)]),
        );
      };
      const all = (element) => {
        const style = getComputedStyle(element);
        const values = {};
        for (let index = 0; index < style.length; index++)
          values[style[index]] = style.getPropertyValue(style[index]);
        return values;
      };
      // The reference disc re-parses the serialized transform, which WebKit
      // rounds; matrices are compared to 1e-3 px, all other values exactly.
      const numbers = (value) =>
        (value ?? "").match(/-?[0-9.]+(e-?[0-9]+)?/g)?.map(Number) ?? [];
      const equal = (name, a, b) => {
        if (a === b) return true;
        if (name !== "transform") return false;
        const [x, y] = [numbers(a), numbers(b)];
        return (
          x.length === y.length &&
          x.every((value, index) => Math.abs(value - y[index]) <= 1e-3)
        );
      };
      const differences = (actual, reference) =>
        Object.keys({ ...actual, ...reference })
          .filter((name) => !equal(name, actual[name], reference[name]))
          .map((name) => `${name}: ${actual[name]} | ${reference[name]}`);
      const mountNames = [
        "display",
        "position",
        "width",
        "height",
        "contain",
        "overflow",
        "pointer-events",
      ];
      const results = [];
      for (const loader of window.__loaders) {
        const slot = window.__slots[results.length];
        const mount = slot.firstElementChild;
        const root = h.shadows.find(([host]) => host === mount)?.[1];
        const orbit = mount.hasAttribute("data-loadometry-orbit");
        const entry = {
          status: loader.getState().status,
          surface: orbit ? "orbit" : "svg",
          attributes: {
            ariaHidden: mount.getAttribute("aria-hidden"),
            inert: mount.hasAttribute("inert"),
            styleAttributeParsed: mount.getAttribute("style") !== null,
          },
          mount: pick(mount, mountNames),
        };
        let reference;
        if (compareFormer) {
          // Reference nodes styled by the former attribute, in an identical slot.
          const twin = h.slot({ left: 760, top: 0 });
          reference = document.createElement("span");
          reference.setAttribute(
            "style",
            orbit ? formerStyles.orbitMount : formerStyles.svgMount,
          );
          reference.setAttribute("aria-hidden", "true");
          reference.setAttribute("inert", "");
          twin.append(reference);
          entry.mountDifferences = differences(all(mount), all(reference));
        }
        if (orbit) {
          const layer = root.firstElementChild;
          entry.layer = pick(layer, [
            "position",
            "top",
            "right",
            "bottom",
            "left",
            "overflow",
          ]);
          entry.discs = [...layer.children].map((disc) =>
            pick(disc, [
              "position",
              "top",
              "left",
              "border-top-left-radius",
              "background-color",
              "background-image",
              "width",
              "height",
              "transform",
            ]),
          );
          if (compareFormer) {
            const shadow = reference.attachShadow({ mode: "open" });
            const refLayer = document.createElement("span");
            refLayer.setAttribute("style", formerStyles.orbitLayer);
            shadow.append(refLayer);
            entry.layerDifferences = differences(all(layer), all(refLayer));
            entry.discDifferences = [...layer.children].map((disc) => {
              const refDisc = document.createElement("span");
              const inline = ["width", "height", "transform"]
                .map((name) => `${name}:${disc.style.getPropertyValue(name)}`)
                .join(";");
              refDisc.setAttribute("style", `${formerStyles.sphere};${inline}`);
              refLayer.append(refDisc);
              const result = differences(all(disc), all(refDisc));
              return result;
            });
          }
        } else {
          const svg = root.querySelector("svg");
          entry.root = pick(svg, [
            "display",
            "overflow",
            "pointer-events",
            "width",
            "height",
          ]);
          if (compareFormer) {
            const shadow = reference.attachShadow({ mode: "open" });
            const refSvg = document.createElementNS(
              "http://www.w3.org/2000/svg",
              "svg",
            );
            refSvg.setAttribute("width", "100%");
            refSvg.setAttribute("height", "100%");
            refSvg.setAttribute("style", formerStyles.svgRoot);
            shadow.append(refSvg);
            entry.rootDifferences = differences(all(svg), all(refSvg));
          }
        }
        if (reference) reference.parentNode.remove();
        results.push(entry);
      }
      return results;
    },
    { formerStyles, compareFormer },
  );
}

export async function strictCspItems(check, browser, origin, { baseline }) {
  const reduced = await browser.newContext({
    viewport,
    reducedMotion: "reduce",
  });
  const motion = await browser.newContext({
    viewport,
    reducedMotion: "no-preference",
  });
  try {
    await check(
      8,
      "static pose under strict CSP equals the unrestricted policy and pre-S-1 output",
      async () => {
        const variants = [
          ["pkg", "strict"],
          ["pkg", "none"],
        ];
        if (baseline)
          variants.push(["baseline", "none"], ["baseline", "strict"]);
        const runs = {};
        for (const [pkg, csp] of variants) {
          const page = await open(reduced, origin, { pkg, csp });
          const states = await showGrid(page);
          const shots = await gridShots(page);
          runs[`${pkg}/${csp}`] = {
            states,
            hashes: shots.map(pixelHash),
            ink: await Promise.all(
              shots.map(
                async (shot) => (await import("./png.mjs")).ink(shot).count,
              ),
            ),
          };
          await page.close();
        }
        const strict = runs["pkg/strict"];
        const open_ = runs["pkg/none"];
        expect(
          strict.states.every((status) => status === "submitted"),
          "strict statuses",
          strict.states,
        );
        expect(
          strict.ink.every((count) => count > 200),
          "strict ink",
          strict.ink,
        );
        expect(
          JSON.stringify(strict.hashes) === JSON.stringify(open_.hashes),
          "strict differs from unrestricted",
          runs,
        );
        const summary = {
          presets,
          strictInk: strict.ink,
          identicalToUnrestricted: strict.hashes.map(
            (hash, index) => hash === open_.hashes[index],
          ),
        };
        if (baseline) {
          const former = runs["baseline/none"];
          summary.identicalToPreS1 = open_.hashes.map(
            (hash, index) => hash === former.hashes[index],
          );
          expect(
            summary.identicalToPreS1.every(Boolean),
            "differs from pre-S-1 attribute styles",
            summary,
          );
          const control = runs["baseline/strict"];
          summary.negativeControl = {
            states: control.states,
            ink: control.ink,
            identicalToUnrestricted: control.hashes.map(
              (hash, index) => hash === former.hashes[index],
            ),
          };
          expect(
            summary.negativeControl.identicalToUnrestricted.some(
              (same) => !same,
            ),
            "negative control: pre-S-1 output was unaffected by strict CSP",
            summary.negativeControl,
          );
        }
        return summary;
      },
    );

    await check(
      8,
      "effective mount, root and Orbit disc styles under strict CSP",
      async () => {
        const read = async (csp) => {
          const page = await open(reduced, origin, { csp, mode: "inspect" });
          const states = await page.evaluate(async (presets) => {
            const h = window.__harness;
            window.__slots = presets.map((_, index) =>
              h.slot({
                left: (index % 3) * 250,
                top: Math.floor(index / 3) * 170,
              }),
            );
            window.__loaders = presets.map((preset, index) =>
              window.L.createLoader({
                container: window.__slots[index],
                config: { preset },
              }),
            );
            for (const loader of window.__loaders) loader.show();
            const states = [];
            for (const loader of window.__loaders)
              states.push(
                (await h.until(loader, ["submitted", "failed"])).status,
              );
            await h.frames(2);
            return states;
          }, presets);
          const styles = await effectiveStyles(page, csp === "none");
          await page.close();
          return { states, styles };
        };
        const strict = await read("strict");
        const unrestricted = await read("none");
        const problems = [];
        strict.styles.forEach((entry, index) => {
          const preset = presets[index];
          const m = entry.mount;
          if (entry.status !== "submitted")
            problems.push(`${preset} status ${entry.status}`);
          if (
            m.display !== "block" ||
            m.width !== "240px" ||
            m.height !== "160px" ||
            m.overflow !== "hidden" ||
            m["pointer-events"] !== "none" ||
            !/strict|size layout paint/.test(m.contain)
          )
            problems.push(`${preset} mount ${JSON.stringify(m)}`);
          if (entry.attributes.ariaHidden !== "true" || !entry.attributes.inert)
            problems.push(
              `${preset} attributes ${JSON.stringify(entry.attributes)}`,
            );
          if (entry.surface === "orbit") {
            if (m.position !== "relative")
              problems.push(`${preset} mount position`);
            if (
              entry.layer.position !== "absolute" ||
              entry.layer.overflow !== "hidden"
            )
              problems.push(`${preset} layer ${JSON.stringify(entry.layer)}`);
            for (const disc of entry.discs)
              if (
                disc.position !== "absolute" ||
                disc["background-color"] !== "rgb(139, 92, 246)" ||
                !disc["background-image"].startsWith("radial-gradient") ||
                !disc.transform.startsWith("matrix(") ||
                !/^[0-9.]+px$/.test(disc.width)
              )
                problems.push(`${preset} disc ${JSON.stringify(disc)}`);
            if (entry.discs.length === 0)
              problems.push(`${preset} has no discs`);
          } else if (
            entry.root.display !== "block" ||
            entry.root.overflow !== "hidden" ||
            entry.root["pointer-events"] !== "none"
          )
            problems.push(`${preset} root ${JSON.stringify(entry.root)}`);
          const open_ = unrestricted.styles[index];
          const strip = ({
            mountDifferences,
            rootDifferences,
            layerDifferences,
            discDifferences,
            ...rest
          }) => JSON.stringify(rest);
          if (strip(entry) !== strip(open_))
            problems.push(`${preset} strict differs from unrestricted`);
          for (const key of [
            "mountDifferences",
            "rootDifferences",
            "layerDifferences",
          ])
            if (open_[key]?.length)
              problems.push(`${preset} ${key} ${JSON.stringify(open_[key])}`);
          for (const list of open_.discDifferences ?? [])
            if (list.length)
              problems.push(
                `${preset} disc differences ${JSON.stringify(list)}`,
              );
        });
        expect(problems.length === 0, "effective styles", problems);
        return {
          mount: strict.styles.map((entry) => entry.mount),
          orbitDisc: strict.styles[1].discs[0],
          formerAttributeComparison:
            "full computed style equal for mount, root, layer and discs",
        };
      },
    );

    await check(
      8,
      "pointer transparency: application controls under and around the loader",
      async () => {
        const page = await open(motion, origin, { csp: "strict" });
        const result = await page.evaluate(async (presets) => {
          const h = window.__harness;
          const clicks = [];
          const rows = [];
          for (const [index, preset] of presets.entries()) {
            const { left, top } = {
              left: (index % 3) * 250,
              top: Math.floor(index / 3) * 170,
            };
            const under = document.createElement("button");
            under.className = "under";
            under.style.left = `${left}px`;
            under.style.top = `${top}px`;
            under.addEventListener("click", () =>
              clicks.push(`under:${preset}`),
            );
            document.body.append(under);
            const passthrough = h.slot({ left, top });
            passthrough.classList.add("passthrough");
            const loader = window.L.createLoader({
              container: passthrough,
              config: { preset },
            });
            loader.show();
            rows.push({ preset, loader, under, left, top });
          }
          for (const row of rows) await h.until(row.loader, ["submitted"]);
          return rows.map((row) => ({
            preset: row.preset,
            status: row.loader.getState().status,
          }));
        }, presets);
        const hits = [];
        for (const [index] of presets.entries()) {
          const { left, top } = cell(index);
          await page.mouse.click(left + 120, top + 80);
          hits.push(
            await page.evaluate(
              ({ x, y }) => document.elementFromPoint(x, y)?.className ?? null,
              { x: left + 120, y: top + 80 },
            ),
          );
        }
        const clicks = await page.evaluate(
          () => window.__harness.errors.length,
        );
        await page.close();

        // A container that keeps pointer events receives the event itself: the
        // loader's own nodes are never the target.
        const eventTargetsFor = async (pkg) => {
          const target = await open(motion, origin, { csp: "strict", pkg });
          const targets = await target.evaluate(async (presets) => {
            const h = window.__harness;
            const found = [];
            for (const [index, preset] of presets.entries()) {
              const slot = h.slot({
                left: (index % 3) * 250,
                top: Math.floor(index / 3) * 170,
              });
              const loader = window.L.createLoader({
                container: slot,
                config: { preset },
              });
              loader.show();
              await h.until(loader, ["submitted"]);
              let event;
              slot.addEventListener("click", (e) => {
                event = e;
              });
              const x = (index % 3) * 250 + 120;
              const y = Math.floor(index / 3) * 170 + 80;
              found.push({
                preset,
                slot,
                point: document.elementFromPoint(x, y) === slot,
                get: () => event,
              });
            }
            window.__found = found;
            return found.map(({ preset, point }) => ({ preset, point }));
          }, presets);
          for (const [index] of presets.entries())
            await target.mouse.click(
              cell(index).left + 120,
              cell(index).top + 80,
            );
          const eventTargets = await target.evaluate(() =>
            window.__found.map(({ preset, slot, get }) => ({
              preset,
              targetIsContainer: get()?.target === slot,
            })),
          );
          const around = await target.evaluate(() => {
            const button = document.createElement("button");
            button.className = "under";
            button.style.left = "0px";
            button.style.top = "345px";
            let clicked = 0;
            button.addEventListener("click", () => clicked++);
            document.body.append(button);
            window.__around = () => clicked;
            return true;
          });
          await target.mouse.click(120, 345 + 80);
          const aroundClicks = await target.evaluate(() => window.__around());
          await target.close();
          return { targets, eventTargets, around, aroundClicks };
        };
        const { targets, eventTargets, around, aroundClicks } =
          await eventTargetsFor("pkg");
        let negativeControl;
        if (baseline) {
          const control = await eventTargetsFor("baseline");
          negativeControl = control.eventTargets;
          // Recorded only: the pre-S-1 build also left the container as the
          // click target, so this control does not discriminate; the
          // computed pointer-events checks do.
        }
        expect(
          result.every((row) => row.status === "submitted"),
          "statuses",
          result,
        );
        expect(
          hits.every((name) => name === "under"),
          "controls under the loader",
          hits,
        );
        expect(clicks === 0, "page errors");
        expect(
          targets.every((row) => row.point),
          "hit test reaches the container",
          targets,
        );
        expect(
          eventTargets.every((row) => row.targetIsContainer),
          "event target",
          eventTargets,
        );
        expect(
          around && aroundClicks === 1,
          "control around the loader",
          aroundClicks,
        );
        return { underHits: hits, eventTargets, aroundClicks, negativeControl };
      },
    );

    await check(
      8,
      "injected CSSOM failures leave no partial visual",
      async () => {
        const cases = [];
        for (const [index, preset] of presets.entries())
          cases.push({
            preset,
            index,
            stage: "preparation: mount contain skipped",
            property: "contain",
            mode: "skip",
            after: 0,
          });
        for (const [index, preset] of presets.entries())
          cases.push({
            preset,
            index,
            stage: "preparation: second static write throws",
            property: "overflow",
            mode: "throw",
            after: 1,
          });
        cases.push({
          preset: "orbit",
          index: 1,
          stage: "publication: first frame transform skipped",
          property: "transform",
          mode: "skip",
          after: 0,
        });
        cases.push({
          preset: "orbit",
          index: 1,
          stage: "publication: attached frame throws",
          property: "transform",
          mode: "throw",
          after: 40,
        });
        const rows = [];
        for (const testCase of cases) {
          const page = await open(motion, origin, {
            csp: "strict",
            mode: "fault",
          });
          const row = await page.evaluate(async (testCase) => {
            const h = window.__harness;
            Object.assign(h.fault, {
              property: testCase.property,
              mode: testCase.mode,
              after: testCase.after,
              remaining: 1,
              hits: 0,
            });
            const slot = h.slot({
              left: (testCase.index % 3) * 250,
              top: Math.floor(testCase.index / 3) * 170,
            });
            const loader = window.L.createLoader({
              container: slot,
              config: { preset: testCase.preset },
            });
            loader.show();
            const state = await h.until(loader, ["failed"], 4000);
            await h.frames(2);
            return {
              preset: testCase.preset,
              stage: testCase.stage,
              hits: h.fault.hits,
              status: state.status,
              code: state.error?.code ?? null,
              children: slot.childNodes.length,
              errors: h.errors.slice(),
            };
          }, testCase);
          row.ink = (await screenshotInk(page, clip(testCase.index))).count;
          rows.push(row);
          await page.close();
        }
        const bad = rows.filter(
          (row) =>
            row.hits !== 1 ||
            row.status !== "failed" ||
            row.children !== 0 ||
            row.ink !== 0 ||
            row.errors.length !== 0 ||
            !["initialization", "presentation"].includes(row.code),
        );
        expect(bad.length === 0, "fault rows", bad);
        return rows;
      },
    );

    await check(
      8,
      "resize and structural replacement under strict CSP",
      async () => {
        const page = await open(reduced, origin, { csp: "strict" });
        const steps = [];
        const setup = await page.evaluate(async () => {
          const h = window.__harness;
          window.__slot = h.slot();
          window.__loader = window.L.createLoader({
            container: window.__slot,
            config: { preset: "orbit" },
          });
          window.__loader.show();
          return (await h.until(window.__loader, ["submitted", "failed"]))
            .status;
        });
        steps.push({
          step: "orbit 240x160",
          status: setup,
          ink: await screenshotInk(page, clip(0, 480, 320)),
        });
        const transitions = [
          "resize 480x320",
          "orbit count 12",
          "preset helix",
          "preset block",
          "resize 200x200",
          "preset particle",
        ];
        for (const step of transitions) {
          const state = await page.evaluate(async (step) => {
            const h = window.__harness;
            const style = window.__slot.style;
            const loader = window.__loader;
            if (step === "resize 480x320") {
              style.width = "480px";
              style.height = "320px";
            } else if (step === "resize 200x200") {
              style.width = "200px";
              style.height = "200px";
            } else if (step === "orbit count 12")
              loader.configure({ preset: "orbit", object: { count: 12 } });
            else loader.configure({ preset: step.slice("preset ".length) });
            await h.frames(4);
            await h.sleep(60);
            const mount = window.__slot.firstElementChild;
            const computed = mount ? getComputedStyle(mount) : null;
            return {
              status: loader.getState().status,
              mount: computed ? [computed.width, computed.height] : null,
              config: loader.getConfig().preset,
            };
          }, step);
          steps.push({
            step,
            ...state,
            ink: await screenshotInk(page, clip(0, 480, 320)),
          });
        }
        await page.close();
        const box = (ink) =>
          ink.box
            ? [ink.box[2] - ink.box[0] + 1, ink.box[3] - ink.box[1] + 1]
            : [0, 0];
        const summary = steps.map((step) => ({
          ...step,
          ink: step.ink.count,
          box: box(step.ink),
        }));
        expect(
          summary.every(
            (step) => step.status === "submitted" && step.ink > 200,
          ),
          "steps",
          summary,
        );
        expect(
          JSON.stringify(summary[1].mount) ===
            JSON.stringify(["480px", "320px"]),
          "mount follows resize",
          summary[1],
        );
        const ratio = summary[1].box[1] / summary[0].box[1];
        expect(ratio > 1.6 && ratio < 2.4, "fit scales with the slot", {
          before: summary[0].box,
          after: summary[1].box,
        });
        for (const box_ of summary.map((step) => step.box))
          expect(
            box_[0] <= 480 && box_[1] <= 320,
            "ink stays inside the slot",
            summary,
          );
        return summary;
      },
    );

    await check(
      8,
      "reduced motion is static and motion animates under strict CSP",
      async () => {
        const sample = async (context) => {
          const page = await open(context, origin, { csp: "strict" });
          await showGrid(page);
          const first = (await gridShots(page)).map(pixelHash);
          await page.evaluate(() => window.__harness.sleep(400));
          const second = (await gridShots(page)).map(pixelHash);
          await page.close();
          return first.map((hash, index) => hash !== second[index]);
        };
        const reducedChanged = await sample(reduced);
        const motionChanged = await sample(motion);
        expect(
          reducedChanged.every((changed) => !changed),
          "reduced motion changed",
          reducedChanged,
        );
        expect(
          motionChanged.every(Boolean),
          "motion did not animate",
          motionChanged,
        );
        return { presets, reducedChanged, motionChanged };
      },
    );

    await check(
      8,
      "synchronous hide() and destroy() under strict CSP",
      async () => {
        const page = await open(motion, origin, { csp: "strict" });
        const rows = await page.evaluate(async (presets) => {
          const h = window.__harness;
          const rows = [];
          for (const [index, preset] of presets.entries()) {
            const slot = h.slot({
              left: (index % 3) * 250,
              top: Math.floor(index / 3) * 170,
            });
            const loader = window.L.createLoader({
              container: slot,
              config: { preset },
            });
            loader.show();
            await h.until(loader, ["submitted"]);
            const shown = slot.childNodes.length;
            loader.hide();
            const hidden = [slot.childNodes.length, loader.getState().status];
            loader.show();
            await h.until(loader, ["submitted"]);
            loader.destroy();
            const destroyed = [
              slot.childNodes.length,
              loader.getState().status,
            ];
            rows.push({ preset, shown, hidden, destroyed });
          }
          await h.frames(2);
          return rows;
        }, presets);
        const inks = [];
        for (let index = 0; index < presets.length; index++)
          inks.push((await screenshotInk(page, clip(index))).count);
        await page.close();
        for (const row of rows) {
          expect(row.shown === 1, "mount present before hide", row);
          expect(
            row.hidden[0] === 0 && row.hidden[1] === "hidden",
            "same-turn hide",
            row,
          );
          expect(
            row.destroyed[0] === 0 && row.destroyed[1] === "destroyed",
            "same-turn destroy",
            row,
          );
        }
        expect(
          inks.every((count) => count === 0),
          "ink after destroy",
          inks,
        );
        return { rows, inks };
      },
    );

    await check(
      8,
      "missing 'wasm-unsafe-eval' fails with initialization",
      async () => {
        const page = await open(motion, origin, { csp: "no-wasm" });
        const violations = [];
        page.on("console", (message) => violations.push(message.text()));
        const rows = await page.evaluate(async (presets) => {
          const h = window.__harness;
          const rows = [];
          for (const [index, preset] of presets.entries()) {
            const slot = h.slot({
              left: (index % 3) * 250,
              top: Math.floor(index / 3) * 170,
            });
            const loader = window.L.createLoader({
              container: slot,
              config: { preset },
            });
            loader.show();
            const state = await h.until(loader, ["failed", "submitted"]);
            rows.push({
              preset,
              status: state.status,
              code: state.error?.code ?? null,
              children: slot.childNodes.length,
            });
          }
          return rows;
        }, presets);
        await page.close();
        for (const row of rows)
          expect(
            row.status === "failed" &&
              row.code === "initialization" &&
              row.children === 0,
            "no-wasm row",
            row,
          );
        return { rows, consoleMessages: violations.length };
      },
    );
  } finally {
    await reduced.close();
    await motion.close();
  }
}
