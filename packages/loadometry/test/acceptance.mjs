// Phase 5B packed-package browser acceptance (docs/phase-5b-plan.md items
// 1, 2, 3, 5, 6 and 8, with the Phase 5B-R1 regressions under items 1, 2, 7
// and 8 and the Phase 5B-R2 regressions under items 2 and 8; item 7 here is
// only the synthetic restore check, the real BFCache runs are bfcache.mjs).
// Loads the extracted packed tarball; the acceptance build with the test
// probe is used only where the plan requires a test build.
// Usage: node packages/loadometry/test/acceptance.mjs
//   [--engines chromium,firefox,webkit] [--items 1,2,3,5,6,7,8]
//   [--baseline <pre-S-1 bundle>] [--out <results.json>] [--r1-only]
//   [--r2-only]
// --r1-only runs only the Phase 5B-R1 regression groups of remediation.mjs;
// --r2-only runs only the Phase 5B-R2 groups of remediation-r2.mjs.
import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { appearanceChecks } from "./appearance.mjs";
import { cameraChecks } from "./camera.mjs";
import { cameraLifecycleChecks } from "./camera-lifecycle.mjs";
import { expect, open, presets, recorder, screenshotInk } from "./common.mjs";
import { iframeItems } from "./iframe.mjs";
import { extracted, requireWeb } from "./package.mjs";
import {
  admissionChecks,
  capabilityChecks,
  publicationChecks,
  restoreSizeChecks,
  revocationChecks,
} from "./remediation.mjs";
import {
  canonicalChecks,
  importChecks,
  wakeRevocationChecks,
} from "./remediation-r2.mjs";
import { startServer } from "./server.mjs";
import { strictCspItems } from "./strict-csp.mjs";

const playwright = requireWeb("playwright");
const args = process.argv.slice(2);
const option = (name, fallback) => {
  const index = args.indexOf(name);
  return index < 0 ? fallback : args[index + 1];
};
const engines = option("--engines", "chromium,firefox,webkit").split(",");
const items = new Set(
  option("--items", "1,2,3,5,6,7,8").split(",").map(Number),
);
const baseline = option("--baseline", undefined);
const outFile = option("--out", undefined);
const r2Only = args.includes("--r2-only");
const r1Only = args.includes("--r1-only") || r2Only;

