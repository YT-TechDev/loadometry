import assert from "node:assert/strict";
import test from "node:test";
import { deferred, fixture, motion, pose, settle } from "./fixture.mjs";

const direct = { kind: "direct", phase: 0 };
const tick = (ticks, duration = 10_000) => ({ kind: "timed", ticks, duration });
const published = (f) => f.commits.map((c) => JSON.parse(c).sample);

test("B / T1 · a static commit anchors later full motion", async () => {
  const f = fixture({ signals: { preference: "reduce" } });
  f.host.show();
  await settle();
  f.frame(10);
  assert.deepEqual(published(f), [direct]);
  assert.equal(f.frames.size, 0);
  f.notify({ preference: "full" });
  f.frame(20);
  assert.deepEqual(published(f), [direct, tick(10_000)]);
});

test("C / R6 · obsolete frame cannot consume or replace the current request", async () => {
  const f = fixture();
  f.host.show();
  await settle();
  assert.equal(f.frames.size, 1);
  const stale = [...f.frames][0];
  f.notify({ visible: false });
  assert.equal(f.frames.size, 0);
  f.notify({ visible: true });
  const current = [...f.frames][0];
  stale.fire();
  assert.deepEqual([...f.frames], [current]);
  assert.deepEqual(f.samples, []);
  f.frame(10);
  f.frame(5010);
  assert.deepEqual(f.samples, [tick(0), tick(5_000_000)]);
  assert.equal(f.frames.size, 1);
});

test("D / Q10 · early timer rechecks the lower bound and withdrawal revokes it", async () => {
  const f = fixture({ delay: 100 });
  const request = f.host.show();
  assert.equal(f.timers.size, 1);
  assert.equal(f.host.show(), request);
  assert.equal(f.timers.size, 1);
  f.timer(20);
  assert.equal([...f.timers][0].ms, 80);
  f.time(30);
  const stale = [...f.timers][0];
  request.withdraw();
  f.time(120);
  stale.fire();
  await settle();
  assert.equal(f.initCount, 0);
  assert.equal(f.frames.size, 0);
  assert.equal(f.listeners.size, 0);
});

test("E / R1 and R8 · reentry publishes only the latest staging at the next wake", async () => {
  let next = true;
  const f = fixture({
    prepare(_pose, context) {
      if (next) {
        next = false;
        f.notify({ width: 48, height: 48 });
        f.host.theme("new");
        f.notify({ width: 96, height: 96 });
        assert.equal(f.frames.size, 0);
      }
      return JSON.stringify(context);
    },
  });
  f.host.show();
  await settle();
  f.frame(10);
  assert.deepEqual(f.commits, []);
  assert.equal(f.frames.size, 1);
  f.frame(19);
  assert.deepEqual(f.samples, [tick(0), tick(0)]);
  assert.deepEqual(f.commits.map(JSON.parse), [
    { width: 96, height: 96, theme: "new" },
  ]);
});

test("F / Q11 · late init releases its original resource once", async () => {
  const first = deferred();
  const released = [];
  const f = fixture({
    async initialize(resources, _signal, session) {
      if (f.initCount === 1) {
        await resources.acquireAsync(
          "late",
          () => first.promise,
          (value) => released.push(value),
        );
      }
      return session;
    },
  });
  const stale = f.host.show();
  assert.equal(f.initCount, 1);
  const live = f.host.replace();
  await settle();
  f.frame(10);
  first.resolve("A");
  await settle();
  assert.deepEqual(released, ["A"]);
  stale.withdraw();
  assert.deepEqual(published(f), [tick(0)]);
  assert.deepEqual(live.diagnostics(), []);
});

test("G / Q19 · invalid dimensions stop before acquisition", () => {
  const f = fixture({ signals: { width: -1 } });
  const request = f.host.show();
  assert.ok(request);
  assert.equal(request.diagnostics()[0].stage, "dimensions");
  assert.equal(f.initCount, 0);
});

