// Phase 5B-R1 regression checks for the independent Phase 5B-Q findings:
// required option admission (item 1), required media capabilities (item 2),
// enrollment-wide revocation on document identity loss (item 2), restore-time
// size revalidation with synthetic lifecycle events (item 7, supplementary to
// bfcache.mjs) and attached Orbit frame publication (item 8). Every case runs
// against the packed tarball or its test build in a controlled local page.
import { expect, open, screenshotInk } from "./common.mjs";

const windowListeners = (log) =>
  log.filter(
    ([kind, target, type]) =>
      kind === "add" &&
      target === "window" &&
      (type === "pagehide" || type === "pageshow"),
  );

export async function admissionChecks(check, context, origin) {
  await check(
    1,
    "missing required container fails admission before enrollment",
    async () => {
      const page = await open(context, origin, {
        pkg: "test",
        mode: "spy,inspect",
      });
      const result = await page.evaluate(async () => {
        const { createLoader } = window.L;
        const h = window.__harness;
        const config = { preset: "orbit" };
        const slot = h.slot();
        let getterCalls = 0;
        const rows = {
          missing: h.code(() => createLoader({ config })),
          missingWithInvalidDelay: h.code(() =>
            createLoader({ config, delayMs: -1 }),
          ),
          missingWithDelay: h.code(() => createLoader({ config, delayMs: 0 })),
          inherited: h.code(() =>
            createLoader(
              Object.assign(Object.create({ container: slot }), { config }),
            ),
          ),
          accessor: h.code(() =>
            createLoader(
              Object.defineProperty({ config }, "container", {
                enumerable: true,
                get() {
                  getterCalls++;
                  return slot;
                },
              }),
            ),
          ),
        };
        const beforeEnrollment = {
          listeners: h.listeners.slice(),
          shadows: h.shadows.length,
          children: slot.childNodes.length,
          compiles: window.__loadometryTest.state.compiles,
        };
        // Present but undefined: admitted, then rejected as a container.
        rows.presentUndefined = h.code(() =>
          createLoader({ container: undefined, config }),
        );
        const afterPresentUndefined = h.listeners.slice();
        // Enrolled: a missing container is still a step-1 failure.
        rows.missingAfterEnrollment = h.code(() => createLoader({ config }));
        const loader = createLoader({ container: slot, config });
        loader.show();
        const state = await h.until(loader, ["submitted", "failed"]);
        loader.destroy();
        return {
          rows,
          getterCalls,
          beforeEnrollment,
          afterPresentUndefined,
          status: state.status,
        };
      });
      const { rows } = result;
      for (const key of [
        "missing",
        "missingWithInvalidDelay",
        "missingWithDelay",
        "inherited",
        "accessor",
        "missingAfterEnrollment",
      ])
        expect(rows[key] === "invalid-config", key, rows[key]);
      expect(result.getterCalls === 0, "accessor invoked", result.getterCalls);
      expect(
        windowListeners(result.beforeEnrollment.listeners).length === 0 &&
          result.beforeEnrollment.shadows === 0 &&
          result.beforeEnrollment.children === 0 &&
          result.beforeEnrollment.compiles === 0,
        "missing container acquired resources or enrolled",
        result.beforeEnrollment,
      );
      expect(
        rows.presentUndefined === "invalid-container",
        "present undefined container is a container failure",
        rows.presentUndefined,
      );
      expect(
        windowListeners(result.afterPresentUndefined).length === 2,
        "present undefined container enrolls (step 3 precedes step 5)",
        result.afterPresentUndefined,
      );
      expect(result.status === "submitted", "later valid creation", result);
      await page.close();
      return result;
    },
  );
}