async function apiItems(check, context, origin) {
  await check(
    1,
    "exactly four exports (ADR-0011) and the LoaderError model",
    async () => {
      const page = await open(context, origin);
      const result = await page.evaluate(() => {
        const L = window.L;
        let error;
        try {
          L.createLoader({});
        } catch (caught) {
          error = caught;
        }
        const descriptor = Object.getOwnPropertyDescriptor(error, "code");
        let reassigned = "allowed";
        try {
          ("use strict");
          error.code = "destroyed";
        } catch {
          reassigned = "rejected";
        }
        return {
          exports: Object.keys(L).sort(),
          isLoaderError: error instanceof L.LoaderError,
          isError: error instanceof Error,
          name: error.name,
          code: error.code,
          codeWritable: descriptor.writable,
          codeAfterAssignment: error.code,
          reassigned,
          messageType: typeof error.message,
          prototypeKeys: Object.keys(L.LoaderError.prototype),
        };
      });
      expect(
        JSON.stringify(result.exports) ===
          JSON.stringify([
            "LoaderError",
            "createCameraLoader",
            "createLoader",
            "normalizeConfig",
          ]),
        "exports",
        result.exports,
      );
      expect(result.isLoaderError && result.isError, "error class", result);
      expect(
        result.name === "LoaderError" && result.code === "invalid-config",
        "error fields",
        result,
      );
      expect(
        !result.codeWritable && result.codeAfterAssignment === "invalid-config",
        "code is read-only",
        result,
      );
      await page.close();
      return result;
    },
  );

  await check(
    1,
    "creation order, codes and precedence A > B > E > C in a browser",
    async () => {
      const page = await open(context, origin);
      const result = await page.evaluate(() => {
        const { createLoader } = window.L;
        const h = window.__harness;
        const valid = { preset: "orbit" };
        const detached = document.createElement("div");
        const foreign = document.implementation.createHTMLDocument("x").body;
        const svg = document.createElementNS(
          "http://www.w3.org/2000/svg",
          "svg",
        );
        document.body.append(svg);
        const slot = h.slot();
        const rows = {
          "A before enrollment: invalid config": h.code(() =>
            createLoader({ container: slot, config: {} }),
          ),
          "A before enrollment: unsupported config": h.code(() =>
            createLoader({
              container: slot,
              config: { preset: "block", material: {} },
            }),
          ),
          "A before enrollment: options null": h.code(() => createLoader(null)),
          "A > C before enrollment": h.code(() =>
            createLoader({ container: detached, config: {} }),
          ),
          "C after enrollment: detached container": h.code(() =>
            createLoader({ container: detached, config: valid }),
          ),
          "C: container undefined": h.code(() =>
            createLoader({ container: undefined, config: valid }),
          ),
          "C: SVG element": h.code(() =>
            createLoader({ container: svg, config: valid }),
          ),
          "C: foreign document": h.code(() =>
            createLoader({ container: foreign, config: valid }),
          ),
          "C: plain object": h.code(() =>
            createLoader({ container: {}, config: valid }),
          ),
        };
        const first = createLoader({ container: slot, config: valid });
        rows["ownership: second loader on an owned container"] = h.code(() =>
          createLoader({ container: slot, config: valid }),
        );
        rows["A > C: invalid config on an owned container"] = h.code(() =>
          createLoader({ container: slot, config: {} }),
        );
        const methods = Object.keys(first).sort();
        const frozen = Object.isFrozen(first);
        first.show();
        first.destroy();
        const afterDestroy = {
          status: first.getState().status,
          children: slot.childNodes.length,
          show: h.code(() => first.show()),
          pause: h.code(() => first.pause()),
          resume: h.code(() => first.resume()),
          reset: h.code(() => first.reset()),
          configure: h.code(() => first.configure(valid)),
          hide: h.code(() => first.hide()),
          destroy: h.code(() => first.destroy()),
          getConfig: h.code(() => first.getConfig()),
          getDiagnostics: h.code(() => first.getDiagnostics()),
        };
        const reuse = createLoader({ container: slot, config: valid });
        reuse.destroy();
        return { rows, methods, frozen, afterDestroy, reuse: "accepted" };
      });
      const expected = {
        "A before enrollment: invalid config": "invalid-config",
        "A before enrollment: unsupported config": "unsupported-config",
        "A before enrollment: options null": "invalid-config",
        "A > C before enrollment": "invalid-config",
        "C after enrollment: detached container": "invalid-container",
        "C: container undefined": "invalid-container",
        "C: SVG element": "invalid-container",
        "C: foreign document": "invalid-container",
        "C: plain object": "invalid-container",
        "ownership: second loader on an owned container": "invalid-container",
        "A > C: invalid config on an owned container": "invalid-config",
      };
      for (const [row, code] of Object.entries(expected))
        expect(result.rows[row] === code, row, result.rows[row]);
      expect(
        JSON.stringify(result.methods) ===
          JSON.stringify([
            "configure",
            "destroy",
            "getConfig",
            "getDiagnostics",
            "getState",
            "hide",
            "pause",
            "reset",
            "resume",
            "show",
          ]),
        "handle methods",
        result.methods,
      );
      expect(result.frozen, "frozen handle");
      const d = result.afterDestroy;
      expect(
        d.status === "destroyed" && d.children === 0,
        "destroyed state",
        d,
      );
      for (const method of ["show", "pause", "resume", "reset", "configure"])
        expect(d[method] === "destroyed", `${method} after destroy`, d[method]);
      for (const method of ["hide", "destroy", "getConfig", "getDiagnostics"])
        expect(d[method] === "accepted", `${method} after destroy`, d[method]);
      await page.close();
      return result;
    },
  );

  await check(
    1,
    "worker realm: B unsupported-environment, A > B, normalizeConfig works",
    async () => {
      const page = await open(context, origin);
      const result = await page.evaluate(
        () =>
          new Promise((resolve) => {
            const worker = new Worker("/pages/worker.js", { type: "module" });
            worker.onmessage = (event) => resolve(event.data);
            worker.onerror = (event) =>
              resolve({ error: String(event.message) });
          }),
      );
      expect(
        result.valid === "unsupported-environment",
        "B in a worker",
        result,
      );
      expect(
        result.validAgain === "unsupported-environment",
        "B repeated in a worker",
        result,
      );
      expect(
        result.invalidConfig === "invalid-config",
        "A > B in a worker",
        result,
      );
      expect(
        result.normalized === "orbit",
        "normalizeConfig without a document",
        result,
      );
      await page.close();
      return result;
    },
  );

  await check(
    1,
    "enrollment failure B > C, and A > B after failure",
    async () => {
      const page = await open(context, origin);
      const result = await page.evaluate(() => {
        const { createLoader } = window.L;
        const h = window.__harness;
        delete window.ResizeObserver;
        const detached = document.createElement("div");
        return {
          bOverC: h.code(() =>
            createLoader({ container: detached, config: { preset: "orbit" } }),
          ),
          aOverB: h.code(() =>
            createLoader({ container: detached, config: {} }),
          ),
          again: h.code(() =>
            createLoader({ container: h.slot(), config: { preset: "orbit" } }),
          ),
        };
      });
      expect(result.bOverC === "unsupported-environment", "B > C", result);
      expect(result.aOverB === "invalid-config", "A > B", result);
      expect(
        result.again === "unsupported-environment",
        "Failed is terminal",
        result,
      );
      await page.close();
      return result;
    },
  );

  await check(
    1,
    "construction failure is initialization and releases ownership",
    async () => {
      const page = await open(context, origin, { pkg: "test" });
      const result = await page.evaluate(async () => {
        const { createLoader } = window.L;
        const h = window.__harness;
        const slot = h.slot();
        createLoader({
          container: h.slot({ left: 300 }),
          config: { preset: "orbit" },
        }).destroy();
        window.__loadometryTest.state.failConstruction = true;
        const failed = h.code(() =>
          createLoader({ container: slot, config: { preset: "orbit" } }),
        );
        const children = slot.childNodes.length;
        const loader = createLoader({
          container: slot,
          config: { preset: "orbit" },
        });
        loader.show();
        const state = await h.until(loader, ["submitted", "failed"]);
        loader.destroy();
        return { failed, children, after: state.status };
      });
      expect(
        result.failed === "initialization",
        "construction failure code",
        result,
      );
      expect(
        result.children === 0 && result.after === "submitted",
        "ownership released",
        result,
      );
      await page.close();
      return result;
    },
  );
}