test("H / H-02 · preparation receives an immutable, owned admitted pose", async () => {
  const borrowed = pose(motion.h);
  const f = fixture({
    evaluate: () => ({ status: "success", pose: borrowed }),
    prepare(value) {
      borrowed[0].center[0] = 9;
      assert.equal(value[0].center[0], -motion.h);
      assert.ok(Object.isFrozen(value[0].center));
      return "owned";
    },
  });
  f.host.show();
  await settle();
  f.frame(10);
  assert.deepEqual(f.commits, ["owned"]);
});

test("Q06/Q09 · repeated samples and late wakes use the slot clock, not frame time", async () => {
  const f = fixture({ motion: { ...motion, duration: 1000 } });
  const sparse = fixture({ motion: { ...motion, duration: 1000 } });
  f.host.show();
  sparse.host.show();
  await settle();
  for (const at of [4, 4.5, 4.5, 5, 6, 37.5]) f.frame(at);
  for (const at of [4, 5, 6, 37.5]) sparse.frame(at);
  assert.deepEqual(
    f.samples,
    [0, 500, 500, 1000, 2000, 33_500].map((t) => tick(t, 1000)),
  );
  assert.deepEqual(
    sparse.samples,
    [0, 1000, 2000, 33_500].map((t) => tick(t, 1000)),
  );
  assert.equal(f.clockReads.length, 6);
  assert.equal(f.frames.size, 1);
});

test("Q07 · safe tick boundary, and local failure on the next tick", async () => {
  const f = fixture({ motion: { ...motion, duration: 3 } });
  const request = f.host.show();
  await settle();
  f.frame(-9_007_199_254_739.992);
  f.time(0);
  request.pause(true);
  request.pause(false);
  f.frame(0.9990234375);
  assert.deepEqual(f.samples.at(-1), tick(Number.MAX_SAFE_INTEGER, 3));
  f.frame(1);
  assert.deepEqual(
    f.samples.map((s) => s.ticks),
    [0, Number.MAX_SAFE_INTEGER],
  );
  assert.equal(request.diagnostics()[0].stage, "clock");
  assert.equal(f.surfaces[0].attached, false);
  assert.equal(f.frames.size, 0);
  for (const invalid of [3, NaN, Infinity]) {
    const other = fixture();
    const receipt = other.host.show();
    await settle();
    other.frame(4);
    other.frame(invalid);
    assert.equal(receipt.diagnostics()[0].stage, "clock");
    assert.equal(other.commits.length, 1);
  }
});

test("Q08 · explicit pause holds time, application suppression does not", async () => {
  for (const paused of [true, false]) {
    const f = fixture({ motion: { ...motion, duration: 100_000 } });
    const request = f.host.show();
    await settle();
    f.frame(0);
    f.time(30);
    if (paused) {
      request.pause(true);
      f.frame(35);
      assert.equal(f.frames.size, 0);
    } else {
      f.host.suppress(true);
      assert.equal(f.frames.size, 0);
      assert.equal(f.surfaces[0].attached, false);
    }
    f.time(80);
    if (paused) request.pause(false);
    else f.host.suppress(false);
    f.frame(90);
    assert.equal(f.samples.at(-1).ticks, paused ? 40_000 : 90_000);
  }
});

test("T2 · pause and resume before readiness or deadline add zero ticks", async () => {
  for (const blocked of ["delay", "readiness"]) {
    const ready = deferred();
    const f = fixture({
      delay: blocked === "delay" ? 10 : 0,
      initialize: async (_resources, _signal, session) => {
        if (blocked === "readiness") await ready.promise;
        return session;
      },
    });
    const request = f.host.show();
    f.time(5);
    request.pause(true);
    f.time(8);
    request.pause(false);
    assert.deepEqual(f.samples, []);
    assert.equal(f.frames.size, 0);
    if (blocked === "delay") f.timer(10);
    else ready.resolve();
    await settle();
    f.frame(10);
    assert.deepEqual(published(f), [tick(0)]);
  }
});

