import assert from "node:assert/strict";
import test from "node:test";
import { Timeline } from "../dist/src/clock.js";
import { fixture, settle } from "./fixture.mjs";

const ticks = (f) => f.samples.filter((s) => s.kind === "timed").at(-1)?.ticks;

test("BF-1 · a frozen interval adds no logical time to a running timeline", async () => {
  const f = fixture();
  f.host.show();
  await settle();
  f.frame(100);
  assert.equal(ticks(f), 0);
  f.frame(150);
  assert.equal(ticks(f), 50_000);
  assert.equal(f.frames.size, 1);

  // Persisted pagehide: prepared work is stale, no wake survives, the
  // surface and its resources stay in place.
  f.time(160);
  f.host.freeze();
  assert.equal(f.frames.size + f.timers.size, 0);
  assert.equal(f.surfaces[0].attached, true);
  assert.equal(f.host.inspect().status, "submitted");

  // Persisted pageshow after ten seconds: one wake, time resumes at 60 ms.
  f.time(10_160);
  f.host.thaw();
  assert.equal(f.frames.size, 1);
  f.frame(10_170);
  assert.equal(ticks(f), 70_000);
  assert.equal(f.host.inspect().diagnostic, undefined);
});

test("BF-1 · explicit pause keeps held ticks across a freeze", async () => {
  const f = fixture();
  const request = f.host.show();
  await settle();
  f.frame(100);
  f.frame(130);
  request.pause(true); // held at 30 ms
  f.frame(140);
  assert.equal(ticks(f), 30_000);
  f.time(150);
  f.host.freeze();
  f.time(5_000);
  f.host.thaw();
  f.frame(5_010);
  assert.equal(ticks(f), 30_000);
  assert.equal(f.host.inspect().paused, true);
  request.pause(false); // resumes at 5010 ms
  f.frame(5_020);
  assert.equal(ticks(f), 40_000);
});

test("BF-1 · pending initialization completes while frozen and publishes after restore", async () => {
  const f = fixture();
  f.host.show();
  f.time(10);
  f.host.freeze();
  await settle();
  // Initialization finished, but nothing is scheduled while frozen.
  assert.equal(f.initCount, 1);
  assert.equal(f.frames.size, 0);
  assert.equal(f.commits.length, 0);
  f.time(9_000);
  f.host.thaw();
  f.frame(9_010);
  // The first commit after restore establishes the origin as usual.
  assert.equal(ticks(f), 0);
  assert.equal(f.commits.length, 1);
  f.frame(9_020);
  assert.equal(ticks(f), 10_000);
});

test("BF-1 · a delay is a lower bound and its timer is re-armed after restore", async () => {
  const f = fixture({ delay: 100 });
  f.host.show();
  assert.equal(f.timers.size, 1);
  f.time(40);
  f.host.freeze();
  assert.equal(f.timers.size, 0);
  f.time(60);
  f.host.thaw();
  assert.equal([...f.timers][0].ms, 40);
  f.timer(100);
  await settle();
  f.frame(110);
  assert.equal(f.commits.length, 1);
});

test("BF-1 · a regressing restore sample fails the clock; withdrawal stays synchronous", async () => {
  const f = fixture();
  const request = f.host.show();
  await settle();
  f.frame(100);
  f.time(200);
  f.host.freeze();
  f.time(150);
  f.host.thaw();
  const state = f.host.inspect();
  assert.equal(state.status, "failed");
  assert.deepEqual(state.diagnostic, { category: "host", stage: "clock" });
  assert.equal(f.surfaces[0].attached, false);

  const g = fixture();
  const second = g.host.show();
  await settle();
  g.frame(100);
  g.time(110);
  g.host.freeze();
  second.withdraw();
  assert.equal(g.surfaces[0].attached, false);
  assert.equal(g.frames.size + g.timers.size + g.listeners.size, 0);
  g.time(120);
  g.host.thaw();
  assert.equal(g.frames.size, 0);
  assert.equal(g.host.inspect().status, "hidden");
  request.withdraw();
});

test("BF-1 · timeline freeze and thaw are idempotent and ignore unestablished time", () => {
  const timeline = new Timeline();
  timeline.freeze(5);
  timeline.thaw(50);
  timeline.commit(60);
  assert.equal(timeline.tick(70), 10_000);
  timeline.freeze(80);
  timeline.freeze(500);
  assert.equal(timeline.tick(900), 20_000);
  timeline.setPaused(true, () => 900);
  timeline.setPaused(false, () => 950);
  timeline.thaw(1_000);
  timeline.thaw(2_000);
  assert.equal(timeline.tick(1_010), 30_000);
});
