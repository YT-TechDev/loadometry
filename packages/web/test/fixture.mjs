import assert from "node:assert/strict";
import { Host } from "../dist/src/host.js";

export function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

export const settle = () => new Promise((resolve) => setImmediate(resolve));

export const motion = Object.freeze({
  h: 0.5,
  g: 0.75,
  duration: 10_000,
  curve: "Linear",
});
export const signs = ["---", "--+", "-+-", "-++", "+--", "+-+", "++-", "+++"];
export function pose(h, rho = h) {
  return signs.map((sign) => ({
    sign,
    halfEdge: h,
    center: [...sign].map((axis) => (axis === "+" ? rho : -rho)),
  }));
}

export function fixture(options = {}) {
  let now = 0;
  let connected = true;
  let state = {
    width: 160,
    height: 160,
    visible: true,
    preference: "full",
    ...options.signals,
  };
  const clockReads = [];
  const frames = new Set();
  const timers = new Set();
  const listeners = new Set();
  const surfaces = [];
  const samples = [];
  const commits = [];
  const events = [];

  const notify = (patch) => {
    state = { ...state, ...patch };
    for (const listener of [...listeners]) listener(state);
  };
  const platform = {
    now: () => {
      clockReads.push(now);
      return now;
    },
    frame(deliver) {
      const entry = {
        fire: () => {
          frames.delete(entry);
          deliver(99_999);
        },
      };
      frames.add(entry);
      return () => {
        frames.delete(entry);
        events.push("cancel-frame");
      };
    },
    timeout(ms, deliver) {
      const entry = {
        ms,
        fire: () => {
          timers.delete(entry);
          deliver();
        },
      };
      timers.add(entry);
      return () => {
        timers.delete(entry);
        events.push("cancel-delay");
      };
    },
    watch(emit, acquire) {
      acquire(() => {
        listeners.add(emit);
        return () => {
          listeners.delete(emit);
          events.push("unsubscribe");
        };
      });
      emit(state);
    },
    connected: () => connected,
    abortable() {
      const controller = new AbortController();
      return { signal: controller.signal, abort: () => controller.abort() };
    },
    surface() {
      const root = {
        attached: false,
        lost: false,
        intact() {
          return !this.lost;
        },
        publish(text) {
          this.attached = true;
          options.write?.(text, this);
          commits.push(text);
          events.push("commit");
        },
        detach() {
          this.attached = false;
          events.push("detach");
        },
      };
      surfaces.push(root);
      return root;
    },
  };
  const session = {
    evaluate(config, sample) {
      samples.push(sample);
      const atTurn =
        sample.kind === "timed" &&
        sample.ticks % (2 * sample.duration) === sample.duration;
      return (
        options.evaluate?.(config, sample) ?? {
          status: "success",
          pose: pose(config.h, atTurn ? config.h + config.g : config.h),
        }
      );
    },
    prepare(value, context, sample) {
      return (
        options.prepare?.(value, context, sample) ??
        JSON.stringify({ sample, ...context })
      );
    },
  };
  let initCount = 0;
  const host = new Host(
    platform,
    async (resources, signal) => {
      initCount++;
      return options.initialize
        ? options.initialize(resources, signal, session)
        : session;
    },
    options.motion ?? motion,
    options.delay,
    options.integration,
  );
  return {
    host,
    frames,
    timers,
    listeners,
    surfaces,
    samples,
    commits,
    events,
    clockReads,
    session,
    platform,
    get initCount() {
      return initCount;
    },
    time(value) {
      now = value;
    },
    frame(value) {
      now = value;
      assert.equal(frames.size, 1, "one owned frame before delivery");
      [...frames][0].fire();
    },
    timer(value) {
      now = value;
      assert.equal(timers.size, 1, "one owned timer before delivery");
      [...timers][0].fire();
    },
    disconnect() {
      connected = false;
    },
    notify,
  };
}