test("T3 · first commit holds B=0 while paused, including reduced motion", async () => {
  for (const reduced of [false, true]) {
    const f = fixture({ signals: { preference: reduced ? "reduce" : "full" } });
    const request = f.host.show();
    f.time(5);
    request.pause(true);
    await settle();
    f.frame(10);
    assert.equal(f.frames.size, 0);
    f.time(18);
    if (reduced) f.notify({ preference: "full" });
    request.pause(false);
    f.frame(18);
    f.frame(20);
    assert.deepEqual(published(f), [
      reduced ? direct : tick(0),
      tick(0),
      tick(2000),
    ]);
  }
});

test("T4 · reducing motion does not freeze the running clock before explicit pause", async () => {
  const f = fixture({ signals: { preference: "reduce" } });
  const request = f.host.show();
  await settle();
  f.frame(10);
  f.time(15);
  request.pause(true);
  f.notify({ preference: "full" });
  f.frame(20);
  assert.deepEqual(published(f), [direct, tick(5000)]);
  assert.equal(f.frames.size, 0);
});

test("T5 · a hidden or zero ready activation has no origin, including after replacement", async () => {
  for (const makeIneligible of [{ visible: false }, { width: 0 }]) {
    for (const renew of [false, true]) {
      const f = fixture({ signals: { preference: "reduce" } });
      const request = f.host.show();
      f.notify(makeIneligible);
      await settle();
      assert.equal(f.initCount, 1);
      f.time(15);
      f.notify({ preference: "full" });
      if (renew) {
        f.time(16);
        request.withdraw();
        f.host.show();
        assert.equal(f.initCount, 1);
      }
      assert.equal(f.frames.size, 0);
      assert.deepEqual(f.samples, []);
      f.time(renew ? 30 : 20);
      f.notify({ visible: true, width: 160 });
      await settle();
      f.frame(renew ? 30 : 20);
      assert.deepEqual(published(f), [tick(0)]);
    }
  }
});

test("T6 · hidden and zero size suppress work, with a running clock on restoration", async () => {
  for (const suppress of [{ visible: false }, { height: 0 }]) {
    const f = fixture();
    f.host.show();
    await settle();
    f.frame(10);
    f.time(12);
    f.notify(suppress);
    assert.equal(f.frames.size, 0);
    assert.equal(f.surfaces[0].attached, false);
    f.time(25);
    f.notify({ visible: true, height: 160 });
    f.frame(25);
    assert.deepEqual(published(f), [tick(0), tick(15_000)]);
  }
});

test("T7 · combined pause, zero size and reduction in both restoration orders", async () => {
  for (const resumeWhileZero of [false, true]) {
    const f = fixture({ signals: { preference: "reduce" } });
    const request = f.host.show();
    await settle();
    f.frame(10);
    f.time(14);
    request.pause(true);
    f.time(16);
    f.notify({ width: 0 });
    f.time(18);
    if (resumeWhileZero) request.pause(false);
    else f.notify({ preference: "full" });
    assert.equal(f.frames.size, 0);
    f.time(22);
    f.notify({ width: 160 });
    f.frame(22);
    f.time(25);
    if (resumeWhileZero) f.notify({ preference: "full" });
    else request.pause(false);
    f.frame(25);
    f.frame(28);
    assert.deepEqual(
      published(f),
      resumeWhileZero
        ? [direct, direct, tick(11_000), tick(14_000)]
        : [direct, tick(4000), tick(4000), tick(7000)],
    );
  }
});

test("T8 / R2 · reduction during moving prepare invalidates its sample and provisional origin", async () => {
  for (const earlierCommit of [false, true]) {
    let inject = false;
    const f = fixture({
      prepare() {
        if (inject) {
          inject = false;
          f.notify({ preference: "reduce" });
        }
      },
    });
    f.host.show();
    await settle();
    if (earlierCommit) f.frame(10);
    inject = true;
    f.frame(18);
    assert.deepEqual(published(f), earlierCommit ? [tick(0)] : []);
    assert.equal(f.samples.at(-1).ticks, earlierCommit ? 8000 : 0);
    f.frame(19);
    assert.equal(f.frames.size, 0);
    f.notify({ preference: "full" });
    f.frame(21);
    assert.deepEqual(
      published(f),
      earlierCommit ? [tick(0), direct, tick(11_000)] : [direct, tick(2000)],
    );
  }
});

