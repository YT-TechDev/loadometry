import assert from "node:assert/strict";
import test from "node:test";
import { normalizeConfig } from "../dist/src/config.js";
import { loaderHandle } from "../dist/src/loader.js";
import { deferred, fixture, settle } from "./fixture.mjs";

const config = normalizeConfig({
  preset: "block",
  object: { durationMs: 10, easing: "linear" },
});

test("D1 handle keeps intent idempotent and establishes time at the first committed frame", async () => {
  const f = fixture({ delay: 10 });
  const loader = loaderHandle(config, f.host);
  assert.deepEqual(loader.getState(), { status: "hidden", paused: false });
  assert.equal(f.listeners.size + f.surfaces.length + f.frames.size, 0);

  loader.pause();
  loader.resume();
  loader.show();
  loader.show();
  loader.pause();
  loader.pause();
  assert.deepEqual(loader.getState(), { status: "pending", paused: true });
  assert.equal(f.timers.size, 1);
  assert.equal(f.initCount, 0);

  f.timer(25);
  await settle();
  f.frame(100);
  assert.deepEqual(f.samples, [{ kind: "timed", ticks: 0, duration: 10_000 }]);
  assert.deepEqual(loader.getState(), { status: "submitted", paused: true });
  assert.equal(f.frames.size, 0);

  f.time(200);
  loader.resume();
  loader.resume();
  f.frame(205);
  assert.equal(f.samples.at(-1).ticks, 5_000);
  const staleFrame = [...f.frames][0];
  loader.hide();
  loader.hide();
  assert.equal(f.surfaces[0].attached, false);
  assert.equal(f.frames.size + f.listeners.size, 0);
  assert.deepEqual(loader.getState(), { status: "hidden", paused: false });

  loader.show();
  f.timer(221);
  await settle();
  staleFrame.fire();
  assert.equal(f.commits.length, 2);
  f.frame(300);
  assert.equal(f.samples.at(-1).ticks, 0);
  assert.deepEqual(loader.getState(), { status: "submitted", paused: false });
  assert.equal(f.initCount, 2);

  loader.destroy();
  loader.destroy();
  loader.hide();
  assert.equal(f.surfaces[1].attached, false);
  assert.equal(f.frames.size + f.timers.size + f.listeners.size, 0);
  assert.deepEqual(loader.getState(), { status: "destroyed", paused: false });
  for (const action of [loader.show, loader.pause, loader.resume])
    assert.throws(action, { code: "destroyed" });
  assert.deepEqual(loader.getConfig(), config);
  assert.notEqual(loader.getConfig(), config);
});

test("D1 reentrant withdrawal cancels an open initialization and retires late resources", async () => {
  const pending = deferred();
  const releases = [];
  let firstSignal;
  let loader;
  const f = fixture({
    async initialize(resources, signal, session) {
      if (f.initCount !== 1) return session;
      firstSignal = signal;
      const acquisition = resources.acquireAsync(
        "late",
        () => pending.promise,
        (resource) => releases.push(resource),
      );
      loader.hide();
      await acquisition;
      return session;
    },
  });
  loader = loaderHandle(config, f.host);
  loader.show();
  assert.equal(firstSignal.aborted, true);
  assert.deepEqual(loader.getState(), { status: "hidden", paused: false });
  assert.equal(f.listeners.size, 0);

  loader.show();
  await settle();
  f.frame(50);
  assert.equal(f.surfaces.length, 1);
  assert.equal(f.commits.length, 1);
  pending.resolve("late result");
  await settle();
  assert.deepEqual(releases, ["late result"]);
  assert.equal(f.surfaces.length, 1);
  assert.deepEqual(loader.getState(), { status: "submitted", paused: false });
  loader.destroy();
});

test("D1 exposes safe failure snapshots and retries a failed activation on explicit show", async () => {
  const releases = [];
  const f = fixture({
    async initialize(resources, _signal, session) {
      const id = f.initCount;
      resources.acquire(
        "resource",
        () => id,
        (id) => releases.push(id),
      );
      if (id === 1) throw new Error("private backend detail");
      return session;
    },
  });
  const loader = loaderHandle(config, f.host);
  loader.show();
  await settle();
  const failed = loader.getState();
  assert.deepEqual(failed, {
    status: "failed",
    paused: false,
    error: { code: "initialization", message: "Loader initialization failed" },
  });
  failed.error.code = "cleanup";
  assert.equal(loader.getState().error.code, "initialization");
  assert.deepEqual(releases, [1]);
  assert.equal(f.listeners.size + f.frames.size, 0);
  assert.equal(f.surfaces.length, 0);
  loader.pause();
  loader.resume();
  assert.equal(f.initCount, 1);

  loader.show();
  loader.show();
  await settle();
  f.frame(900);
  assert.deepEqual(loader.getState(), { status: "submitted", paused: false });
  assert.equal(f.samples.at(-1).ticks, 0);
  assert.equal(f.initCount, 2);
  loader.destroy();
  assert.deepEqual(releases, [1, 2]);
});

