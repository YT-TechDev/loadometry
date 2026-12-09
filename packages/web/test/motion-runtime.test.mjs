import assert from "node:assert/strict";
import test from "node:test";
import { normalizeConfig } from "../dist/src/config.js";
import { runtimeLoader } from "../dist/src/loader.js";
import { TrackCursor } from "../dist/src/track.js";
import { deferred, fixture, pose, settle } from "./fixture.mjs";

const units = 2n ** 52n;
const fraction = (n, d) => (BigInt(n) * units) / BigInt(d);

// Fake backend oracle: form the whole rational phase before reducing, then
// quantize the wrapped result. Rust handles the real playback arithmetic.
function advance(raw, elapsed, cycleUs, velocity) {
  const denominator = BigInt(cycleUs) * 1_000_000_000_000n;
  const modulus = denominator * units;
  const numerator = raw * denominator + BigInt(elapsed) * velocity * units;
  return (((numerator % modulus) + modulus) % modulus) / denominator;
}

function track(input = {}, playback = {}) {
  const config = normalizeConfig({ preset: "orbit", object: input, playback });
  return new TrackCursor(config.object, config.playback);
}

test("D2 exact cursor boundaries and signed reduction survive long elapsed time", () => {
  const repeat = track({ durationMs: 1, easing: "easeInOutCubic" });
  const reverse = track(
    { durationMs: 1, easing: "easeInOutCubic" },
    { direction: "reverse" },
  );
  const pingPong = track({ durationMs: 1, loop: "pingPong" });
  for (const [ticks, forward, backward, foldedCycle] of [
    [0, 0n, 0n, 0n],
    [1, fraction(1, 1000), fraction(999, 1000), fraction(1, 2000)],
    [999, fraction(999, 1000), fraction(1, 1000), fraction(999, 2000)],
    [1000, 0n, 0n, units / 2n],
    [1001, fraction(1, 1000), fraction(999, 1000), fraction(1001, 2000)],
    [2000, 0n, 0n, 0n],
    [
      Number.MAX_SAFE_INTEGER,
      fraction(991, 1000),
      fraction(9, 1000),
      fraction(991, 2000),
    ],
  ]) {
    assert.equal(repeat.position(ticks, advance), forward);
    assert.equal(reverse.position(ticks, advance), backward);
    assert.equal(pingPong.position(ticks, advance), foldedCycle);
  }
  assert.equal(repeat.position(999, advance), repeat.position(999, advance));
  assert.throws(() => repeat.position(Number.MAX_SAFE_INTEGER + 1, advance));
  assert.throws(() => repeat.position(-1, advance));
  assert.throws(() => repeat.position(0.5, advance));
});

test("D2 named rates multiply and legacy durations sample exact integer microseconds", () => {
  const scaled = track({ durationMs: 8, rate: 0.5 }, { speed: 3.5 });
  assert.equal(scaled.position(1_000, advance), fraction(7, 32));
  assert.equal(scaled.position(32_000, advance), 0n);
  // Decimal rate quantizes once, equally on every sample.
  const rounded = track({ durationMs: 1, rate: 1.0000004 });
  assert.equal(rounded.position(1000, advance), 0n);
  const roundedUp = track({ durationMs: 1, rate: 1.0000006 });
  assert.equal(roundedUp.position(1000, advance), fraction(1, 1_000_000));
  assert.notEqual(
    rounded.position(1000, advance),
    roundedUp.position(1000, advance),
  );

  const legacy = track({ durationMs: 4_294_967 });
  const duration = 4_294_967_000;
  for (const ticks of [
    0,
    duration - 1,
    duration,
    duration + 1,
    Number.MAX_SAFE_INTEGER,
  ]) {
    assert.deepEqual(legacy.sample(ticks, true, "repeat"), {
      kind: "timed",
      ticks,
      duration,
    });
  }
  const block = normalizeConfig({
    preset: "block",
    object: { durationMs: 1 },
  });
  const blockLegacy = new TrackCursor(block.object, block.playback);
  assert.deepEqual(blockLegacy.sample(101_001, true, "pingPong"), {
    kind: "timed",
    ticks: 101_001,
    duration: 1_000,
  });
});

const orbit = {
  preset: "orbit",
  object: { count: 1, durationMs: 640, phase: 0.125 },
  camera: { motion: { type: "right", durationMs: 1280, phase: 0.25 } },
};