test("R1 · size changes away and back invalidate an already-open attempt", async () => {
  let inject = false;
  const f = fixture({
    prepare() {
      if (!inject) return;
      inject = false;
      f.notify({ width: 48 });
      assert.equal(f.surfaces[0].attached, true);
      f.notify({ width: 160 });
    },
  });
  f.host.show();
  await settle();
  f.frame(0);
  inject = true;
  f.frame(5);
  assert.deepEqual(published(f), [tick(0)]);
  f.frame(6);
  assert.deepEqual(published(f), [tick(0), tick(6000)]);
});

test("R3 · destroy detaches synchronously, releases idle resources, and fences entered resize", async (t) => {
  let active;
  let interrupt = false;
  const f = fixture({
    initialize(resources, _signal, session) {
      active = resources.acquire(
        "active",
        () => "A",
        () => f.events.push("release-A"),
      );
      resources.acquire(
        "idle",
        () => "X",
        () => f.events.push("release-X"),
      );
      return session;
    },
    prepare() {
      active.use(() => {
        if (!interrupt) return;
        f.events.push("resize-enter");
        f.host.destroy();
        assert.equal(f.surfaces[0].attached, false);
        assert.equal(f.listeners.size, 0);
        assert.throws(() => active.use(() => undefined), /retired/);
        assert.equal(f.events.includes("release-A"), false);
        f.events.push("resize-exit");
      });
    },
  });
  const receipt = f.host.show();
  await settle();
  f.frame(0);
  interrupt = true;
  f.notify({ width: 48 });
  f.frame(2);
  f.host.destroy();
  assert.deepEqual(f.events, [
    "commit",
    "resize-enter",
    "detach",
    "unsubscribe",
    "release-X",
    "resize-exit",
    "release-A",
  ]);
  assert.equal(f.host.show(), undefined);
  assert.deepEqual(receipt.diagnostics(), []);
  t.diagnostic(f.events.join(" → "));
});

test("R4 · a generation-bound withdrawal removes an earlier commit during prepare", async () => {
  let withdraw = false;
  const f = fixture({
    prepare() {
      if (!withdraw) return;
      request.withdraw();
      request.withdraw();
      assert.equal(f.surfaces[0].attached, false);
    },
  });
  const request = f.host.show();
  await settle();
  f.frame(0);
  withdraw = true;
  f.frame(2);
  assert.deepEqual(published(f), [tick(0)]);
  assert.equal(f.frames.size, 0);
  assert.equal(f.listeners.size, 0);
  assert.deepEqual(request.diagnostics(), []);
});

test("R5/R7 · replacement survives deferred cleanup failure and releases each original once", async (t) => {
  let replacement;
  const f = fixture({
    initialize(resources, _signal, session) {
      const name = f.initCount === 1 ? "G" : "B";
      const independent = resources.acquire(
        "X",
        () => name,
        (id) => f.events.push(`release-${id}X`),
      );
      const active = resources.acquire(
        "A",
        () => name,
        (id) => {
          f.events.push(`release-${id}A`);
          if (id === "G") throw new Error("release fault");
        },
      );
      return {
        ...session,
        prepare(value, context, sample) {
          return independent.use(() =>
            active.use((id) => {
              if (id === "G" && sample.ticks > 0) {
                replacement = f.host.replace();
                assert.equal(f.surfaces[0].attached, false);
                assert.equal(f.frames.size, 0);
                assert.equal(f.events.includes("release-GA"), false);
                f.events.push("end-G-use");
              }
              return session.prepare(value, context, sample);
            }),
          );
        },
      };
    },
  });
  const first = f.host.show();
  await settle();
  f.frame(0);
  f.frame(1);
  await settle();
  assert.deepEqual(f.events, [
    "commit",
    "detach",
    "unsubscribe",
    "end-G-use",
    "release-GA",
    "release-GX",
  ]);
  assert.deepEqual(
    first.diagnostics().map(({ category, stage }) => [category, stage]),
    [["cleanup", "A"]],
  );
  first.withdraw();
  f.frame(3);
  assert.equal(f.surfaces[1].attached, true);
  assert.deepEqual(replacement.diagnostics(), []);
  replacement.withdraw();
  assert.deepEqual(f.events.slice(-4), [
    "detach",
    "unsubscribe",
    "release-BX",
    "release-BA",
  ]);
  t.diagnostic(f.events.join(" → "));
});

