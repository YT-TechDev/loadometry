import assert from "node:assert/strict";
import test from "node:test";
import { ClockError, MonotonicClock, Timeline } from "../dist/src/clock.js";

test("A · only a successful commit establishes the origin", () => {
  const time = new Timeline();
  assert.equal(time.tick(4), 0);
  assert.equal(time.tick(10), 0);
  time.commit(10);
  assert.equal(time.tick(10), 0);
  assert.equal(time.tick(10.0009765625), 0);
  assert.equal(time.tick(10.001953125), 1);
  assert.equal(time.tick(14.5), 4500);
});

test("A · readings are finite and monotonic in acquisition order", () => {
  const clock = new MonotonicClock();
  assert.equal(
    clock.read(() => 4),
    4,
  );
  assert.equal(
    clock.read(() => 4),
    4,
  );
  assert.throws(() => clock.read(() => 3), ClockError);
  assert.throws(() => clock.read(() => Infinity), ClockError);
  assert.throws(() => clock.read(() => NaN), ClockError);
});

test("B · explicit pauses keep whole ticks and duplicates preserve the segment", () => {
  const time = new Timeline();
  let reads = 0;
  const now = (reading) => () => {
    reads++;
    return reading;
  };
  time.setPaused(true, now(5));
  time.setPaused(false, now(8));
  assert.equal(reads, 0);
  time.commit(10);
  time.setPaused(true, now(14.0009765625));
  time.setPaused(true, now(16));
  assert.equal(time.tick(18), 4000);
  time.setPaused(false, now(18));
  time.setPaused(false, now(20));
  assert.equal(time.tick(22.0009765625), 8000);
  assert.equal(reads, 2);
});

test("A · reject multiplication and addition overflow before exposing a tick", () => {
  const time = new Timeline();
  time.commit(0);
  assert.throws(() => time.tick(Number.MAX_VALUE), ClockError);
  time.setPaused(true, () => 9_007_199_254_739.992);
  const held = time.tick(0);
  assert.equal(held, 2 ** 53 - 1000);
  time.setPaused(false, () => 0);
  assert.equal(time.tick(0.9990234375), Number.MAX_SAFE_INTEGER);
  assert.throws(() => time.tick(1), ClockError);
});
