// Item 6: actual iframe lifecycle (P-2) with the acceptance build, so the old
// realm's evaluation count can be read after its frame navigates or is removed.
import { expect, open, screenshotInk } from "./common.mjs";

async function addFrame(page, src, left, top = 200) {
  const id = await page.evaluate(
    async ({ src, left, top }) => {
      const frame = document.createElement("iframe");
      frame.id = `frame${document.querySelectorAll("iframe").length}`;
      frame.style.left = `${left}px`;
      frame.style.top = `${top}px`;
      const loaded = new Promise((resolve) =>
        frame.addEventListener("load", resolve, { once: true }),
      );
      frame.src = src;
      document.body.append(frame);
      await loaded;
      return frame.id;
    },
    { src, left, top },
  );
  const frame = await (await page.$(`#${id}`)).contentFrame();
  await frame.waitForFunction(() => window.__ready === true);
  return { id, frame, left, top };
}

/** Parent loader that must stay unaffected by frame lifecycle events. */
async function parentLoader(page) {
  return page.evaluate(async () => {
    const h = window.__harness;
    window.__parent = window.L.createLoader({
      container: h.slot(),
      config: { preset: "orbit" },
    });
    window.__parent.show();
    return (await h.until(window.__parent, ["submitted", "failed"])).status;
  });
}

async function parentState(page) {
  return page.evaluate(async () => {
    const h = window.__harness;
    const before = window.__loadometryTest.state.evaluations;
    await h.sleep(250);
    return {
      status: window.__parent.getState().status,
      advancing: window.__loadometryTest.state.evaluations > before,
      errors: h.errors.slice(),
    };
  });
}

function frameUrl(origin) {
  return `${origin}/page?${new URLSearchParams({ pkg: "test", csp: "none" })}`;
}