function runtime(config = orbit, options = {}) {
  const f = fixture(options);
  let initialized = 0;
  const seen = [];
  const orbitBinding = (geometry, sample, view) => {
    seen.push({ kind: "orbit", geometry, sample, view });
    const x =
      sample.kind === "composed" ? Number(sample.raw) / Number(units) : 0;
    const y = view ? Number(view.raw) / Number(units) : 0;
    return {
      status: "success",
      frame: Array.from({ length: geometry.count }, () => [x, y, 0]),
    };
  };
  const blockBinding = (motion, sample) => {
    seen.push({ kind: "block", motion, sample });
    const full =
      (sample.kind === "composed" && sample.raw === units / 2n) ||
      (sample.kind === "timed" &&
        sample.ticks % (2 * sample.duration) === sample.duration);
    return {
      status: "success",
      pose: pose(motion.h, full ? motion.h + motion.g : motion.h),
    };
  };
  const surface = f.platform.surface;
  if (options.stage) {
    f.platform.surface = () => ({
      ...surface(),
      stage: options.stage,
    });
  }
  const loader = runtimeLoader(
    normalizeConfig(config),
    f.platform,
    {
      async initializeOrbit(resources, signal) {
        initialized++;
        const evaluate = options.initialize
          ? await options.initialize(resources, signal, orbitBinding)
          : orbitBinding;
        return { evaluate, advance };
      },
      async initializeBlock() {
        initialized++;
        return { evaluate: blockBinding, advance };
      },
    },
    options.delay,
  );
  return {
    ...f,
    loader,
    seen,
    initialized: () => initialized,
    positions() {
      const { sample, view } = seen.at(-1);
      assert.equal(sample.kind, "composed");
      return [sample.raw, view.raw];
    },
  };
}

test("D2 applies independent rate, direction and duration changes at one sampled transition", async () => {
  const f = runtime();
  const { loader } = f;
  loader.show();
  await settle();
  f.frame(1000);
  assert.deepEqual(f.positions(), [fraction(1, 8), fraction(1, 4)]);
  f.frame(1160);
  assert.deepEqual(f.positions(), [fraction(3, 8), fraction(3, 8)]);

  const before = f.clockReads.length;
  f.time(1200);
  loader.configure({
    ...orbit,
    playback: { speed: 2, direction: "reverse" },
    object: { ...orbit.object, rate: 2, durationMs: 800 },
    camera: { motion: { ...orbit.camera.motion, rate: 0.5, durationMs: 1600 } },
  });
  assert.equal(f.clockReads.length - before, 1);
  f.frame(1200);
  assert.deepEqual(f.positions(), [fraction(7, 16), fraction(13, 32)]);
  f.frame(1250);
  assert.deepEqual(f.positions(), [fraction(3, 16), fraction(3, 8)]);
  assert.equal(f.initialized(), 1);
  assert.equal(f.surfaces.length, 1);

  loader.pause();
  f.frame(1400);
  assert.deepEqual(f.positions(), [fraction(3, 16), fraction(3, 8)]);
  assert.equal(f.frames.size, 0);
  loader.resume();
  f.frame(1450);
  assert.deepEqual(f.positions(), [fraction(15, 16), fraction(11, 32)]);
  loader.destroy();
});

test("D2 changes one configured phase or camera path without resetting the peer", async () => {
  const { loader, ...f } = runtime();
  loader.show();
  await settle();
  f.frame(1000);
  f.frame(1160);
  loader.pause();
  f.frame(1160);

  const phaseEdit = loader.getConfig();
  loader.configure({
    ...phaseEdit,
    object: { ...phaseEdit.object, phase: 0.75 },
  });
  f.frame(1250);
  assert.deepEqual(f.positions(), [fraction(3, 4), fraction(3, 8)]);

  const pathEdit = loader.getConfig();
  loader.configure({
    ...pathEdit,
    camera: {
      ...pathEdit.camera,
      motion: { ...pathEdit.camera.motion, type: "left" },
    },
  });
  f.frame(1350);
  assert.deepEqual(f.positions(), [fraction(3, 4), fraction(1, 4)]);
  assert.equal(f.seen.at(-1).view.motion.type, "left");

  loader.resume();
  f.frame(1510);
  assert.deepEqual(f.positions(), [0n, fraction(3, 8)]);
  loader.pause();
  loader.reset();
  f.frame(1800);
  assert.deepEqual(f.positions(), [fraction(3, 4), fraction(1, 4)]);
  assert.deepEqual(loader.getState(), { status: "submitted", paused: true });
  assert.equal(f.frames.size, 0);
  loader.destroy();
});