test("Q11/Q20 · partial initialization and late rejection settle only their own obligations", async () => {
  const late = deferred();
  const events = [];
  const f = fixture({
    async initialize(resources, signal, session) {
      if (f.initCount > 1) return session;
      resources.acquire(
        "part",
        () => "A",
        (resource) => events.push(resource),
      );
      signal.addEventListener("abort", () => events.push("abort"), {
        once: true,
      });
      await resources.acquireAsync(
        "pending",
        () => late.promise,
        () => events.push("impossible"),
      );
      return session;
    },
  });
  const stale = f.host.show();
  const live = f.host.replace();
  late.reject(new Error("late"));
  await settle();
  f.frame(1);
  assert.deepEqual(events, ["abort", "A"]);
  assert.deepEqual(stale.diagnostics(), []);
  assert.deepEqual(live.diagnostics(), []);
  assert.equal(f.surfaces.length, 1);
  const broken = fixture({
    initialize(resources) {
      resources.acquire(
        "partial",
        () => 1,
        (id) => events.push(id),
      );
      throw new Error("capability unavailable");
    },
  });
  const failed = broken.host.show();
  await settle();
  assert.deepEqual(
    failed.diagnostics().map((d) => d.category),
    ["initialization"],
  );
  assert.equal(events.at(-1), 1);
  assert.equal(broken.listeners.size, 0);
});

test("Q13 · detected slot or installed root loss is terminal in every checked state", async () => {
  for (const mode of ["delay", "initializing", "parked", "moving", "root"]) {
    const inflight = deferred();
    const f = fixture({
      delay: mode === "delay" ? 100 : 0,
      signals: { width: mode === "parked" ? 0 : 160 },
      async initialize(_resources, _signal, session) {
        if (mode === "initializing") await inflight.promise;
        return session;
      },
    });
    const request = f.host.show();
    await settle();
    if (mode === "root") {
      f.frame(1);
      f.surfaces[0].lost = true;
    } else {
      f.disconnect();
    }
    f.notify({ height: 48 });
    inflight.resolve();
    await settle();
    assert.equal(request.diagnostics()[0].stage, "ownership");
    assert.equal(f.host.show(), undefined);
    assert.equal(f.listeners.size + f.timers.size + f.frames.size, 0);
    assert.equal(
      f.surfaces.some((root) => root.attached),
      false,
    );
  }
});

test("Q14 · 1000 controlled cycles leave zero owned registrations, surfaces or acquisitions", async (t) => {
  let acquisitions = 0;
  let releases = 0;
  for (let i = 0; i < 1000; i++) {
    const late = deferred();
    const f = fixture({
      delay: i % 3 === 0 ? 10 : 0,
      async initialize(resources, _signal, session) {
        await resources.acquireAsync(
          "counted",
          async () => {
            await late.promise;
            acquisitions++;
            return i;
          },
          (id) => {
            assert.equal(id, i);
            releases++;
          },
        );
        return session;
      },
    });
    const a = f.host.show();
    assert.equal(f.host.show(), a);
    const oldTimer = [...f.timers][0];
    if (i % 3 === 2) {
      late.resolve();
      await settle();
      f.frame(1);
    }
    if (i % 2 === 0) a.withdraw();
    else f.host.destroy();
    a.withdraw();
    f.host.destroy();
    oldTimer?.fire();
    late.resolve();
    await settle();
    assert.deepEqual(a.diagnostics(), []);
    assert.equal(f.timers.size + f.frames.size + f.listeners.size, 0);
    assert.equal(
      f.surfaces.some((root) => root.attached),
      false,
    );
    assert.equal(releases, acquisitions);
  }
  assert.equal(acquisitions, 666);
  t.diagnostic(
    `acquired=${acquisitions} released=${releases} outstanding=0; timers=0 frames=0 subscriptions=0 attached=0`,
  );
});