export async function iframeItems(check, context, origin, crossOrigin) {
  for (const [label, target] of [
    ["same-origin", origin],
    ["cross-origin", crossOrigin],
  ])
    await check(
      6,
      `enrollment and presentation inside a ${label} iframe`,
      async () => {
        const page = await open(context, origin, { pkg: "test" });
        const parent = await parentLoader(page);
        const { frame, left, top } = await addFrame(
          page,
          frameUrl(target),
          300,
        );
        const inner = await frame.evaluate(async () => {
          const h = window.__harness;
          const loader = window.L.createLoader({
            container: h.slot(),
            config: { preset: "orbit" },
          });
          loader.show();
          const state = await h.until(loader, ["submitted", "failed"]);
          await h.frames(3);
          return {
            status: state.status,
            top: window.top !== window,
            origin: location.origin,
          };
        });
        const ink = await screenshotInk(page, {
          x: left,
          y: top,
          width: 240,
          height: 160,
        });
        const after = await parentState(page);
        expect(
          parent === "submitted" && inner.status === "submitted",
          "statuses",
          { parent, inner },
        );
        expect(inner.top, "loader ran in a nested browsing context");
        expect(ink.count > 200, "frame ink", ink);
        expect(
          after.status === "submitted" && after.advancing,
          "parent unaffected",
          after,
        );
        expect(
          page.pageErrors.length === 0 && after.errors.length === 0,
          "errors",
          page.pageErrors,
        );
        await page.close();
        return { parent, inner, ink: ink.count, after };
      },
    );

  await check(
    6,
    "containers from the parent or another frame are rejected",
    async () => {
      const page = await open(context, origin, { pkg: "test" });
      await parentLoader(page);
      const first = await addFrame(page, frameUrl(origin), 300);
      const second = await addFrame(page, frameUrl(origin), 600);
      const cross = await addFrame(page, frameUrl(crossOrigin), 300, 420);
      const result = await page.evaluate(
        ({ first, second }) => {
          const h = window.__harness;
          const one = document.getElementById(first).contentWindow;
          const two = document.getElementById(second).contentWindow;
          const config = { preset: "orbit" };
          const own = one.L.createLoader({
            container: one.__harness.slot(),
            config,
          });
          const rows = {
            "frame with parent container": h.code(() =>
              one.L.createLoader({ container: h.slot({ left: 700 }), config }),
            ),
            "frame with sibling frame container": h.code(() =>
              one.L.createLoader({ container: two.__harness.slot(), config }),
            ),
            "parent with frame container": h.code(() =>
              window.L.createLoader({
                container: one.__harness.slot({ left: 250 }),
                config,
              }),
            ),
            "unenrolled sibling with parent container": h.code(() =>
              two.L.createLoader({
                container: h.slot({ left: 700, top: 200 }),
                config,
              }),
            ),
          };
          own.destroy();
          return rows;
        },
        { first: first.id, second: second.id },
      );
      const crossFrame = await cross.frame.evaluate(() => {
        try {
          return { parentDocument: typeof window.parent.document };
        } catch (error) {
          return { parentDocument: error.name };
        }
      });
      for (const [row, code] of Object.entries(result))
        expect(code === "invalid-container", row, code);
      expect(
        crossFrame.parentDocument === "SecurityError",
        "cross-origin parent nodes unreachable",
        crossFrame,
      );
      const after = await parentState(page);
      expect(
        after.status === "submitted" && after.advancing,
        "parent unaffected",
        after,
      );
      await page.close();
      return {
        ...result,
        crossOriginParentDocument: crossFrame.parentDocument,
      };
    },
  );

  for (const action of ["navigation", "removal"])
    for (const phase of ["pending initialization", "submitted"])
      await check(
        6,
        `same-origin frame ${action} during ${phase} publishes nothing afterwards`,
        async () => {
          const page = await open(context, origin, { pkg: "test" });
          await parentLoader(page);
          const { id } = await addFrame(page, frameUrl(origin), 300);
          const before = await page.evaluate(
            async ({ id, pending }) => {
              const h = window.__harness;
              const realm = document.getElementById(id).contentWindow;
              if (pending) realm.__loadometryTest.hold();
              const loader = realm.L.createLoader({
                container: realm.__harness.slot(),
                config: { preset: "orbit" },
              });
              realm.__harness.watch(loader);
              loader.show();
              const state = pending
                ? await h.sleep(300).then(() => loader.getState())
                : await h.until(loader, ["submitted", "failed"]);
              window.__old = {
                realm: realm.__harness,
                test: realm.__loadometryTest,
                loader,
                L: realm.L,
              };
              return {
                status: state.status,
                compiles: realm.__loadometryTest.state.compiles,
                evaluations: realm.__loadometryTest.state.evaluations,
              };
            },
            { id, pending: phase === "pending initialization" },
          );
          const after = await page.evaluate(
            async ({ id, action, origin }) => {
              const h = window.__harness;
              const frame = document.getElementById(id);
              if (action === "navigation") {
                const loaded = new Promise((resolve) =>
                  frame.addEventListener("load", resolve, { once: true }),
                );
                frame.src = `${origin}/blank`;
                await loaded;
              } else frame.remove();
              const old = window.__old;
              old.test.release();
              await h.sleep(400);
              return {
                atPagehide: old.realm.atPagehide ?? null,
                status: old.loader.getState().status,
                evaluations: old.test.state.evaluations,
                show: h.code(() => old.loader.show()),
                create: h.code(() =>
                  old.L.createLoader({
                    container: old.realm.slot(),
                    config: { preset: "orbit" },
                  }),
                ),
                createInvalidContainer: h.code(() =>
                  old.L.createLoader({
                    container: {},
                    config: { preset: "orbit" },
                  }),
                ),
                createInvalidConfig: h.code(() =>
                  old.L.createLoader({ container: {}, config: {} }),
                ),
                realmErrors: old.realm.errors.slice(),
              };
            },
            { id, action, origin },
          );
          const parent = await parentState(page);
          const pending = phase === "pending initialization";
          expect(
            before.status === (pending ? "pending" : "submitted"),
            "status before",
            before,
          );
          if (pending)
            expect(
              before.evaluations === 0,
              "nothing evaluated before release",
              before,
            );
          expect(after.status === "destroyed", "old handle destroyed", after);
          const frozenAt = after.atPagehide
            ? after.atPagehide.evaluations
            : before.evaluations;
          if (pending)
            expect(after.evaluations === 0, "evaluated after release", after);
          else
            expect(
              after.evaluations === frozenAt,
              "evaluated after revocation",
              { frozenAt, after },
            );
          expect(
            after.show === "destroyed",
            "old handle is destroyed",
            after.show,
          );
          expect(
            after.create === "unsupported-environment",
            "E: revoked package instance",
            after.create,
          );
          expect(
            after.createInvalidContainer === "unsupported-environment",
            "E > C",
            after,
          );
          expect(
            after.createInvalidConfig === "invalid-config",
            "A > E",
            after,
          );
          expect(
            after.realmErrors.length === 0,
            "errors in the old realm",
            after.realmErrors,
          );
          expect(
            parent.status === "submitted" && parent.advancing,
            "parent unaffected",
            parent,
          );
          expect(
            page.pageErrors.length === 0 && parent.errors.length === 0,
            "errors escaped",
            page.pageErrors,
          );
          await page.close();
          return { before, after, parent };
        },
      );

  for (const action of ["navigation", "removal"])
    for (const phase of ["pending initialization", "submitted"])
      await check(
        6,
        `cross-origin frame ${action} during ${phase} leaves the parent unaffected`,
        async () => {
          const page = await open(context, origin, { pkg: "test" });
          const frameErrors = [];
          page.on("console", (message) => {
            if (message.type() === "error") frameErrors.push(message.text());
          });
          await parentLoader(page);
          const { id, frame } = await addFrame(
            page,
            frameUrl(crossOrigin),
            300,
          );
          const pending = phase === "pending initialization";
          const before = await frame.evaluate(async (pending) => {
            const h = window.__harness;
            if (pending) window.__loadometryTest.hold();
            const loader = window.L.createLoader({
              container: h.slot(),
              config: { preset: "orbit" },
            });
            h.watch(loader);
            loader.show();
            const state = pending
              ? await h.sleep(300).then(() => loader.getState())
              : await h.until(loader, ["submitted"]);
            return {
              status: state.status,
              evaluations: window.__loadometryTest.state.evaluations,
            };
          }, pending);
          await page.evaluate(
            async ({ id, action, crossOrigin }) => {
              const frame = document.getElementById(id);
              if (action === "navigation") {
                const loaded = new Promise((resolve) =>
                  frame.addEventListener("load", resolve, { once: true }),
                );
                frame.src = `${crossOrigin}/blank`;
                await loaded;
              } else frame.remove();
              await window.__harness.sleep(400);
            },
            { id, action, crossOrigin },
          );
          const messages = await page.evaluate(() =>
            window.__harness.messages.filter((message) => message?.pagehide),
          );
          const parent = await parentState(page);
          expect(
            before.status === (pending ? "pending" : "submitted"),
            "status before",
            before,
          );
          expect(
            parent.status === "submitted" && parent.advancing,
            "parent unaffected",
            parent,
          );
          expect(
            page.pageErrors.length === 0 && parent.errors.length === 0,
            "errors escaped",
            page.pageErrors,
          );
          expect(frameErrors.length === 0, "console errors", frameErrors);
          for (const message of messages)
            expect(
              message.pagehide.status === "destroyed",
              "revoked at pagehide",
              message,
            );
          await page.close();
          return { before, pagehideMessages: messages, parent };
        },
      );
}