test("D1 reduced and unknown motion are static; suspension preserves logical time", async () => {
  const f = fixture({ signals: { preference: "unknown" } });
  const loader = loaderHandle(config, f.host);
  loader.show();
  await settle();
  f.frame(10);
  assert.deepEqual(f.samples.at(-1), { kind: "direct", phase: 0 });
  assert.equal(f.frames.size, 0);

  f.notify({ preference: "reduce", width: 96 });
  f.frame(12);
  assert.deepEqual(f.samples.at(-1), { kind: "direct", phase: 0 });
  assert.equal(f.frames.size, 0);

  f.notify({ width: 0 });
  assert.deepEqual(loader.getState(), { status: "suspended", paused: false });
  assert.equal(f.surfaces[0].attached, false);
  assert.equal(f.frames.size, 0);
  f.notify({ width: 96, preference: "full" });
  f.frame(17);
  assert.equal(f.samples.at(-1).ticks, 7_000);
  assert.equal(f.surfaces[0].attached, true);
  loader.destroy();
});

test("D1 reports deferred cleanup after destroy without reviving retired state", async () => {
  const pending = deferred();
  const f = fixture({
    integration: { onTerminal() {} },
    async initialize(resources, _signal, session) {
      await resources.acquireAsync(
        "late",
        () => pending.promise,
        () => {
          throw new Error("private cleanup detail");
        },
      );
      return session;
    },
  });
  const loader = loaderHandle(config, f.host);
  loader.show();
  loader.destroy();
  assert.deepEqual(loader.getState(), { status: "destroyed", paused: false });
  pending.resolve();
  await settle();
  assert.deepEqual(loader.getState(), { status: "destroyed", paused: false });
  assert.deepEqual(loader.getDiagnostics(), {
    cleanup: [
      {
        activationId: "1",
        code: "cleanup",
        stage: "late",
        residualResourceStatus: "unknown",
      },
    ],
    droppedCleanupCount: 0,
  });
  assert.equal(f.surfaces.length + f.frames.size + f.listeners.size, 0);
});

test("D1 attributes late cleanup across retired generations during replacement and after destroy", async () => {
  const pending = [deferred(), deferred()];
  const releases = [];
  const privateCause = { retiredResource: {} };
  const f = fixture({
    integration: { onTerminal() {} },
    async initialize(resources, _signal, session) {
      const activation = f.initCount;
      if (activation > pending.length) return session;
      const result = pending[activation - 1];
      const failed = resources.acquireAsync(
        "late failure",
        () => result.promise,
        () => {
          releases.push([activation, "failed"]);
          throw privateCause;
        },
      );
      const peer = resources.acquireAsync(
        "late peer",
        () => result.promise,
        () => {
          releases.push([activation, "released"]);
        },
      );
      await Promise.all([failed, peer]);
      return session;
    },
  });
  const loader = loaderHandle(config, f.host);
  loader.show();
  const firstReceipt = f.host.request();
  loader.show();
  loader.hide();
  loader.show();
  loader.hide();
  loader.show();
  await settle();
  f.frame(10);
  assert.deepEqual(loader.getState(), { status: "submitted", paused: false });

  pending[1].resolve();
  await settle();
  assert.deepEqual(releases, [
    [2, "failed"],
    [2, "released"],
  ]);
  assert.deepEqual(loader.getState(), { status: "submitted", paused: false });
  const earlier = loader.getDiagnostics?.();
  const lateFailure = {
    code: "cleanup",
    stage: "late failure",
    residualResourceStatus: "unknown",
  };
  assert.deepEqual(earlier, {
    cleanup: [{ activationId: "2", ...lateFailure }],
    droppedCleanupCount: 0,
  });
  assert.equal(f.surfaces[0].attached, true);

  loader.destroy();
  assert.equal(f.surfaces[0].attached, false);
  pending[0].resolve();
  await settle();
  assert.deepEqual(releases, [
    [2, "failed"],
    [2, "released"],
    [1, "failed"],
    [1, "released"],
  ]);
  assert.deepEqual(loader.getState(), { status: "destroyed", paused: false });
  const final = loader.getDiagnostics();
  assert.deepEqual(final, {
    cleanup: [
      { activationId: "2", ...lateFailure },
      { activationId: "1", ...lateFailure },
    ],
    droppedCleanupCount: 0,
  });
  assert.equal(earlier.cleanup.length, 1);
  assert.notEqual(earlier.cleanup[0], final.cleanup[0]);
  assert.deepEqual(firstReceipt.diagnostics(), []);
  assert.equal(f.commits.length, 1);
  assert.equal(f.frames.size + f.timers.size + f.listeners.size, 0);
});