test("D2 rejection is atomic and structural changes synchronously retire the old visual", async () => {
  const f = runtime();
  const { loader } = f;
  loader.show();
  await settle();
  f.frame(1000);
  f.frame(1160);
  const previous = loader.getConfig();
  const commits = [...f.commits];
  const originalSurface = f.surfaces.at(-1);
  assert.throws(() => loader.configure({ ...orbit, playback: { speed: 9 } }), {
    code: "invalid-config",
  });
  assert.throws(
    () =>
      loader.configure({
        preset: "block",
        camera: { motion: { type: "fixed" } },
      }),
    { code: "unsupported-config" },
  );
  assert.deepEqual(loader.getConfig(), previous);
  assert.deepEqual(f.commits, commits);
  assert.equal(originalSurface.attached, true);

  loader.pause();
  const staleWake = [...f.frames][0];
  loader.configure({ ...orbit, object: { ...orbit.object, count: 2 } });
  assert.equal(originalSurface.attached, false);
  staleWake.fire();
  assert.deepEqual(f.commits, commits);
  await settle();
  f.frame(1500);
  assert.deepEqual(f.positions(), [fraction(3, 8), fraction(3, 8)]);
  assert.equal(f.seen.at(-1).geometry.count, 2);
  assert.equal(f.surfaces.at(-1).attached, true);
  assert.equal(loader.getState().paused, true);

  loader.configure({ preset: "block", object: { phase: 0.5 } });
  assert.equal(f.surfaces.at(-1).attached, false);
  await settle();
  f.frame(1600);
  assert.equal(f.seen.at(-1).kind, "block");
  assert.equal(f.seen.at(-1).sample.raw, units / 2n);
  assert.equal(loader.getState().paused, true);
  loader.destroy();
  for (const mutate of [() => loader.configure(orbit), () => loader.reset()])
    assert.throws(mutate, { code: "destroyed" });
});

test("D2 config changes use the latest settings across delay, initialization and suspension", async () => {
  const pending = deferred();
  const f = runtime(orbit, {
    delay: 20,
    async initialize(_resources, _signal, evaluate) {
      await pending.promise;
      return evaluate;
    },
  });
  const { loader } = f;
  loader.show();
  f.time(5);
  loader.configure({ ...orbit, object: { ...orbit.object, phase: 0.5 } });
  assert.equal(f.timers.size, 1);
  assert.equal(f.initialized(), 0);
  f.timer(20);
  assert.equal(f.initialized(), 1);
  f.time(300);
  f.notify({ width: 0 });
  loader.configure({
    ...orbit,
    object: { ...orbit.object, phase: 0.75 },
    camera: { motion: { ...orbit.camera.motion, phase: 0.5 } },
  });
  loader.reset();
  pending.resolve();
  await settle();
  assert.equal(f.frames.size, 0);
  assert.equal(f.commits.length, 0);
  f.time(800);
  f.notify({ width: 48 });
  f.frame(1000);
  assert.deepEqual(f.positions(), [fraction(3, 4), fraction(1, 2)]);
  assert.equal(f.initialized(), 1);

  f.notify({ width: 0 });
  f.time(1080);
  loader.configure({ ...loader.getConfig(), playback: { speed: 2 } });
  assert.equal(f.frames.size, 0);
  f.time(1160);
  f.notify({ width: 24 });
  f.frame(1160);
  assert.deepEqual(f.positions(), [fraction(1, 8), fraction(11, 16)]);
  loader.destroy();
});