export async function capabilityChecks(check, context, origin) {
  const cases = [
    ["missing matchMedia", "match-media"],
    ["missing MediaQueryList.matches", "media-matches"],
    ["MediaQueryList without EventTarget", "media-event-target"],
  ];
  for (const [label, inject] of cases)
    await check(
      2,
      `required media capability (${label}) fails enrollment terminally`,
      async () => {
        const page = await open(context, origin, {
          pkg: "test",
          mode: "spy,inspect",
        });
        const result = await page.evaluate(async (inject) => {
          const { createLoader } = window.L;
          const h = window.__harness;
          const restore = [];
          const remove = (target, key) => {
            const saved = Object.getOwnPropertyDescriptor(target, key);
            delete target[key];
            restore.push(() => Object.defineProperty(target, key, saved));
          };
          if (inject === "match-media") remove(window, "matchMedia");
          else if (inject === "media-matches")
            remove(MediaQueryList.prototype, "matches");
          else {
            const proto = MediaQueryList.prototype;
            const saved = Object.getPrototypeOf(proto);
            Object.setPrototypeOf(proto, Object.prototype);
            restore.push(() => Object.setPrototypeOf(proto, saved));
          }
          const names = Object.getOwnPropertyNames(window).sort();
          const slot = h.slot();
          const first = h.code(() =>
            createLoader({ container: slot, config: { preset: "orbit" } }),
          );
          const namesAfter = Object.getOwnPropertyNames(window).sort();
          for (const undo of restore.reverse()) undo();
          const second = h.code(() =>
            createLoader({ container: slot, config: { preset: "orbit" } }),
          );
          await h.frames(2);
          return {
            first,
            second,
            globalsChanged:
              JSON.stringify(names) !== JSON.stringify(namesAfter),
            children: slot.childNodes.length,
            shadows: h.shadows.length,
            compiles: window.__loadometryTest.state.compiles,
            listeners: h.listeners.slice(),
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
        expect(
          result.children === 0 &&
            result.shadows === 0 &&
            result.compiles === 0 &&
            !result.globalsChanged,
          "resources acquired or globals changed",
          result,
        );
        const added = result.listeners.filter(([kind]) => kind === "add");
        expect(added.length === 0, "a listener was installed", added);
        await page.close();
        return result;
      },
    );
}

export async function revocationChecks(check, context, origin) {
  for (const [label, loss] of [
    ["document element replaced", "replace-root"],
    ["document.open()", "document-open"],
  ])
    await check(
      2,
      `document identity loss (${label}) revokes the enrollment and retires every handle`,
      async () => {
        const page = await open(context, origin, { pkg: "test" });
        const result = await page.evaluate(async (loss) => {
          const { createLoader } = window.L;
          const h = window.__harness;
          const test = window.__loadometryTest;
          const make = (preset, options = {}) =>
            createLoader({
              container: h.slot(),
              config: { preset },
              ...options,
            });
          const animating = make("helix");
          const paused = make("crystal");
          animating.show();
          paused.show();
          await h.until(animating, ["submitted", "failed"]);
          await h.until(paused, ["submitted", "failed"]);
          paused.pause();
          test.hold();
          const pending = make("wave");
          pending.show();
          await h.until(pending, ["pending"]);
          const delayed = make("particle", { delayMs: 3000 });
          delayed.show();
          const hidden = make("orbit");
          const handles = { animating, paused, pending, delayed, hidden };
          const statuses = () =>
            Object.fromEntries(
              Object.entries(handles).map(([key, loader]) => [
                key,
                loader.getState().status,
              ]),
            );
          const before = statuses();
          const evaluationsBefore = test.state.evaluations;
          if (loss === "replace-root") {
            const html = document.createElement("html");
            html.append(document.createElement("body"));
            document.replaceChild(html, document.documentElement);
          } else {
            document.open();
            document.write("<!doctype html><title>replaced</title><body>");
            document.close();
          }
          // Observation paths only: frames, the released compile gate and
          // timers. No creation call before the statuses are read.
          await h.sleep(300);
          test.release();
          await h.sleep(500);
          const after = statuses();
          const evaluationsAfter = test.state.evaluations;
          const diagnostics = Object.fromEntries(
            Object.entries(handles).map(([key, loader]) => [
              key,
              loader.getDiagnostics().cleanup.length,
            ]),
          );
          const show = h.code(() => animating.show());
          const container = document.createElement("div");
          document.body.append(container);
          const create = h.code(() =>
            createLoader({ container, config: { preset: "orbit" } }),
          );
          const createMissing = h.code(() =>
            createLoader({ config: { preset: "orbit" } }),
          );
          const createInvalidContainer = h.code(() =>
            createLoader({ container: {}, config: { preset: "orbit" } }),
          );
          return {
            before,
            after,
            evaluationsBefore,
            evaluationsAfter,
            diagnostics,
            show,
            create,
            createMissing,
            createInvalidContainer,
            errors: h.errors.slice(),
          };
        }, loss);
        expect(
          Object.values(result.after).every((status) => status === "destroyed"),
          "every live handle destroyed by enrollment-wide revocation",
          result.after,
        );
        expect(
          result.evaluationsAfter - result.evaluationsBefore <= 1,
          "work continued after identity loss",
          result,
        );
        expect(result.show === "destroyed", "show after revocation", result);
        expect(
          result.create === "unsupported-environment" &&
            result.createInvalidContainer === "unsupported-environment" &&
            result.createMissing === "invalid-config",
          "creation after revocation (A > E > C)",
          result,
        );
        expect(result.errors.length === 0, "page errors", result.errors);
        await page.close();
        return result;
      },
    );

  await check(
    2,
    "removing one container retires only its loader; enrollment stays live",
    async () => {
      const page = await open(context, origin, { pkg: "test" });
      const result = await page.evaluate(async () => {
        const { createLoader } = window.L;
        const h = window.__harness;
        const a = h.slot();
        const b = h.slot();
        const first = createLoader({
          container: a,
          config: { preset: "helix" },
        });
        const second = createLoader({
          container: b,
          config: { preset: "helix" },
        });
        first.show();
        second.show();
        await h.until(first, ["submitted", "failed"]);
        await h.until(second, ["submitted", "failed"]);
        a.remove();
        await h.frames(4);
        const before = window.__loadometryTest.state.evaluations;
        await h.frames(6);
        const third = createLoader({
          container: h.slot(),
          config: { preset: "orbit" },
        });
        third.show();
        const state = await h.until(third, ["submitted", "failed"]);
        return {
          first: first.getState().status,
          second: second.getState().status,
          evaluating: window.__loadometryTest.state.evaluations > before,
          third: state.status,
        };
      });
      expect(
        result.first === "destroyed" &&
          result.second === "submitted" &&
          result.evaluating &&
          result.third === "submitted",
        "container removal revoked unrelated loaders",
        result,
      );
      await page.close();
      return result;
    },
  );
}

/**
 * Supplementary only: synthetic page-transition events run the package's
 * listeners, but a real BFCache restore is required (bfcache.mjs).
 */
export async function restoreSizeChecks(check, context, origin) {
  for (const [label, change] of [
    ["changed size", "half"],
    ["zero size", "zero"],
    ["unchanged size", "same"],
  ])
    await check(
      7,
      `synthetic restore with ${label}: no frame uses pre-freeze dimensions`,
      async () => {
        const page = await open(context, origin, {
          pkg: "test",
          mode: "inspect",
        });
        const result = await page.evaluate(async (change) => {
          const { createLoader } = window.L;
          const h = window.__harness;
          const slot = h.slot({ width: 240, height: 160 });
          const loader = createLoader({
            container: slot,
            config: { preset: "orbit" },
          });
          loader.show();
          await h.until(loader, ["submitted", "failed"]);
          await h.frames(3);
          const disc = () => {
            const entry = h.shadows.find(
              ([mount]) => mount.parentNode === slot,
            );
            const layer = entry?.[1].firstChild;
            return layer?.firstChild?.style.width || null;
          };
          const before = disc();
          // Leave the rendering update first: a lifecycle task, not a frame
          // callback, so no size observation is delivered before the restore.
          await h.sleep(30);
          window.dispatchEvent(
            new PageTransitionEvent("pagehide", { persisted: true }),
          );
          if (change === "half") {
            slot.style.width = "120px";
            slot.style.height = "80px";
          } else if (change === "zero") {
            slot.style.width = "0px";
          }
          // Same task: no size observation can arrive before the restore.
          window.dispatchEvent(
            new PageTransitionEvent("pageshow", { persisted: true }),
          );
          const samples = [];
          await new Promise((resolve) => {
            const tick = () => {
              samples.push({
                width: disc(),
                children: slot.childNodes.length,
                status: loader.getState().status,
              });
              if (samples.length < 10) requestAnimationFrame(tick);
              else resolve();
            };
            requestAnimationFrame(tick);
          });
          let recovered = null;
          if (change === "zero") {
            slot.style.width = "240px";
            recovered = (await h.until(loader, ["submitted", "failed"])).status;
            await h.frames(2);
          }
          return {
            before,
            samples,
            settled: disc(),
            status: loader.getState().status,
            recovered,
            errors: h.errors.slice(),
          };
        }, change);
        const mounted = result.samples.filter((sample) => sample.children > 0);
        if (change === "zero") {
          expect(
            mounted.length === 0,
            "a frame was presented at zero size",
            result,
          );
          expect(
            result.recovered === "submitted",
            "recovery after resize",
            result,
          );
        } else {
          expect(mounted.length > 0, "no restored frame", result);
          expect(
            mounted[0].width === result.settled,
            "first restored frame does not use current dimensions",
            result,
          );
          if (change === "half")
            expect(
              result.settled !== result.before,
              "size did not change",
              result,
            );
        }
        expect(result.status === "submitted", "final status", result);
        expect(result.errors.length === 0, "page errors", result.errors);
        await page.close();
        return result;
      },
    );
}

/** Attached-frame publication failures under strict CSP (S-1, H-08, H-13). */
export async function publicationChecks(check, browser, origin) {
  await check(
    8,
    "Orbit attached-frame declaration failures never report a submission",
    async () => {
      const context = await browser.newContext({
        viewport: { width: 1000, height: 700 },
      });
      const rows = [];
      try {
        // Eight discs write each per-frame property once per frame. "first"
        // fails the detached first frame; "attached" lets three frames
        // through; "resize" fails the first write of a changed value after a
        // container resize, so the stale declaration differs from the frame.
        for (const testCase of [
          { property: "transform", mode: "skip", frame: "attached" },
          { property: "width", mode: "skip", frame: "resize" },
          { property: "height", mode: "skip", frame: "resize" },
          { property: "transform", mode: "skip", frame: "first" },
          { property: "transform", mode: "throw", frame: "attached" },
        ]) {
          const page = await open(context, origin, {
            csp: "strict",
            mode: "fault,inspect",
          });
          const row = await page.evaluate(async (testCase) => {
            const h = window.__harness;
            const slot = h.slot({ left: 0, top: 0 });
            const loader = window.L.createLoader({
              container: slot,
              config: { preset: "orbit" },
            });
            const disc = () => {
              const entry = h.shadows.find(
                ([mount]) => mount.parentNode === slot,
              );
              return entry?.[1].firstChild?.firstChild ?? null;
            };
            let before = null;
            if (testCase.frame === "resize") {
              loader.show();
              await h.until(loader, ["submitted", "failed"]);
              await h.frames(2);
              before =
                disc()?.style.getPropertyValue(testCase.property) ?? null;
              Object.assign(h.fault, {
                property: testCase.property,
                mode: testCase.mode,
                match: (value, element) =>
                  element?.parentNode != null && value !== before,
                after: 0,
                remaining: 1,
                hits: 0,
              });
              slot.style.width = "200px";
              slot.style.height = "120px";
            } else {
              Object.assign(h.fault, {
                property: testCase.property,
                mode: testCase.mode,
                // Discs only: a detached canonical reference has no parent.
                match: (_value, element) => element?.parentNode != null,
                after: testCase.frame === "first" ? 0 : 24,
                remaining: 1,
                hits: 0,
              });
              loader.show();
            }
            const state = await h.until(loader, ["failed"], 4000);
            await h.frames(2);
            const current = disc();
            return {
              ...testCase,
              before,
              stale: current?.style.getPropertyValue(testCase.property) ?? null,
              hits: h.fault.hits,
              status: state.status,
              code: state.error?.code ?? null,
              children: slot.childNodes.length,
              cleanup: loader.getDiagnostics().cleanup.length,
              errors: h.errors.slice(),
            };
          }, testCase);
          row.ink = (
            await screenshotInk(page, { x: 0, y: 0, width: 240, height: 160 })
          ).count;
          rows.push(row);
          await page.close();
        }
      } finally {
        await context.close();
      }
      const bad = rows.filter(
        (row) =>
          row.hits !== 1 ||
          row.status !== "failed" ||
          row.code !== "presentation" ||
          row.children !== 0 ||
          row.ink !== 0 ||
          row.errors.length !== 0,
      );
      expect(bad.length === 0, "publication fault rows", bad);
      return rows;
    },
  );
}