async function enrollmentItems(check, context, origin) {
  const listenerAdds = (log) =>
    log.filter(
      ([kind, target, type]) =>
        kind === "add" &&
        target === "window" &&
        (type === "pagehide" || type === "pageshow"),
    );

  await check(
    2,
    "invalid config never enrolls; container failure enrolls once and keeps it",
    async () => {
      const page = await open(context, origin, { pkg: "test", mode: "spy" });
      const result = await page.evaluate(async () => {
        const { createLoader } = window.L;
        const h = window.__harness;
        const log = h.listeners;
        const steps = {};
        steps.invalid = [
          h.code(() => createLoader({ container: h.slot(), config: {} })),
          h.code(() =>
            createLoader({
              container: h.slot(),
              config: { preset: "block", camera: {} },
            }),
          ),
        ];
        steps.afterInvalid = log.slice();
        const detached = document.createElement("div");
        steps.container = h.code(() =>
          createLoader({ container: detached, config: { preset: "orbit" } }),
        );
        steps.afterContainer = log.slice();
        const slot = h.slot();
        const loader = createLoader({
          container: slot,
          config: { preset: "orbit" },
        });
        loader.show();
        steps.status = (await h.until(loader, ["submitted", "failed"])).status;
        steps.afterSuccess = log.slice();
        loader.destroy();
        return steps;
      });
      expect(
        listenerAdds(result.afterInvalid).length === 0,
        "invalid config installed a listener",
        result.afterInvalid,
      );
      expect(
        result.container === "invalid-container",
        "container failure code",
        result.container,
      );
      const enrolled = listenerAdds(result.afterContainer)
        .map((entry) => entry[2])
        .sort();
      expect(
        JSON.stringify(enrolled) === JSON.stringify(["pagehide", "pageshow"]),
        "enrollment listeners",
        enrolled,
      );
      expect(
        result.status === "submitted",
        "later valid call succeeds",
        result.status,
      );
      expect(
        listenerAdds(result.afterSuccess).length === 2,
        "enrollment repeated",
        result.afterSuccess,
      );
      await page.close();
      return {
        invalid: result.invalid,
        container: result.container,
        enrollmentListeners: enrolled,
      };
    },
  );

  for (const [label, inject] of [
    ["missing ResizeObserver", "resize-observer"],
    ["legacy MutationEvent present", "mutation-event"],
  ])
    await check(
      2,
      `injected capability failure (${label}) is terminal and leaves no listener`,
      async () => {
        const page = await open(context, origin, { pkg: "test", mode: "spy" });
        const result = await page.evaluate((inject) => {
          const { createLoader } = window.L;
          const h = window.__harness;
          const saved = window.ResizeObserver;
          if (inject === "resize-observer") delete window.ResizeObserver;
          else window.MutationEvent = function MutationEvent() {};
          const slot = h.slot();
          const first = h.code(() =>
            createLoader({ container: slot, config: { preset: "orbit" } }),
          );
          if (inject === "resize-observer") window.ResizeObserver = saved;
          else delete window.MutationEvent;
          const second = h.code(() =>
            createLoader({ container: slot, config: { preset: "orbit" } }),
          );
          return {
            first,
            second,
            children: slot.childNodes.length,
            log: h.listeners.slice(),
          };
        }, inject);
        expect(
          result.first === "unsupported-environment",
          "capability failure code",
          result.first,
        );
        expect(
          result.second === "unsupported-environment",
          "Failed is not retried",
          result.second,
        );
        expect(result.children === 0, "no presentation", result.children);
        const added = result.log.filter(
          ([kind, target]) => kind === "add" && target !== "other",
        );
        expect(
          added.length === 0,
          "a window or document listener was installed",
          added,
        );
        await page.close();
        return {
          first: result.first,
          second: result.second,
          windowOrDocumentListeners: added.length,
        };
      },
    );
}