test("D2 reduced motion presents direct phases without freezing the logical tracks", async () => {
  const f = runtime();
  const { loader } = f;
  loader.show();
  await settle();
  f.frame(1000);
  f.notify({ preference: "reduce" });
  f.frame(1160);
  assert.deepEqual(f.seen.at(-1).sample, { kind: "direct", phase: 0 });
  assert.equal(f.seen.at(-1).view.raw, 0n);
  assert.equal(f.frames.size, 0);

  f.time(1240);
  loader.configure({ ...loader.getConfig(), playback: { speed: 2 } });
  f.frame(1300);
  assert.equal(f.seen.at(-1).sample.kind, "direct");
  assert.equal(f.frames.size, 0);

  f.notify({ preference: "full" });
  f.frame(1320);
  assert.deepEqual(f.positions(), [fraction(3, 4), fraction(9, 16)]);
  loader.destroy();

  const block = runtime({
    preset: "block",
    playback: { direction: "reverse", speed: 5 },
    object: { gap: 0, loop: "repeat", phase: 0.5, easing: "easeInOutCubic" },
  });
  block.loader.show();
  await settle();
  block.frame(50);
  assert.deepEqual(block.seen.at(-1).sample, { kind: "direct", phase: 0 });
  assert.equal(block.frames.size, 0);
  block.loader.destroy();
});

test("D2 hidden and failed handles store configuration without sampling retired anchors", async () => {
  const f = runtime();
  const { loader } = f;
  loader.show();
  await settle();
  f.frame(1000);
  f.frame(1160);
  loader.reset();
  f.frame(1200);
  loader.hide();
  const hiddenReads = f.clockReads.length;
  loader.configure({ ...orbit, playback: { speed: 2 } });
  loader.reset();
  assert.deepEqual(loader.getState(), { status: "hidden", paused: false });
  assert.equal(f.clockReads.length, hiddenReads);
  assert.equal(f.frames.size, 0);

  loader.show();
  await settle();
  f.frame(1300);
  assert.deepEqual(f.positions(), [fraction(1, 8), fraction(1, 4)]);
  f.frame(1460);
  loader.reset();
  f.frame(1500);
  f.frame(1499);
  assert.equal(loader.getState().status, "failed");
  assert.equal(loader.getState().error.code, "clock");
  const failedReads = f.clockReads.length;
  loader.configure(orbit);
  loader.reset();
  assert.equal(loader.getConfig().playback.speed, 1);
  assert.equal(loader.getState().status, "failed");
  assert.equal(f.clockReads.length, failedReads);
  assert.equal(f.frames.size, 0);

  loader.show();
  await settle();
  f.frame(1600);
  assert.deepEqual(f.positions(), [fraction(1, 8), fraction(1, 4)]);
  assert.deepEqual(loader.getState(), { status: "submitted", paused: false });
  loader.destroy();
});

test("D2 discards a prepared frame after a reentrant configure call", async () => {
  let retiredStaging = 0;
  let change = true;
  const f = runtime(orbit, {
    stage() {
      if (change) {
        change = false;
        f.loader.configure({
          ...orbit,
          object: { ...orbit.object, phase: 0.5 },
        });
      }
      return () => retiredStaging++;
    },
  });
  f.loader.show();
  await settle();
  f.frame(1000);
  assert.equal(f.commits.length, 0);
  assert.equal(retiredStaging, 1);
  f.frame(1400);
  assert.deepEqual(f.positions(), [fraction(1, 2), fraction(1, 4)]);
  assert.equal(f.commits.length, 1);
  assert.equal(retiredStaging, 2);
  assert.equal(f.initialized(), 1);
  f.loader.destroy();
});

test("D2 replacement keeps diagnostics attributed to the retired acquisition", async () => {
  const pending = deferred();
  const attempts = [];
  let signal;
  const f = runtime(orbit, {
    async initialize(resources, initialSignal, evaluate) {
      signal = initialSignal;
      await resources.acquireAsync(
        "retired-orbit",
        () => pending.promise,
        (value) => {
          attempts.push(value);
          throw new Error("orbit resource release failed");
        },
      );
      return evaluate;
    },
  });
  f.loader.show();
  assert.equal(signal.aborted, false);
  f.loader.configure({ preset: "block" });
  assert.equal(signal.aborted, true);
  await settle();
  f.frame(1100);
  pending.resolve("old acquisition");
  await settle();
  assert.deepEqual(attempts, ["old acquisition"]);
  assert.equal(f.surfaces.length, 1);
  assert.deepEqual(f.loader.getDiagnostics(), {
    cleanup: [
      {
        activationId: "1",
        code: "cleanup",
        stage: "retired-orbit",
        residualResourceStatus: "unknown",
      },
    ],
    droppedCleanupCount: 0,
  });
  assert.deepEqual(f.loader.getState(), { status: "submitted", paused: false });
  f.loader.destroy();
  assert.deepEqual(attempts, ["old acquisition"]);
});
