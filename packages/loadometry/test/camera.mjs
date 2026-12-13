// Phase 8F-2 packed-package camera acceptance (ADR-0011): createCameraLoader
// shape and F03 precedence, the application-owned interaction example with
// real pointer input, a timed trajectory across an equal-value configure,
// container reuse and ownership loss, reduced motion, and probe counts for
// dormant reads and idle wakes. Runs under item 1 of acceptance.mjs.
import { expect, open, screenshotInk } from "./common.mjs";

const NORM = 2 ** -46;
/** |dot| of unit quaternions near 1 means the same rotation. */
const sameRotation = (a, b, tolerance = 1e-12) =>
  Math.abs(Math.abs(a.reduce((sum, value, i) => sum + value * b[i], 0)) - 1) <=
  tolerance;
const exact = (a, b) =>
  a.zoom === b.zoom && a.orientation.every((v, i) => v === b.orientation[i]);

function multiply([ax, ay, az, aw], [bx, by, bz, bw]) {
  return [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ];
}

export async function cameraChecks(check, context, origin) {
  await check(
    1,
    "createCameraLoader: handle shape, F03 precedence and inactive answers",
    async () => {
      const page = await open(context, origin);
      const result = await page.evaluate(() => {
        const { createCameraLoader, createLoader } = window.L;
        const h = window.__harness;
        const command = {
          target: { orientation: [1, 0, 0, 0], zoom: 1 },
          durationMs: 100,
        };
        const out = {};
        out.invalidCreate = h.code(() =>
          createCameraLoader({ container: h.slot(), config: {} }),
        );
        out.unsupportedCreate = h.code(() =>
          createCameraLoader({ container: h.slot(), config: { preset: "x" } }),
        );
        const block = createCameraLoader({
          container: h.slot({ left: 250 }),
          config: { preset: "block" },
        });
        out.block = [
          h.code(() => block.transitionCamera(null)),
          h.code(() => block.holdCamera()),
          h.code(() => block.getCameraPose()),
        ];
        block.destroy();
        out.destroyed = [
          h.code(() => block.transitionCamera(null)),
          h.code(() => block.holdCamera()),
          h.code(() => block.getCameraPose()),
        ];
        const orbit = createCameraLoader({
          container: h.slot({ left: 500 }),
          config: {
            preset: "orbit",
            camera: { yawDeg: 90, pitchDeg: 0, rollDeg: 0, zoom: 0.5 },
          },
        });
        const legacy = createLoader({
          container: h.slot({ top: 200 }),
          config: { preset: "orbit" },
        });
        out.keys = Object.keys(orbit).sort();
        out.legacyKeys = Object.keys(legacy).sort();
        out.frozen = Object.isFrozen(orbit) && Object.isFrozen(legacy);
        out.hidden = [
          orbit.transitionCamera(command),
          orbit.holdCamera(),
          orbit.getCameraPose(),
        ];
        out.invalidCommand = [
          null,
          { ...command, extra: 1 },
          { target: { orientation: [0, 0, 0, 0], zoom: 1 }, durationMs: 0 },
          { target: { orientation: [1, 0, 0, 0], zoom: 2 }, durationMs: 0 },
          { ...command, durationMs: 60_001 },
          { ...command, easing: "bounce" },
        ].map((input) => h.code(() => orbit.transitionCamera(input)));
        const error = (() => {
          try {
            orbit.transitionCamera(null);
          } catch (caught) {
            return caught;
          }
        })();
        out.errorClass = error instanceof window.L.LoaderError;
        orbit.destroy();
        legacy.destroy();
        return out;
      });
      expect(
        result.invalidCreate === "invalid-config",
        "A at creation",
        result,
      );
      expect(
        result.unsupportedCreate === "unsupported-config",
        "unsupported preset at creation",
        result,
      );
      expect(
        result.block.every((code) => code === "unsupported-config"),
        "Block precedes admission",
        result,
      );
      expect(
        result.destroyed.every((code) => code === "destroyed"),
        "destroyed precedes Block",
        result,
      );
      expect(
        JSON.stringify(result.keys) ===
          JSON.stringify(
            [
              ...result.legacyKeys,
              "getCameraPose",
              "holdCamera",
              "transitionCamera",
            ].sort(),
          ) && result.frozen,
        "camera handle adds exactly three methods",
        result,
      );
      const [accepted, held, pose] = result.hidden;
      expect(
        accepted === false &&
          held === null &&
          pose.zoom === 0.5 &&
          sameRotation(pose.orientation, [0, Math.SQRT1_2, 0, Math.SQRT1_2]),
        "hidden: false, null and the configured pose",
        result,
      );
      expect(
        result.invalidCommand.every((code) => code === "invalid-config") &&
          result.errorClass,
        "command admission",
        result,
      );
      await page.close();
      return result;
    },
  );

  await check(
    1,
    "interaction example: takeover, immediate drag and wheel, finite home, synchronous cleanup",
    async () => {
      const page = await open(context, origin);
      const clip = { x: 0, y: 0, width: 240, height: 160 };
      const home = await page.evaluate(async () => {
        const { createCameraLoader } = window.L;
        const h = window.__harness;
        const slot = h.slot();
        const loader = createCameraLoader({
          container: slot,
          config: { preset: "orbit", object: { count: 6 } },
        });
        loader.show();
        await h.until(loader, ["submitted", "failed"]);
        await h.frames(2);
        const { attachCameraInteraction } = await import(
          "/example/interaction.js"
        );
        const detach = attachCameraInteraction(loader, slot);
        window.__camera = { loader, detach, slot };
        return loader.getCameraPose();
      });
      const before = (await screenshotInk(page, clip)).count;
      await page.mouse.move(120, 80);
      await page.mouse.down();
      await page.mouse.move(170, 80, { steps: 5 });
      await page.mouse.up();
      const dragged = await page.evaluate(async () => {
        await window.__harness.frames(2);
        return window.__camera.loader.getCameraPose();
      });
      const after = (await screenshotInk(page, clip)).count;
      const expected = multiply(
        [0, Math.sin(0.25), 0, Math.cos(0.25)],
        home.orientation,
      );
      expect(
        dragged.zoom === home.zoom &&
          sameRotation(dragged.orientation, expected, 1e-9),
        "drag applies an immediate yaw of 50 px x 0.01 rad",
        { home, dragged, expected },
      );
      expect(before > 0 && after > 0, "nonblank render", { before, after });

      await page.mouse.wheel(0, 300);
      const zoomed = await page.evaluate(async () => {
        await window.__harness.frames(2);
        return window.__camera.loader.getCameraPose();
      });
      // Engines differ in wheel delta units; the direction is common.
      expect(
        zoomed.zoom < home.zoom &&
          zoomed.zoom >= 0.25 &&
          sameRotation(zoomed.orientation, dragged.orientation, NORM),
        "wheel zooms immediately and keeps the orientation",
        { zoomed },
      );

      await page.mouse.dblclick(120, 80);
      const trajectory = await page.evaluate(async () => {
        const { loader } = window.__camera;
        const h = window.__harness;
        const early = loader.getCameraPose();
        await h.sleep(250);
        const middle = loader.getCameraPose();
        await h.sleep(700);
        await h.frames(2);
        return { early, middle, end: loader.getCameraPose() };
      });
      expect(
        !sameRotation(trajectory.middle.orientation, home.orientation, 1e-6) &&
          sameRotation(trajectory.end.orientation, home.orientation, NORM) &&
          trajectory.end.zoom === home.zoom,
        "double click returns home with one finite transition",
        { home, trajectory },
      );

      const cleanup = await page.evaluate(() => {
        const { loader, detach, slot } = window.__camera;
        detach();
        loader.destroy();
        return { children: slot.childNodes.length, state: loader.getState() };
      });
      await page.mouse.move(120, 80);
      await page.mouse.down();
      await page.mouse.move(200, 120, { steps: 3 });
      await page.mouse.up();
      expect(
        cleanup.children === 0 &&
          cleanup.state.status === "destroyed" &&
          page.pageErrors.length === 0,
        "synchronous cleanup; detached listeners send nothing",
        { cleanup, errors: page.pageErrors },
      );
      await page.close();
      return { home, dragged, zoomed, trajectory, ink: [before, after] };
    },
  );

  await check(
    1,
    "timed trajectory across an equal-value configure; a base change starts from configuration",
    async () => {
      const page = await open(context, origin);
      const result = await page.evaluate(async () => {
        const { createCameraLoader } = window.L;
        const h = window.__harness;
        const config = {
          preset: "orbit",
          camera: { yawDeg: 0, pitchDeg: 0, rollDeg: 0, zoom: 0.5 },
        };
        const loader = createCameraLoader({ container: h.slot(), config });
        loader.show();
        await h.until(loader, ["submitted", "failed"]);
        await h.frames(2);
        const before = loader.getConfig();
        const t0 = h.native.now();
        loader.transitionCamera({
          target: { orientation: [1, 0, 0, 0], zoom: 1 },
          durationMs: 800,
        });
        const samples = [];
        for (let i = 0; i < 6; i++) {
          await h.sleep(80);
          // A React-style fresh object with equal values keeps the segment.
          if (i === 1) loader.configure(JSON.parse(JSON.stringify(config)));
          samples.push([h.native.now() - t0, loader.getCameraPose().zoom]);
        }
        await h.sleep(900);
        await h.frames(2);
        const end = loader.getCameraPose();
        const unchanged =
          JSON.stringify(loader.getConfig()) === JSON.stringify(before) &&
          JSON.stringify(loader.getState()) ===
            JSON.stringify({ status: "submitted", paused: false });
        loader.configure({
          ...config,
          camera: { ...config.camera, yawDeg: 90 },
        });
        const rebased = loader.getCameraPose();
        loader.destroy();
        return { samples, end, unchanged, rebased };
      });
      const { samples, end, rebased } = result;
      // Timer jitter only shortens the interior: samples past 750 ms of the
      // 800 ms segment are not asserted to be interior.
      const interior = samples.filter(([t]) => t < 750);
      expect(
        interior.length >= 3 &&
          interior.every(([, zoom]) => zoom > 0.5 && zoom < 1) &&
          samples.every(([, zoom], i) => !i || zoom >= samples[i - 1][1]),
        "interior samples advance monotonically without a reset",
        result,
      );
      expect(
        exact(end, { orientation: [1, 0, 0, 0], zoom: 1 }),
        "exact target at the deadline",
        result,
      );
      expect(
        result.unchanged,
        "camera state is absent from getConfig and getState",
        result,
      );
      expect(
        rebased.zoom === 0.5 &&
          sameRotation(rebased.orientation, [0, Math.SQRT1_2, 0, Math.SQRT1_2]),
        "a base change starts from the configured camera",
        result,
      );
      await page.close();
      return result;
    },
  );

  await check(
    1,
    "container reuse, legacy coexistence, container loss and reduced motion",
    async () => {
      const page = await open(context, origin);
      const result = await page.evaluate(async () => {
        const { createCameraLoader, createLoader } = window.L;
        const h = window.__harness;
        const slot = h.slot();
        const config = { preset: "helix", camera: { zoom: 0.75 } };
        const command = {
          target: { orientation: [0, 0, 1, 0], zoom: 0.5 },
          durationMs: 0,
        };
        const first = createCameraLoader({ container: slot, config });
        first.show();
        await h.until(first, ["submitted", "failed"]);
        first.transitionCamera(command);
        const commanded = first.getCameraPose();
        first.destroy();
        const emptied = slot.childNodes.length;
        const second = createCameraLoader({ container: slot, config });
        const reused = second.getCameraPose();
        const legacy = createLoader({
          container: h.slot({ left: 250 }),
          config: { preset: "orbit" },
        });
        second.show();
        legacy.show();
        await h.until(second, ["submitted", "failed"]);
        await h.until(legacy, ["submitted", "failed"]);
        second.transitionCamera(command);
        // Container loss is terminal: the destroyed precedence applies.
        slot.remove();
        await h.frames(3);
        await h.sleep(50);
        const lost = {
          state: second.getState(),
          codes: [
            h.code(() => second.transitionCamera(command)),
            h.code(() => second.holdCamera()),
            h.code(() => second.getCameraPose()),
          ],
        };
        const legacyState = legacy.getState().status;
        second.destroy();
        legacy.destroy();
        return { commanded, emptied, reused, lost, legacyState };
      });
      expect(
        exact(result.commanded, { orientation: [0, 0, 1, 0], zoom: 0.5 }) &&
          result.emptied === 0 &&
          result.reused.zoom === 0.75,
        "a new loader on a reused container starts from configuration",
        result,
      );
      expect(
        result.lost.state.status === "destroyed" &&
          result.lost.state.error.code === "invalid-container" &&
          result.lost.codes.every((code) => code === "destroyed") &&
          result.legacyState === "submitted",
        "container loss: destroyed precedence; the legacy loader is unaffected",
        result,
      );

      await page.emulateMedia({ reducedMotion: "reduce" });
      const reduced = await page.evaluate(async () => {
        const { createCameraLoader } = window.L;
        const h = window.__harness;
        const loader = createCameraLoader({
          container: h.slot({ top: 200 }),
          config: { preset: "orbit" },
        });
        loader.show();
        await h.until(loader, ["submitted", "failed"]);
        await h.frames(2);
        const accepted = loader.transitionCamera({
          target: { orientation: [1, 0, 0, 0], zoom: 0.5 },
          durationMs: 5_000,
        });
        const pose = loader.getCameraPose();
        loader.destroy();
        return { accepted, pose };
      });
      await page.emulateMedia({ reducedMotion: null });
      expect(
        reduced.accepted &&
          exact(reduced.pose, { orientation: [1, 0, 0, 0], zoom: 0.5 }),
        "reduced motion applies a finite transition at its target",
        reduced,
      );
      await page.close();
      return { ...result, reduced };
    },
  );

  await check(
    1,
    "probe: dormant reads compile nothing; a static camera idles; a transition ends",
    async () => {
      const page = await open(context, origin, { pkg: "test" });
      const result = await page.evaluate(async () => {
        const { createCameraLoader } = window.L;
        const h = window.__harness;
        const { state } = window.__loadometryTest;
        const command = (durationMs) => ({
          target: { orientation: [1, 0, 0, 0], zoom: 1 },
          durationMs,
        });
        const loader = createCameraLoader({
          container: h.slot(),
          config: { preset: "wave", object: { amplitude: 0 } },
        });
        loader.getCameraPose();
        loader.holdCamera();
        loader.transitionCamera(command(100));
        const dormant = {
          compiles: state.compiles,
          evaluations: state.evaluations,
        };
        loader.show();
        await h.until(loader, ["submitted", "failed"]);
        await h.sleep(300);
        const e0 = state.evaluations;
        await h.sleep(300);
        const idle = state.evaluations - e0;
        loader.transitionCamera(command(300));
        await h.sleep(100);
        const read0 = state.evaluations;
        loader.getCameraPose();
        const interiorRead = state.evaluations - read0;
        await h.sleep(600);
        const e1 = state.evaluations;
        await h.sleep(300);
        const after = state.evaluations - e1;
        const stored0 = state.evaluations;
        loader.getCameraPose();
        loader.holdCamera();
        const storedReads = state.evaluations - stored0;
        loader.destroy();
        return {
          dormant,
          idle,
          transition: e1 - e0,
          interiorRead,
          after,
          storedReads,
        };
      });
      expect(
        result.dormant.compiles === 0 && result.dormant.evaluations === 0,
        "dormant reads initialize nothing",
        result,
      );
      expect(
        result.idle === 0 && result.after === 0,
        "no idle wakes before or after a transition",
        result,
      );
      expect(
        result.transition > 1 &&
          result.interiorRead === 1 &&
          result.storedReads === 0,
        "frames while running; one pose sample per interior read; none for stored poses",
        result,
      );
      await page.close();
      return result;
    },
  );
}
