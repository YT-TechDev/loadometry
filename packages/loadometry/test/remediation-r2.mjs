// Phase 5B-R2 regression checks for the independent Phase 5B-Q-R1 findings:
// F02 import safety and capability admission without optional host
// capabilities (item 2), F03 revocation when a wake cancellation detects
// document identity loss (item 2) and F05 exact browser-canonical Orbit
// CSSOM verification under strict CSP (item 8). Every case runs against the
// packed tarball or its test build in a controlled local page.
import { expect, open, screenshotInk } from "./common.mjs";

/** Opens a page without asserting a clean load, so import failures are data. */
async function openTolerant(context, origin, params) {
  const page = await context.newPage();
  const query = new URLSearchParams({ pkg: "pkg", csp: "none", ...params });
  await page.goto(`${origin}/page?${query}`);
  await page.waitForFunction(() => window.__ready === true);
  return page;
}

/** Host capabilities that the package must not need at import. */
export const removalSets = [
  ["AbortController"],
  ["WebAssembly"],
  [
    "AbortController",
    "AbortSignal",
    "WebAssembly",
    "atob",
    "ResizeObserver",
    "matchMedia",
  ],
];

export async function importChecks(check, context, origin) {
  for (const removed of removalSets)
    await check(
      2,
      `import without ${removed.join(", ")} succeeds; valid creation fails terminally as unsupported-environment`,
      async () => {
        const page = await openTolerant(context, origin, {
          mode: "spy,inspect",
          remove: removed.join(","),
        });
        const result = await page.evaluate(async () => {
          const h = window.__harness;
          const L = window.L;
          const out = {
            removed: h.removed,
            loadErrors: h.errors.slice(),
            imported: L !== undefined,
          };
          if (!L) return out;
          out.exports = Object.keys(L).sort();
          const slot = h.slot();
          const config = { preset: "orbit" };
          const invalid = { preset: "orbit", object: { size: -1 } };
          let normalized;
          out.normalize = h.code(() => {
            normalized = L.normalizeConfig(config);
          });
          out.normalizedPreset = normalized?.preset ?? null;
          // Step 1 precedes enrollment: invalid options keep their code.
          out.invalidConfig = h.code(() =>
            L.createLoader({ container: slot, config: invalid }),
          );
          out.unsupportedPreset = h.code(() =>
            L.createLoader({ container: slot, config: { preset: "none" } }),
          );
          out.invalidDelay = h.code(() =>
            L.createLoader({ container: slot, config, delayMs: -1 }),
          );
          out.missingContainer = h.code(() => L.createLoader({ config }));
          out.beforeEnrollment = h.listeners.length;
          // Step 3: enrollment cannot capture the missing capability.
          out.first = h.code(() => L.createLoader({ container: slot, config }));
          out.second = h.code(() =>
            L.createLoader({ container: slot, config }),
          );
          out.invalidAfter = h.code(() =>
            L.createLoader({ container: slot, config: invalid }),
          );
          // Failed is terminal even once the capability returns.
          h.restoreRemoved();
          out.afterRestore = h.code(() =>
            L.createLoader({ container: slot, config }),
          );
          await h.frames(2);
          out.listeners = h.listeners.filter(([kind]) => kind === "add");
          out.shadows = h.shadows.length;
          out.children = slot.childNodes.length;
          out.errors = h.errors.slice();
          return out;
        });
        await page.close();
        expect(
          result.removed.length === removed.length,
          "globals were not removed",
          result.removed,
        );
        expect(
          result.imported && result.loadErrors.length === 0,
          "import failed without the capability",
          result.loadErrors,
        );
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
        expect(
          result.normalize === "accepted" &&
            result.normalizedPreset === "orbit",
          "normalizeConfig",
          result,
        );
        expect(
          result.invalidConfig === "invalid-config" &&
            result.unsupportedPreset === "unsupported-config" &&
            result.invalidDelay === "invalid-config" &&
            result.missingContainer === "invalid-config" &&
            result.invalidAfter === "invalid-config",
          "invalid options keep their precedence",
          result,
        );
        expect(
          result.first === "unsupported-environment" &&
            result.second === "unsupported-environment" &&
            result.afterRestore === "unsupported-environment",
          "valid creation fails terminally as unsupported-environment",
          result,
        );
        expect(
          result.listeners.length === 0 &&
            result.shadows === 0 &&
            result.children === 0 &&
            result.errors.length === 0,
          "failed enrollment acquired listeners or resources",
          result,
        );
        return result;
      },
    );
}