test("D1 distinguishes failed release stages within one retired activation", async () => {
  const first = deferred();
  const second = deferred();
  const attempts = [];
  const f = fixture({
    integration: { onTerminal() {} },
    async initialize(resources, _signal, session) {
      if (f.initCount !== 1) return session;
      const acquisitions = [
        resources.acquireAsync(
          "release-first",
          () => first.promise,
          () => {
            attempts.push("first");
            throw new Error("private first cause");
          },
        ),
        resources.acquireAsync(
          "release-second",
          () => second.promise,
          () => {
            attempts.push("second");
            throw new Error("private second cause");
          },
        ),
        resources.acquireAsync(
          "release-peer",
          () => second.promise,
          () => {
            attempts.push("peer");
          },
        ),
      ];
      await Promise.all(acquisitions);
      return session;
    },
  });
  const loader = loaderHandle(config, f.host);
  loader.show();
  loader.hide();
  loader.show();
  await settle();
  f.frame(10);

  first.resolve();
  await settle();
  assert.deepEqual(loader.getState(), { status: "submitted", paused: false });
  assert.equal(f.surfaces[0].attached, true);
  const submitted = loader.getDiagnostics();

  loader.destroy();
  assert.equal(f.surfaces[0].attached, false);
  second.resolve();
  await settle();
  assert.deepEqual(attempts, ["first", "second", "peer"]);
  assert.deepEqual(loader.getState(), { status: "destroyed", paused: false });
  assert.equal(f.commits.length, 1);
  assert.equal(f.frames.size + f.timers.size + f.listeners.size, 0);

  const expectedFirst = {
    activationId: "1",
    code: "cleanup",
    stage: "release-first",
    residualResourceStatus: "unknown",
  };
  const destroyed = loader.getDiagnostics();
  assert.deepEqual(destroyed, {
    cleanup: [expectedFirst, { ...expectedFirst, stage: "release-second" }],
    droppedCleanupCount: 0,
  });
  assert.deepEqual(submitted, {
    cleanup: [expectedFirst],
    droppedCleanupCount: 0,
  });
  assert.notEqual(submitted.cleanup[0], destroyed.cleanup[0]);
});

test("D1 bounds retained cleanup reports without changing release attempts", async () => {
  const releases = [];
  const boundedLabel = "a".repeat(64);
  const labels = [boundedLabel, `${boundedLabel}a`, "retired\n", "<retired>"];
  const f = fixture({
    integration: { onTerminal() {} },
    async initialize(resources, _signal, session) {
      const activation = f.initCount;
      resources.acquire(
        labels[activation - 32] ?? "retired",
        () => activation,
        (id) => {
          releases.push(id);
          throw new Error("private cleanup detail");
        },
      );
      return session;
    },
  });
  const loader = loaderHandle(config, f.host);
  for (let index = 0; index < 35; index++) {
    loader.show();
    loader.hide();
  }
  loader.destroy();
  await settle();
  assert.deepEqual(
    releases,
    Array.from({ length: 35 }, (_, index) => index + 1),
  );
  assert.deepEqual(loader.getDiagnostics(), {
    cleanup: releases.slice(3).map((id) => ({
      activationId: String(id),
      code: "cleanup",
      stage: id >= 33 ? null : id === 32 ? boundedLabel : "retired",
      residualResourceStatus: "unknown",
    })),
    droppedCleanupCount: 3,
  });
  assert.deepEqual(loader.getState(), { status: "destroyed", paused: false });
  assert.equal(f.surfaces.length + f.frames.size + f.listeners.size, 0);
});

test("D1 evaluation, presentation and clock failures retire the generation", async () => {
  const cases = [
    {
      code: "evaluation",
      options: { evaluate: () => ({ status: "success", pose: [] }) },
    },
    {
      code: "presentation",
      options: { prepare: () => ({ kind: "invalid staging" }) },
    },
    { code: "clock", options: {} },
  ];
  for (const { code, options } of cases) {
    const f = fixture(options);
    const loader = loaderHandle(config, f.host);
    loader.show();
    await settle();
    f.frame(100);
    if (code === "clock") f.frame(99);
    assert.equal(loader.getState().status, "failed");
    assert.equal(loader.getState().error.code, code);
    assert.equal(f.surfaces[0].attached, false);
    assert.equal(f.frames.size + f.timers.size + f.listeners.size, 0);
    loader.destroy();
  }
});