test("Q15 · unrelated slots retain their own duration, token and pose after a fault", async () => {
  for (const count of [1, 8, 32]) {
    const fixtures = Array.from({ length: count }, (_, index) =>
      fixture({
        motion: { ...motion, duration: index === 0 ? 1000 : 1_500_000 },
        evaluate: (_motion, sample) =>
          index === 1 && sample.ticks > 0
            ? { status: "failure", category: "internal-invariant" }
            : undefined,
      }),
    );
    for (const f of fixtures) f.host.show();
    await settle();
    for (const f of fixtures) f.frame(0);
    if (count > 1) fixtures.at(-1).host.destroy();
    for (const f of fixtures.slice(0, count > 1 ? -1 : count)) f.frame(2);
    assert.deepEqual(fixtures[0].samples.at(-1), tick(2000, 1000));
    for (const f of fixtures.slice(2, -1)) {
      assert.deepEqual(f.samples.at(-1), tick(2000, 1_500_000));
      assert.equal(f.frames.size, 1);
    }
    if (count > 1) assert.equal(fixtures[1].surfaces[0].attached, false);
    for (const f of fixtures) f.host.destroy();
    assert.ok(fixtures.every((f) => f.frames.size + f.listeners.size === 0));
  }
});

test("Q16 · a second evaluator call that overwrites the shared buffer cannot change the open pose", async () => {
  const borrowed = pose(motion.h);
  const first = fixture({
    evaluate: () => ({ status: "success", pose: borrowed }),
    prepare(owned) {
      second.frame(1);
      assert.equal(owned[0].center[0], -0.5);
      assert.equal(borrowed[0].center[0], -0.75);
    },
  });
  const second = fixture({
    evaluate: () => {
      borrowed[0].center[0] = -0.75;
      return { status: "success", pose: pose(motion.h) };
    },
  });
  first.host.show();
  second.host.show();
  await settle();
  first.frame(1);
  assert.deepEqual(published(first), [tick(0)]);
  assert.deepEqual(published(second), [tick(0)]);
});

test("Q17 · unknown preference and g=0 stay static and redraw once at fractional size", async () => {
  for (const options of [
    { signals: { preference: "unknown" } },
    { motion: { ...motion, g: 0 } },
  ]) {
    const f = fixture(options);
    f.host.show();
    await settle();
    f.frame(10);
    assert.equal(f.frames.size, 0);
    f.notify({ width: 48.25 });
    f.notify({ width: 48.25 });
    f.frame(20);
    assert.deepEqual(published(f), [direct, direct]);
    assert.equal(JSON.parse(f.commits.at(-1)).width, 48.25);
    assert.equal(f.frames.size, 0);
  }
});

test("Q19 · input, mathematical and binding failures preserve their categories", async () => {
  for (const [options, category, stage] of [
    [{ delay: Infinity }, "host", "delay"],
    [{ signals: { height: "160" } }, "host", "dimensions"],
    [{ motion: { ...motion, h: 0 } }, "math", "invalid-input"],
    [{ motion: { ...motion, duration: 1.5 } }, "math", "invalid-input"],
    [
      {
        evaluate: () => ({ status: "failure", category: "internal-invariant" }),
      },
      "math",
      "internal-invariant",
    ],
    [
      {
        evaluate: () => ({
          status: "failure",
          category: "unrepresentable-result",
        }),
      },
      "math",
      "unrepresentable-result",
    ],
    [
      {
        evaluate: () => {
          throw new Error("expired buffer");
        },
      },
      "binding",
      "evaluate",
    ],
    [
      { evaluate: () => ({ status: "success", pose: pose(motion.h, 0.6) }) },
      "binding",
      "admit",
    ],
  ]) {
    const f = fixture(options);
    const request = f.host.show();
    await settle();
    if (f.frames.size) f.frame(0);
    assert.deepEqual(
      request.diagnostics().map((d) => [d.category, d.stage]),
      [[category, stage]],
    );
    assert.equal(f.commits.length + f.frames.size + f.listeners.size, 0);
  }
});