/**
 * F03: a hide, pause or destroy during document identity loss retires a
 * pending wake. Its cancellation detects the loss; the original root is then
 * restored in the same task, before any other package call can observe it.
 */
export async function wakeRevocationChecks(check, context, origin) {
  for (const [path, action] of [
    ["frame", "hide"],
    ["frame", "pause"],
    ["frame", "destroy"],
    ["timer", "hide"],
    ["timer", "destroy"],
  ])
    await check(
      2,
      `identity loss detected by a ${path} wake cancellation (${action}) revokes the enrollment; restoring the root does not restore it`,
      async () => {
        const page = await open(context, origin, { pkg: "test" });
        const result = await page.evaluate(
          async ([path, action]) => {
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
            // Drawable: the delay timer wake is armed.
            await h.until(delayed, ["pending"]);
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
            const target = path === "frame" ? animating : delayed;
            const root = document.documentElement;
            const replacement = document.createElement("html");
            replacement.append(document.createElement("body"));
            document.replaceChild(replacement, root);
            // The only package call during the loss retires the target's
            // pending wake; the original root returns in the same task.
            const actionCode = h.code(() => target[action]());
            document.replaceChild(root, replacement);
            const restored = document.documentElement === root;
            const atRestore = statuses();
            const evaluationsBefore = test.state.evaluations;
            await h.sleep(300);
            test.release();
            await h.sleep(500);
            const after = statuses();
            const evaluationsAfter = test.state.evaluations;
            const cleanup = Object.fromEntries(
              Object.entries(handles).map(([key, loader]) => [
                key,
                loader.getDiagnostics().cleanup.length,
              ]),
            );
            const container = h.slot();
            const create = h.code(() =>
              createLoader({ container, config: { preset: "orbit" } }),
            );
            const createInvalid = h.code(() =>
              createLoader({
                container,
                config: { preset: "orbit", object: { size: -1 } },
              }),
            );
            const reshow = h.code(() => paused.show());
            return {
              before,
              actionCode,
              restored,
              atRestore,
              after,
              evaluationsBefore,
              evaluationsAfter,
              cleanup,
              create,
              createInvalid,
              reshow,
              children: container.childNodes.length,
              errors: h.errors.slice(),
            };
          },
          [path, action],
        );
        await page.close();
        expect(
          result.restored &&
            result.before.animating === "submitted" &&
            result.before.paused === "submitted" &&
            result.before.pending === "pending" &&
            result.before.delayed === "pending" &&
            result.before.hidden === "hidden",
          "fixture states before the loss",
          result,
        );
        expect(
          result.actionCode === "accepted",
          "the retiring call",
          result.actionCode,
        );
        expect(
          Object.values(result.after).every((status) => status === "destroyed"),
          "every handle destroyed after the detected loss",
          result,
        );
        expect(
          result.evaluationsAfter === result.evaluationsBefore,
          "obsolete work evaluated or published after the loss",
          result,
        );
        expect(
          result.create === "unsupported-environment" &&
            result.createInvalid === "invalid-config" &&
            result.reshow === "destroyed" &&
            result.children === 0,
          "restoring the root restored the enrollment",
          result,
        );
        expect(result.errors.length === 0, "page errors", result.errors);
        return result;
      },
    );
}

const r1Pixels = (text) => {
  const end = text.length - 2;
  if (end < 1 || text.slice(end) !== "px") return Number.NaN;
  return Number(text.slice(0, end));
};
const r1Near = (actual, expected) =>
  Math.abs(actual - expected) <= 1e-3 + 1e-5 * Math.abs(expected);
/** The Phase 5B-R1 acceptance rule, to classify what R1 would have accepted. */
function r1Accepts(property, stale, written) {
  if (property !== "transform")
    return r1Near(r1Pixels(stale), r1Pixels(written));
  const numbers = (text) => {
    const inner = text.slice("translate(".length, -1);
    const parts = inner.split(",").map((part) => r1Pixels(part.trim()));
    return parts.length === 1 ? [parts[0], 0] : parts;
  };
  if (!stale.startsWith("translate(") || !stale.endsWith(")")) return false;
  const [left, top] = numbers(written);
  const [x, y] = numbers(stale);
  return r1Near(x, left) && r1Near(y, top);
}

/** Containers from the smallest test size to Chromium's exponent notation. */
export const canonicalContainers = [
  ["small", 48, 32],
  ["ordinary", 240, 160],
  ["large", 4000, 3000],
  ["exponent", 2400000, 1600000],
];
/** Orbit size deltas, from identical canonical values to distinct ones. */
export const sizeDeltas = [1e-15, 1e-10, 1e-8, 1e-7, 1e-6, 1e-5, 1e-3];