async function p8Items(check, context, origin) {
  await check(3, "P-8 matrix through createLoader and configure", async () => {
    const page = await open(context, origin);
    const result = await page.evaluate(async () => {
      const { createLoader, normalizeConfig } = window.L;
      const h = window.__harness;
      const { matrix, containsUndefined } = await import("/pages/p8.js");
      const failures = [];
      const rows = {};
      const host = createLoader({
        container: h.slot({ left: 300 }),
        config: { preset: "orbit" },
      });
      host.show();
      await h.until(host, ["submitted"]);
      {
        const { accepted } = matrix();
        for (const [label, input] of accepted) {
          const slot = h.slot();
          const created = h.code(() =>
            createLoader({ container: slot, config: input }).destroy(),
          );
          const reference = normalizeConfig(JSON.parse(JSON.stringify(input)));
          const configured = h.code(() => host.configure(input));
          const snapshot = host.getConfig();
          const ok =
            created === "accepted" &&
            configured === "accepted" &&
            !containsUndefined(snapshot) &&
            JSON.stringify(snapshot) === JSON.stringify(reference);
          rows[label] = { created, configured, ok };
          if (!ok) failures.push(label);
          slot.remove();
        }
      }
      host.configure({ preset: "orbit", object: { count: 5 } });
      const kept = JSON.stringify(host.getConfig());
      {
        const { rejected, reads } = matrix();
        for (const [label, input, expected] of rejected) {
          const slot = h.slot();
          const created = h.code(() =>
            createLoader({ container: slot, config: input }),
          );
          const configured = h.code(() => host.configure(input));
          const unchanged = JSON.stringify(host.getConfig()) === kept;
          const ok =
            created === expected && configured === expected && unchanged;
          rows[label] = { created, configured, expected, unchanged, ok };
          if (!ok) failures.push(label);
          slot.remove();
        }
        rows["accessors invoked"] = reads.accessor;
        if (reads.accessor !== 0) failures.push("accessor invoked");
      }
      {
        const { options, reads } = matrix();
        for (const [label, input, expected] of options(h.slot())) {
          let created;
          try {
            const loader = createLoader(input);
            loader.destroy();
            created = "accepted";
          } catch (error) {
            created = error.code;
          }
          rows[`options: ${label}`] = { created, expected };
          if (created !== expected) failures.push(`options: ${label}`);
        }
        rows["option accessors invoked"] = reads.option;
        if (reads.option !== 0) failures.push("option accessor invoked");
      }
      host.destroy();
      return { rows, failures };
    });
    expect(result.failures.length === 0, "P-8 rows failed", result.failures);
    await page.close();
    return result.rows;
  });
}