test("Q20 · unsafe staging is refused and a partial native write is detached before cleanup", async () => {
  let ran = false;
  const unsafe = fixture({
    prepare: () => () => {
      ran = true;
    },
  });
  const first = unsafe.host.show();
  await settle();
  unsafe.frame(0);
  assert.equal(ran, false);
  assert.equal(unsafe.commits.length, 0);
  assert.equal(first.diagnostics()[0].stage, "prepare");

  const failing = fixture({
    write(_text, root) {
      assert.equal(root.attached, true);
      throw new Error("second write");
    },
  });
  const second = failing.host.show();
  await settle();
  failing.frame(0);
  assert.deepEqual(failing.events, ["detach", "unsubscribe"]);
  assert.equal(failing.surfaces[0].attached, false);
  assert.equal(failing.frames.size + failing.commits.length, 0);
  assert.deepEqual(
    second.diagnostics().map((d) => [d.category, d.stage]),
    [["presentation", "publish"]],
  );
});

test("Q19 · a duplicate show after a fault has no retry authority", async () => {
  const f = fixture({
    evaluate: () =>
      f.initCount === 1
        ? { status: "failure", category: "internal-invariant" }
        : undefined,
  });
  const failed = f.host.show();
  await settle();
  f.frame(1);
  assert.equal(f.host.show(), failed);
  assert.equal(f.initCount, 1);
  const replacement = f.host.replace();
  await settle();
  assert.notEqual(replacement, failed);
  failed.withdraw();
  f.frame(2);
  assert.deepEqual(published(f), [tick(0)]);
});

test("Q10 · long delays are staged without wrap and eligibility restoration rechecks the deadline", async () => {
  const f = fixture({ delay: 2_147_483_700 });
  f.host.show();
  assert.equal([...f.timers][0].ms, 2_147_483_647);
  f.timer(2_147_483_647);
  assert.equal([...f.timers][0].ms, 53);
  f.notify({ visible: false });
  assert.equal(f.timers.size, 0);
  assert.equal(f.initCount, 0);
  f.time(2_147_483_710);
  f.notify({ visible: true });
  await settle();
  f.frame(2_147_483_720);
  assert.deepEqual(published(f), [tick(0)]);
});

test("Q13/Q20 · retirement disarms, detaches, unsubscribes and then releases even during acquisition", async (t) => {
  const f = fixture({
    initialize(resources, _signal, session) {
      resources.acquire(
        "owned",
        () => "A",
        (id) => f.events.push(`release-${id}`),
      );
      return session;
    },
  });
  const receipt = f.host.show();
  await settle();
  f.frame(1);
  // There is a pending moving wake to cancel, and an earlier root to remove.
  receipt.withdraw();
  assert.deepEqual(f.events, [
    "commit",
    "cancel-frame",
    "detach",
    "unsubscribe",
    "release-A",
  ]);
  t.diagnostic(f.events.join(" → "));

  const nested = fixture({
    initialize(resources, _signal, session) {
      resources.acquire(
        "nested",
        () => {
          nested.host.destroy();
          nested.events.push("create-complete");
          return "N";
        },
        (value) => nested.events.push(`release-${value}`),
      );
      return session;
    },
  });
  nested.host.show();
  await settle();
  assert.deepEqual(nested.events, [
    "unsubscribe",
    "create-complete",
    "release-N",
  ]);
  assert.equal(nested.surfaces.length, 0);
});