/**
 * F05: two identical static loaders A and B; one write of one per-frame
 * property of one of A's discs is suppressed during a reconfiguration, so it
 * keeps the previous frame's canonical declaration. B shows the intended one.
 */
export async function canonicalChecks(check, browser, origin) {
  await check(
    8,
    "Orbit accepts identical canonical declarations and refuses distinct stale ones",
    async () => {
      const context = await browser.newContext({
        viewport: { width: 1000, height: 700 },
        reducedMotion: "reduce",
      });
      const rows = [];
      try {
        for (const [container, width, height] of canonicalContainers) {
          const page = await open(context, origin, {
            csp: "strict",
            mode: "fault,inspect",
          });
          const pageRows = await page.evaluate(
            async ({ width, height, deltas }) => {
              const h = window.__harness;
              const { createLoader } = window.L;
              const config = (size) => ({
                preset: "orbit",
                object: { size },
              });
              const discOf = (slot, index) => {
                const entry = h.shadows.find(
                  ([mount]) => mount.parentNode === slot,
                );
                return entry?.[1].firstChild?.childNodes[index] ?? null;
              };
              const out = [];
              let caseIndex = 0;
              for (const property of ["width", "height", "transform"])
                for (const delta of deltas) {
                  const index = caseIndex++ % 8;
                  const slots = [0, 1].map(() =>
                    h.slot({ width, height, left: 0, top: 0 }),
                  );
                  const [a, b] = slots.map((slot) =>
                    createLoader({ container: slot, config: config(0.25) }),
                  );
                  a.show();
                  b.show();
                  await h.until(a, ["submitted", "failed"]);
                  await h.until(b, ["submitted", "failed"]);
                  await h.frames(2);
                  const discA = discOf(slots[0], index);
                  const discB = discOf(slots[1], index);
                  const before = discA?.style.getPropertyValue(property);
                  const beforeB = discB?.style.getPropertyValue(property);
                  const seen = [];
                  Object.assign(h.fault, {
                    property,
                    mode: "skip",
                    after: 0,
                    remaining: 1,
                    hits: 0,
                    match: (value, element) => {
                      if (element !== discA) return false;
                      seen.push(value);
                      return true;
                    },
                  });
                  a.configure(config(0.25 + delta));
                  b.configure(config(0.25 + delta));
                  await h.frames(4);
                  const stateA = a.getState();
                  const row = {
                    property,
                    delta,
                    disc: index,
                    before,
                    beforeB,
                    written: seen[0] ?? null,
                    stale: discA?.style.getPropertyValue(property) ?? null,
                    intended: discB?.style.getPropertyValue(property) ?? null,
                    hits: h.fault.hits,
                    statusA: stateA.status,
                    codeA: stateA.error?.code ?? null,
                    statusB: b.getState().status,
                    childrenA: slots[0].childNodes.length,
                  };
                  h.fault.remaining = 0;
                  h.fault.match = undefined;
                  a.destroy();
                  b.destroy();
                  for (const slot of slots) slot.remove();
                  out.push(row);
                }
              return { rows: out, errors: h.errors.slice() };
            },
            { width, height, deltas: sizeDeltas },
          );
          for (const row of pageRows.rows) {
            row.container = container;
            row.identical = row.stale === row.intended;
            row.r1Accepts =
              row.written !== null &&
              r1Accepts(row.property, row.stale, row.written);
            row.errors = pageRows.errors;
            rows.push(row);
          }
          await page.close();
        }
      } finally {
        await context.close();
      }
      // Per class and outcome, so a failing run still records every row.
      const summary = {};
      for (const row of rows) {
        const kind = row.property === "transform" ? "transform" : "size";
        const label = row.identical
          ? "identical"
          : row.r1Accepts
            ? "distinct-within-r1-tolerance"
            : "distinct-beyond-r1-tolerance";
        const key = `${row.container} ${kind} ${label} -> ${row.statusA}`;
        summary[key] = (summary[key] ?? 0) + 1;
      }
      const invalid = rows.filter(
        (row) =>
          row.hits !== 1 ||
          row.before !== row.beforeB ||
          row.stale !== row.before ||
          row.statusB !== "submitted" ||
          row.errors.length !== 0,
      );
      expect(invalid.length === 0, "fault or control rows", {
        invalid,
        summary,
      });
      const wrong = rows.filter((row) =>
        row.identical
          ? row.statusA !== "submitted" || row.childrenA !== 1
          : row.statusA !== "failed" ||
            row.codeA !== "presentation" ||
            row.childrenA !== 0,
      );
      expect(wrong.length === 0, "canonical verification rows", {
        summary,
        wrong,
      });
      // Coverage: each class is exercised for size and transform values.
      const covered = (filter) => rows.some(filter);
      const coverage = {
        identicalSize: covered(
          (r) => r.identical && r.property !== "transform",
        ),
        identicalTransform: covered(
          (r) => r.identical && r.property === "transform",
        ),
        distinctSizeWithinR1: covered(
          (r) => !r.identical && r.r1Accepts && r.property !== "transform",
        ),
        distinctTransformWithinR1: covered(
          (r) => !r.identical && r.r1Accepts && r.property === "transform",
        ),
        distinctBeyondR1: covered((r) => !r.identical && !r.r1Accepts),
      };
      expect(
        Object.values(coverage).every(Boolean),
        "canonical classes not exercised",
        coverage,
      );
      return { coverage, summary, rows };
    },
  );

  await check(
    8,
    "Orbit exact verification passes motion and resize at small, ordinary, large and exponent sizes",
    async () => {
      const context = await browser.newContext({
        viewport: { width: 1000, height: 700 },
      });
      const rows = [];
      try {
        for (const [container, width, height] of canonicalContainers) {
          const page = await open(context, origin, {
            pkg: "test",
            csp: "strict",
            mode: "inspect",
          });
          const row = await page.evaluate(
            async ({ width, height }) => {
              const h = window.__harness;
              const test = window.__loadometryTest;
              const slot = h.slot({ width, height });
              const loader = window.L.createLoader({
                container: slot,
                config: { preset: "orbit" },
              });
              loader.show();
              const first = await h.until(loader, ["submitted", "failed"]);
              const start = test.state.evaluations;
              await h.frames(30);
              const moving = test.state.evaluations - start;
              slot.style.width = `${Math.round(width * 0.7)}px`;
              slot.style.height = `${Math.round(height * 0.9)}px`;
              await h.frames(10);
              const resized = test.state.evaluations - start;
              const state = loader.getState();
              loader.destroy();
              return {
                first: first.status,
                moving,
                resized,
                status: state.status,
                code: state.error?.code ?? null,
                errors: h.errors.slice(),
              };
            },
            { width, height },
          );
          row.container = container;
          rows.push(row);
          await page.close();
        }
      } finally {
        await context.close();
      }
      const bad = rows.filter(
        (row) =>
          row.first !== "submitted" ||
          row.status !== "submitted" ||
          row.moving < 10 ||
          row.resized <= row.moving ||
          row.errors.length !== 0,
      );
      expect(bad.length === 0, "motion or resize rows", bad);
      return rows;
    },
  );

  await check(
    8,
    "an Orbit canonical reference that is not established fails the preparation",
    async () => {
      const context = await browser.newContext({
        viewport: { width: 1000, height: 700 },
      });
      try {
        const page = await open(context, origin, {
          csp: "strict",
          mode: "fault,inspect",
        });
        const row = await page.evaluate(async () => {
          const h = window.__harness;
          const slot = h.slot({ left: 0, top: 0 });
          const loader = window.L.createLoader({
            container: slot,
            config: { preset: "orbit" },
          });
          loader.show();
          await h.until(loader, ["submitted", "failed"]);
          await h.frames(2);
          // Once attached, the only parentless element written per frame is
          // the detached canonical reference.
          Object.assign(h.fault, {
            property: "transform",
            mode: "skip",
            after: 0,
            remaining: 1,
            hits: 0,
            match: (_value, element) =>
              element !== undefined && element.parentNode === null,
          });
          const state = await h.until(loader, ["failed"], 2000);
          await h.frames(2);
          return {
            hits: h.fault.hits,
            status: state.status,
            code: state.error?.code ?? null,
            children: slot.childNodes.length,
            errors: h.errors.slice(),
          };
        });
        row.ink = (
          await screenshotInk(page, { x: 0, y: 0, width: 240, height: 160 })
        ).count;
        await page.close();
        expect(
          row.hits === 1 &&
            row.status === "failed" &&
            row.code === "presentation" &&
            row.children === 0 &&
            row.ink === 0 &&
            row.errors.length === 0,
          "reference failure row",
          row,
        );
        return row;
      } finally {
        await context.close();
      }
    },
  );
}