async function trustItems(check, context, origin) {
  await check(
    5,
    "import does no DOM, network, timer or Wasm work and mutates no global",
    async () => {
      const page = await open(context, origin, { mode: "purity" });
      const purity = await page.evaluate(() => window.__harness.purity);
      expect(
        Object.keys(purity.calls).length === 0,
        "native calls during import",
        purity.calls,
      );
      expect(
        purity.mutations === 0,
        "DOM mutations during import",
        purity.mutations,
      );
      expect(
        purity.globalChanges.length === 0,
        "global changes during import",
        purity.globalChanges,
      );
      expect(
        JSON.stringify(purity.resources) ===
          JSON.stringify(["/pkg/dist/index.js"]),
        "resources fetched during import",
        purity.resources,
      );
      const control = await open(context, origin, {
        mode: "purity",
        control: "1",
      });
      const controlCalls = await control.evaluate(
        () => window.__harness.purity.calls,
      );
      await control.close();
      for (const label of [
        "attachShadow",
        "requestAnimationFrame",
        "addEventListener",
      ])
        expect(
          controlCalls[label] > 0,
          `positive control did not observe ${label}`,
          controlCalls,
        );
      const lifecycle = await page.evaluate(async (presets) => {
        const { createLoader } = window.L;
        const h = window.__harness;
        const before = h.snapshot();
        const resources = performance.getEntriesByType("resource").length;
        const loaders = presets.map((preset, index) =>
          createLoader({
            container: h.slot({
              left: (index % 3) * 250,
              top: Math.floor(index / 3) * 170,
            }),
            config: { preset },
          }),
        );
        for (const loader of loaders) loader.show();
        const states = [];
        for (const loader of loaders)
          states.push((await h.until(loader, ["submitted", "failed"])).status);
        loaders[1].configure({ preset: "orbit", object: { count: 12 } });
        await h.frames(3);
        for (const loader of loaders) loader.hide();
        for (const loader of loaders) loader.destroy();
        await h.sleep(50);
        return {
          states,
          globalChanges: h.difference(before, h.snapshot()),
          newResources:
            performance.getEntriesByType("resource").length - resources,
        };
      }, presets);
      expect(
        lifecycle.states.every((status) => status === "submitted"),
        "presets submitted",
        lifecycle.states,
      );
      expect(
        lifecycle.globalChanges.length === 0,
        "globals changed by the lifecycle",
        lifecycle.globalChanges,
      );
      expect(
        lifecycle.newResources === 0,
        "network requests by the lifecycle",
        lifecycle.newResources,
      );
      await page.close();
      return { purity, controlCalls, lifecycle };
    },
  );

  await check(
    5,
    "substituting captured globals after enrollment leaves loaders working",
    async () => {
      const page = await open(context, origin);
      await page.evaluate((presets) => {
        const { createLoader } = window.L;
        const h = window.__harness;
        // Enroll first; then prepare containers and their style objects with
        // native operations, before any substitution.
        createLoader({
          container: h.slot({ left: 760 }),
          config: { preset: "block" },
        }).destroy();
        window.__slots = presets.map((_, index) =>
          h.slot({ left: (index % 3) * 250, top: Math.floor(index / 3) * 170 }),
        );
        window.__slotStyles = window.__slots.map((slot) => slot.style);
        const calls = {};
        const restore = [];
        const poison = (owner, key) => {
          const descriptor = Object.getOwnPropertyDescriptor(owner, key);
          if (!descriptor) return;
          const label = `${owner === window ? "window" : (owner.constructor?.name ?? "?")}.${key}`;
          const trap = function substituted() {
            calls[label] = (calls[label] ?? 0) + 1;
            throw new Error(`substituted ${label} was called`);
          };
          Object.defineProperty(owner, key, {
            ...descriptor,
            ...(descriptor.get ? { get: trap } : { value: trap }),
          });
          restore.push(() => Object.defineProperty(owner, key, descriptor));
        };
        for (const key of [
          "requestAnimationFrame",
          "cancelAnimationFrame",
          "setTimeout",
          "clearTimeout",
          "matchMedia",
          "atob",
          "ResizeObserver",
          "AbortController",
        ])
          poison(window, key);
        for (const key of ["compile", "instantiate", "Instance", "Module"])
          poison(WebAssembly, key);
        poison(Performance.prototype, "now");
        for (const key of ["createElement", "createElementNS"])
          poison(Document.prototype, key);
        for (const key of [
          "appendChild",
          "insertBefore",
          "removeChild",
          "replaceChild",
        ])
          poison(Node.prototype, key);
        for (const key of [
          "attachShadow",
          "setAttribute",
          "removeAttribute",
          "remove",
          "append",
        ])
          poison(Element.prototype, key);
        for (const key of ["addEventListener", "removeEventListener"])
          poison(EventTarget.prototype, key);
        for (const key of ["setProperty", "getPropertyValue", "removeProperty"])
          poison(CSSStyleDeclaration.prototype, key);
        poison(HTMLElement.prototype, "style");
        poison(SVGElement.prototype, "style");
        window.__substitution = { calls, restore, substituted: restore.length };
      }, presets);
      const shown = await page.evaluate(async (presets) => {
        const { createLoader } = window.L;
        const h = window.__harness;
        window.__loaders = presets.map((preset, index) =>
          createLoader({
            container: window.__slots[index],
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
      const inks = [];
      for (let index = 0; index < presets.length; index++)
        inks.push(
          (
            await screenshotInk(page, {
              x: (index % 3) * 250,
              y: Math.floor(index / 3) * 170,
              width: 240,
              height: 160,
            })
          ).count,
        );
      const after = await page.evaluate(async () => {
        const h = window.__harness;
        window.__slotStyles[1].width = "200px";
        window.__loaders[1].configure({
          preset: "orbit",
          object: { count: 10 },
        });
        await h.frames(4);
        await h.sleep(50);
        const resized = window.__loaders[1].getState().status;
        for (const loader of window.__loaders) loader.hide();
        const hidden = window.__slots.map((slot) => slot.childNodes.length);
        for (const loader of window.__loaders) loader.destroy();
        const { calls, restore, substituted } = window.__substitution;
        for (const undo of restore.reverse()) undo();
        return {
          resized,
          hidden,
          calls: { ...calls },
          substituted,
          errors: h.errors.slice(),
        };
      });
      expect(
        shown.every((status) => status === "submitted"),
        "states under substitution",
        shown,
      );
      expect(
        inks.every((count) => count > 200),
        "rendered ink under substitution",
        inks,
      );
      expect(
        after.resized === "submitted",
        "resize and configure under substitution",
        after,
      );
      expect(
        after.hidden.every((count) => count === 0),
        "synchronous hide",
        after.hidden,
      );
      expect(
        Object.keys(after.calls).length === 0,
        "substituted globals were called",
        after.calls,
      );
      expect(
        after.errors.length === 0 && page.pageErrors.length === 0,
        "page errors",
        after.errors,
      );
      await page.close();
      return { states: shown, ink: inks, ...after };
    },
  );
}

async function run() {
  const { dir, manifest } = await extracted();
  const server = await startServer({
    packageDir: dir,
    testBuildDir: `${dirname(dir)}/../test/`,
    baseline,
  });
  const [origin, crossOrigin] = server.origins;
  const results = [];
  const environment = {
    package: manifest.package,
    tarball: manifest.tarball.sha256,
    browsers: {},
  };
  try {
    for (const name of engines) {
      const browser = await playwright[name].launch();
      environment.browsers[name] = browser.version();
      const check = recorder(results, name);
      try {
        const context = await browser.newContext({
          viewport: { width: 1000, height: 700 },
        });
        if (items.has(1)) {
          if (!r1Only) {
            await apiItems(check, context, origin);
            await cameraChecks(check, context, origin);
            await appearanceChecks(check, context, origin);
          }
          if (!r2Only) await admissionChecks(check, context, origin);
        }
        if (items.has(2)) {
          if (!r1Only) await enrollmentItems(check, context, origin);
          if (!r2Only) {
            await capabilityChecks(check, context, origin);
            await revocationChecks(check, context, origin);
          }
          if (!r1Only) await cameraLifecycleChecks(check, context, origin);
          await importChecks(check, context, origin);
          await wakeRevocationChecks(check, context, origin);
        }
        if (!r2Only && items.has(7))
          await restoreSizeChecks(check, context, origin);
        if (!r1Only && items.has(3) && name === "chromium")
          await p8Items(check, context, origin);
        if (!r1Only && items.has(5)) await trustItems(check, context, origin);
        if (!r1Only && items.has(6))
          await iframeItems(check, context, origin, crossOrigin);
        await context.close();
        if (items.has(8)) {
          if (!r1Only)
            await strictCspItems(check, browser, origin, {
              baseline: Boolean(baseline),
            });
          if (!r2Only) await publicationChecks(check, browser, origin);
          await canonicalChecks(check, browser, origin);
        }
      } finally {
        await browser.close();
      }
    }
  } finally {
    await server.close();
  }
  const failed = results.filter((result) => !result.pass);
  const report = {
    environment,
    passed: results.length - failed.length,
    failed: failed.length,
    results,
  };
  if (outFile) {
    await mkdir(dirname(outFile), { recursive: true });
    await writeFile(outFile, `${JSON.stringify(report, null, 2)}\n`);
  }
  console.log(`${report.passed} passed, ${report.failed} failed`);
  process.exitCode = failed.length === 0 ? 0 : 1;
}

await run();
