// Phase 8F-2: the F03 camera fault matrix, guarded transactions and M2
// lifecycle rules on the real runtime loader and Host, with fake binders and a
// controlled clock. The actual-Wasm integration lives in
// browser/camera-host.mjs.
import assert from "node:assert/strict";
import test from "node:test";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { configuredQuaternion } from "../dist/src/camera-pose.js";
import { LoaderConfigError, normalizeConfig } from "../dist/src/config.js";
import { ActivationHost } from "../dist/src/host.js";
import { runtimeLoader } from "../dist/src/loader.js";
import { fixture, settle } from "./fixture.mjs";

const units = 2n ** 52n;
function advance(raw, elapsed, cycleUs, velocity) {
  const denominator = BigInt(cycleUs) * 1_000_000_000_000n;
  const modulus = denominator * units;
  const numerator = raw * denominator + BigInt(elapsed) * velocity * units;
  return (((numerator % modulus) + modulus) % modulus) / denominator;
}

const orbit = {
  preset: "orbit",
  object: { count: 1 },
  camera: { yawDeg: 30, pitchDeg: 10, rollDeg: 5, zoom: 0.5 },
};
const X = [1, 0, 0, 0];
const command = (orientation = X, zoom = 1, durationMs = 1_000) => ({
  target: { orientation, zoom },
  durationMs,
});
const configuredPose = (camera = orbit.camera) => ({
  orientation: [
    ...configuredQuaternion(camera.yawDeg, camera.pitchDeg, camera.rollDeg),
  ],
  zoom: camera.zoom,
});

/**
 * A runtime loader over fake Orbit binders. `hooks.now`, `hooks.pose` and
 * `hooks.command` run inside the clock read and the evaluator calls, and
 * `hooks.connected` inside the ownership check, so a test can inject faults
 * and reentrant handle calls exactly there. `retainWakes` keeps every frame
 * callback reachable after cancellation, like a neutralized native wake
 * after a document identity loss.
 */
function camera(
  config = orbit,
  { deferWatch = false, delay = 0, retainWakes = false } = {},
) {
  const f = fixture();
  const hooks = {};
  const calls = [];
  const retained = [];
  let initialized = 0;
  let checks = 0;
  let emit;
  const frame = (geometry) => ({
    status: "success",
    frame: Array.from({ length: geometry.count }, () => [0, 0, 0]),
  });
  const platform = {
    ...f.platform,
    now() {
      hooks.now?.();
      return f.platform.now();
    },
    connected() {
      checks++;
      return hooks.connected ? hooks.connected() : f.platform.connected();
    },
    frame(deliver) {
      if (retainWakes) retained.push(deliver);
      return f.platform.frame(deliver);
    },
    watch(deliver, acquire) {
      if (!deferWatch) return f.platform.watch(deliver, acquire);
      acquire(() => {
        f.listeners.add(deliver);
        return () => f.listeners.delete(deliver);
      });
      emit = deliver;
    },
  };
  const backend = {
    evaluate(geometry) {
      calls.push("evaluate");
      return hooks.evaluate?.() ?? frame(geometry);
    },
    command(geometry, _sample, input) {
      calls.push("command");
      const result = hooks.command?.(input);
      if (result) return result;
      const { base } = input;
      const pose =
        base.kind === "held"
          ? base.pose
          : base.elapsedUs >= base.durationUs
            ? base.target
            : base.elapsedUs === 0
              ? base.start
              : interior(base);
      return { ...frame(geometry), pose };
    },
    pose(base) {
      calls.push("pose");
      return hooks.pose?.(base) ?? { status: "success", pose: interior(base) };
    },
    advance,
  };
  const loader = runtimeLoader(
    normalizeConfig(config),
    platform,
    {
      async initializeOrbit() {
        initialized++;
        if (hooks.initialize) await hooks.initialize();
        return backend;
      },
      async initializeBlock() {
        initialized++;
        return {
          evaluate: () => ({ status: "failure", category: "x" }),
          advance,
        };
      },
    },
    delay,
    () => {},
    undefined,
    true,
  );
  return {
    ...f,
    loader,
    hooks,
    calls,
    initialized: () => initialized,
    checks: () => checks,
    emit: (patch = {}) =>
      emit({
        width: 160,
        height: 160,
        visible: true,
        preference: "full",
        ...patch,
      }),
  };
}

// The fake interior: the target orientation with a linear zoom (exact at
// the binary fractions used here); only Host plumbing is under test.
function interior({ start, target, durationUs, elapsedUs }) {
  return {
    orientation: target.orientation,
    zoom: start.zoom + ((target.zoom - start.zoom) * elapsedUs) / durationUs,
  };
}

async function shown(config, options) {
  const h = camera(config, options);
  h.loader.show();
  await settle();
  h.frame(0);
  return h;
}

// The internal classes; public/index.ts translates both to LoaderError.
const isLoaderError = (code) => (error) =>
  !(error instanceof LoaderConfigError) && error.code === code;
const isConfigError = (code) => (error) =>
  error instanceof LoaderConfigError && error.code === code;
const isCode = (code) => (error) => error.code === code;

test("F03 precedence: destroyed, then Block, then command admission", async () => {
  const block = camera({ preset: "block" });
  for (const call of [
    () => block.loader.transitionCamera(null),
    () => block.loader.transitionCamera(command()),
    () => block.loader.holdCamera(),
    () => block.loader.getCameraPose(),
  ])
    assert.throws(call, isCode("unsupported-config"));
  block.loader.destroy();
  for (const call of [
    () => block.loader.transitionCamera(null),
    () => block.loader.holdCamera(),
    () => block.loader.getCameraPose(),
  ])
    assert.throws(call, isLoaderError("destroyed"));

  const h = await shown(orbit);
  const reads = h.clockReads.length;
  const calls = h.calls.length;
  const accessor = command();
  Object.defineProperty(accessor, "durationMs", {
    get: () => 10,
    enumerable: true,
  });
  const sparse = command();
  sparse.target.orientation = [1, 0, 0, 0];
  delete sparse.target.orientation[1];
  const inherited = command();
  inherited.target.orientation = Object.assign(Object.create([]), X, {
    length: 4,
  });
  for (const input of [
    null,
    [],
    { ...command(), extra: 1 },
    { target: { orientation: X, zoom: 1 } },
    { target: { orientation: X }, durationMs: 0 },
    command([0, 0, 0, 0]),
    command([1, 0, 0]),
    command([1, 0, 0, 0, 0]),
    command([2, 0, 0, 0]),
    command([Number.NaN, 0, 0, 0]),
    command(X, 0.2),
    command(X, 1, 60_001),
    command(X, 1, -1),
    command(X, 1, 0.5),
    { ...command(), easing: "bounce" },
    accessor,
    sparse,
    inherited,
  ])
    assert.throws(
      () => h.loader.transitionCamera(input),
      isConfigError("invalid-config"),
      JSON.stringify(input),
    );
  assert.equal(h.clockReads.length, reads, "admission reads no clock");
  assert.equal(h.calls.length, calls, "admission calls no evaluator");
  assert.deepEqual(h.loader.getState(), { status: "submitted", paused: false });
  h.loader.destroy();
});

test("F03 inactive: hidden and failed handles answer false, null and the configured pose", async () => {
  const hidden = camera();
  assert.equal(hidden.loader.transitionCamera(command()), false);
  assert.equal(hidden.loader.holdCamera(), null);
  assert.deepEqual(hidden.loader.getCameraPose(), configuredPose());
  assert.equal(hidden.clockReads.length + hidden.initialized(), 0);
  hidden.loader.destroy();

  const failed = await shown(orbit);
  failed.hooks.evaluate = () => ({ status: "failure", category: "non-finite" });
  failed.frame(10);
  assert.equal(failed.loader.getState().status, "failed");
  const reads = failed.clockReads.length;
  const calls = failed.calls.length;
  assert.equal(failed.loader.transitionCamera(command()), false);
  assert.equal(failed.loader.holdCamera(), null);
  assert.deepEqual(failed.loader.getCameraPose(), configuredPose());
  assert.equal(failed.clockReads.length, reads);
  assert.equal(failed.calls.length, calls);
  failed.loader.destroy();
});

test("F03 clock faults throw clock, fail and withdraw the activation, and retry from configuration", async () => {
  for (const [label, fault, call] of [
    [
      "regression",
      (h) => h.time(-1),
      (h) => h.loader.transitionCamera(command()),
    ],
    ["nonfinite", (h) => h.time(Number.NaN), (h) => h.loader.holdCamera()],
    [
      "overflow",
      (h) => h.time((Number.MAX_SAFE_INTEGER + 2) / 1_000),
      (h) => h.loader.getCameraPose(),
    ],
  ]) {
    const h = await shown(orbit);
    h.loader.transitionCamera(command());
    h.frame(100);
    const calls = h.calls.length;
    fault(h);
    assert.throws(() => call(h), isLoaderError("clock"), label);
    assert.equal(
      h.calls.length,
      calls,
      `${label}: no evaluator after a clock fault`,
    );
    assert.deepEqual(h.loader.getState(), {
      status: "failed",
      paused: false,
      error: { code: "clock", message: "Loader clock failed" },
    });
    assert.equal(h.surfaces[0].attached, false, `${label}: withdrawn`);
    assert.equal(h.frames.size + h.timers.size + h.listeners.size, 0);
    // Failed reads are inactive; show retries from configuration.
    assert.deepEqual(h.loader.getCameraPose(), configuredPose());
    // The monotonic clock is the Host's: a retry reads at or after the
    // latest accepted sample.
    const retry = label === "overflow" ? 9_007_199_254_741 : 200;
    h.time(retry);
    h.loader.show();
    await settle();
    h.frame(retry);
    assert.equal(h.loader.getState().status, "submitted", label);
    assert.deepEqual(h.loader.getCameraPose(), configuredPose());
    h.loader.destroy();
  }
});

test("F03 evaluator faults throw evaluation and retire; a rejected deadline changes nothing", async () => {
  for (const [label, sampler, call] of [
    [
      "failure",
      () => ({ status: "failure", category: "invalid-input" }),
      (h) => h.loader.getCameraPose(),
    ],
    [
      "throw",
      () => {
        throw new Error("corrupt ABI output");
      },
      (h) => h.loader.holdCamera(),
    ],
    [
      "retarget",
      () => {
        throw new Error("corrupt ABI output");
      },
      (h) => h.loader.transitionCamera(command([0, 1, 0, 0])),
    ],
  ]) {
    const h = await shown(orbit);
    assert.equal(h.loader.transitionCamera(command()), true);
    h.frame(250);
    h.hooks.pose = sampler;
    h.time(500);
    assert.throws(() => call(h), isLoaderError("evaluation"), label);
    assert.deepEqual(h.loader.getState(), {
      status: "failed",
      paused: false,
      error: { code: "evaluation", message: "Loader evaluation failed" },
    });
    assert.equal(h.surfaces[0].attached, false);
    assert.equal(h.frames.size, 0);
    h.loader.destroy();
  }

  // A command-frame evaluator failure fails through the frame path.
  const frame = await shown(orbit);
  frame.loader.transitionCamera(command());
  frame.hooks.command = () => ({ status: "failure", category: "non-finite" });
  frame.frame(10);
  assert.equal(frame.loader.getState().error.code, "evaluation");
  frame.loader.destroy();

  // Row 6: an unrepresentable deadline throws clock without lifecycle change.
  const late = await shown(orbit);
  late.time(9_007_199_254_000);
  const calls = late.calls.length;
  assert.throws(
    () => late.loader.transitionCamera(command(X, 1, 1_000)),
    isLoaderError("clock"),
  );
  assert.equal(late.calls.length, calls, "configured origin needs no sampler");
  assert.deepEqual(late.loader.getState(), {
    status: "submitted",
    paused: false,
  });
  assert.deepEqual(late.loader.getCameraPose(), configuredPose());
  assert.equal(late.loader.transitionCamera(command(X, 1, 0)), true);
  late.loader.destroy();
});

test("F03 stale: reentrant handle calls inside the clock or the sampler commit nothing and fail nothing", async () => {
  // Inside the clock read.
  const clock = await shown(orbit);
  clock.hooks.now = () => {
    clock.hooks.now = undefined;
    clock.loader.hide();
  };
  assert.equal(clock.loader.transitionCamera(command(X, 1, 0)), false);
  assert.deepEqual(clock.loader.getState(), {
    status: "hidden",
    paused: false,
  });
  // A stale clock read reaches no evaluator, even for a running segment.
  clock.loader.show();
  await settle();
  clock.frame(0);
  clock.loader.transitionCamera(command());
  clock.frame(250);
  clock.time(500);
  const calls = clock.calls.length;
  // An equal-base revision keeps the session; only the revision is stale.
  clock.hooks.now = () => {
    clock.hooks.now = undefined;
    clock.loader.configure({ ...orbit, playback: { speed: 2 } });
  };
  assert.throws(
    () => clock.loader.getCameraPose(),
    isLoaderError("evaluation"),
  );
  assert.equal(clock.calls.length, calls, "no sampler after a stale clock");
  assert.deepEqual(clock.loader.getState(), {
    status: "submitted",
    paused: false,
  });
  // The kept segment still answers after the revision.
  assert.equal(clock.loader.getCameraPose().zoom, 0.75);
  clock.loader.destroy();

  // Inside the pose sampler, returning success or throwing.
  for (const [label, reenter, call, expected] of [
    [
      "hide/transition",
      (h) => h.loader.hide(),
      (h) => h.loader.transitionCamera(command([0, 1, 0, 0])),
      false,
    ],
    [
      "configure/hold",
      (h) => h.loader.configure({ ...orbit, object: { count: 2 } }),
      (h) => h.loader.holdCamera(),
      null,
    ],
    [
      "hide/throw",
      (h) => {
        h.loader.hide();
        throw new Error("late failure");
      },
      (h) => h.loader.holdCamera(),
      null,
    ],
  ]) {
    const h = await shown(orbit);
    h.loader.transitionCamera(command());
    h.frame(250);
    h.time(500);
    h.hooks.pose = (base) => {
      h.hooks.pose = undefined;
      reenter(h);
      return { status: "success", pose: interior(base) };
    };
    assert.equal(call(h), expected, label);
    assert.equal(h.loader.getState().error, undefined, `${label}: no failure`);
    h.loader.destroy();
  }

  // A stale read throws evaluation, without a failure.
  const read = await shown(orbit);
  read.loader.transitionCamera(command());
  read.frame(250);
  read.time(500);
  read.hooks.pose = (base) => {
    read.loader.hide();
    return { status: "success", pose: interior(base) };
  };
  assert.throws(() => read.loader.getCameraPose(), isLoaderError("evaluation"));
  assert.deepEqual(read.loader.getState(), { status: "hidden", paused: false });
  // The stale transaction kept nothing: the next activation is configured.
  read.hooks.pose = undefined;
  read.loader.show();
  await settle();
  read.frame(600);
  assert.deepEqual(read.loader.getCameraPose(), configuredPose());
  read.loader.destroy();
});

test("M2 a command before the first preference receipt settles on a reduced receipt", async () => {
  for (const [preference, expected] of [
    ["reduce", { orientation: X, zoom: 1 }],
    ["unknown", { orientation: X, zoom: 1 }],
    ["full", configuredPose()],
  ]) {
    const h = camera(orbit, { deferWatch: true });
    h.loader.show();
    const reads = h.clockReads.length;
    assert.equal(h.loader.transitionCamera(command()), true, preference);
    assert.equal(h.clockReads.length, reads, "tick zero before submission");
    h.emit({ preference });
    await settle();
    if (h.frames.size) h.frame(0);
    assert.deepEqual(h.loader.getCameraPose(), expected, preference);
    h.loader.destroy();
  }
});

test("M2 camera state is transient: not in getConfig or getState, and reads return detached copies", async () => {
  const h = await shown(orbit);
  const before = h.loader.getConfig();
  const target = [0, 0, 1, 0];
  assert.equal(h.loader.transitionCamera(command(target, 0.75, 0)), true);
  target[0] = 1;
  const pose = h.loader.getCameraPose();
  assert.deepEqual(pose, { orientation: [0, 0, 1, 0], zoom: 0.75 });
  pose.orientation[2] = 0;
  assert.deepEqual(h.loader.holdCamera(), {
    orientation: [0, 0, 1, 0],
    zoom: 0.75,
  });
  assert.notEqual(
    h.loader.getCameraPose().orientation,
    h.loader.getCameraPose().orientation,
  );
  assert.deepEqual(h.loader.getConfig(), before);
  assert.deepEqual(h.loader.getState(), { status: "submitted", paused: false });
  // The camera methods are absent from the legacy handle shape.
  const legacy = runtimeLoader(normalizeConfig(orbit), h.platform, {}, 0);
  assert.equal("transitionCamera" in legacy, false);
  legacy.destroy();
  h.loader.destroy();
});

/**
 * R1-F01: the Host presentation receipt on a bare ActivationHost. Each frame
 * result is a distinct object, so receipt identity names the published frame.
 */
function receiptHost() {
  const f = fixture();
  const results = [];
  const hooks = {};
  const host = new ActivationHost(f.platform, {
    duration: 1,
    still: true,
    initialize: async () => ({}),
    session: () => ({
      evaluate(_sample, ticks) {
        const result = {
          status: "success",
          running: false,
          settled: { ticks },
          ticks,
        };
        results.push(result);
        hooks.evaluate?.();
        return result;
      },
      admit: (result) => result,
      prepare: () => "frame",
    }),
  });
  const receipt = () => {
    const value = host.transact((_t, _p, _pose, presented) => [presented]);
    return typeof value === "object" ? value.value : value;
  };
  const commit = (outcome) => host.transact(() => [undefined, () => outcome]);
  return { f, host, results, hooks, receipt, commit };
}

test("R1-F01 receipt: only the last published frame's metadata, current while undirtied", async () => {
  const { f, host, results, hooks, receipt, commit } = receiptHost();
  host.show();
  await settle();
  assert.equal(receipt(), undefined, "no receipt before the first publish");
  f.frame(10);
  assert.equal(receipt(), results.at(-1).settled, "the published frame");
  assert.notEqual(receipt(), results.at(-1), "metadata, never the frame");
  assert.equal(f.frames.size, 0);

  // A quiet commit keeps the receipt and schedules nothing.
  commit(false);
  assert.equal(f.frames.size, 0, "quiet commit adds no frame");
  assert.equal(receipt(), results.at(-1).settled);
  // Any other commit invalidates: no receipt until the next publish.
  for (const outcome of [undefined, true, 0]) {
    commit(outcome);
    assert.equal(f.frames.size, 1, `commit ${outcome} redraws`);
    assert.equal(receipt(), undefined, `commit ${outcome} voids the receipt`);
    f.frame(20);
    assert.equal(receipt(), results.at(-1).settled);
  }

  // A quiet commit keeps pending dirty work.
  host.theme("dark");
  assert.equal(receipt(), undefined, "an invalidation voids the receipt");
  commit(false);
  assert.equal(f.frames.size, 1, "the theme redraw is kept");
  f.frame(30);
  assert.equal(receipt(), results.at(-1).settled);

  // Detached and frozen surfaces show nothing current.
  f.notify({ visible: false });
  assert.equal(receipt(), undefined, "a detached surface");
  f.notify({ visible: true });
  f.frame(40);
  host.freeze();
  assert.equal(receipt(), undefined, "a frozen surface");
  host.thaw();
  f.frame(50);
  const published = results.at(-1).settled;
  assert.equal(receipt(), published);

  // A superseded frame evaluates but never publishes, so it is no receipt.
  f.notify({ width: 120 });
  hooks.evaluate = () => {
    hooks.evaluate = undefined;
    host.theme("light");
  };
  f.frame(60);
  const superseded = results.at(-1).settled;
  assert.equal(receipt(), undefined, "superseded frame");
  f.frame(70);
  assert.notEqual(receipt(), superseded);
  assert.equal(receipt(), results.at(-1).settled);
  assert.notEqual(results.at(-1).settled, published);
  host.destroy();
  assert.equal(receipt(), "inactive");
});

// Phase 8F-2-R2. Retained memory is observed with forced full collections
// after the current job, when a WeakRef no longer keeps its target alive:
// a target that only weak references reach is collected.
setFlagsFromString("--expose-gc");
const collectGarbage = runInNewContext("gc");
async function retainedCount(refs) {
  for (let pass = 0; pass < 3; pass++) {
    await settle();
    collectGarbage();
  }
  return refs.filter((ref) => ref.deref() !== undefined).length;
}

const Y = [0, 1, 0, 0];
const lost = {
  status: "destroyed",
  paused: false,
  error: {
    code: "invalid-container",
    message: "Loader lost its container or surface",
  },
};

// Weak references to the camera intent a command frame receives: a held
// intent itself and its pose, or a segment's origin and target.
function trackIntent(h) {
  const refs = [];
  h.hooks.command = ({ base }) => {
    const values =
      base.kind === "held" ? [base, base.pose] : [base.start, base.target];
    for (const value of values) refs.push(new WeakRef(value));
  };
  return refs;
}

// A finished segment at its target, presented by a paused redraw: clean,
// with nothing scheduled, so a quiet commit is directly observable.
function presentTerminal(h) {
  assert.equal(h.loader.transitionCamera(command(X, 1, 100)), true);
  h.frame(200);
  h.loader.pause();
  h.frame(300);
  assert.equal(h.frames.size, 0, "paused and clean");
}

test("R2-F01 retirement drops activation-local camera intent; configured state survives", async () => {
  const anchor = { kept: true };
  assert.equal(
    await retainedCount([new WeakRef(anchor)]),
    1,
    "control: a reachable target is retained",
  );
  const evaluationFailure = (h) => {
    h.hooks.command = () => ({ status: "failure", category: "non-finite" });
    h.frame(20);
  };
  const samplerFailure = (h) => {
    h.hooks.pose = () => {
      throw new Error("corrupt ABI output");
    };
    h.time(20);
    assert.throws(() => h.loader.holdCamera(), isLoaderError("evaluation"));
  };
  for (const [label, durationMs, retire] of [
    ["hide, held", 0, (h) => h.loader.hide()],
    ["hide, running segment", 1_000, (h) => h.loader.hide()],
    ["destroy", 1_000, (h) => h.loader.destroy()],
    ["frame evaluation failure", 0, evaluationFailure],
    ["synchronous evaluation failure", 1_000, samplerFailure],
    [
      "ownership loss at a frame",
      1_000,
      (h) => {
        h.disconnect();
        h.frame(20);
      },
    ],
  ]) {
    const h = await shown(orbit);
    const configured = h.loader.getConfig();
    const refs = trackIntent(h);
    assert.equal(
      h.loader.transitionCamera(command(X, 1, durationMs)),
      true,
      label,
    );
    h.frame(10);
    h.hooks.command = undefined;
    assert.equal(refs.length, 2, `${label}: the frame received the intent`);
    retire(h);
    const { status } = h.loader.getState();
    assert.notEqual(status, "submitted", label);
    assert.equal(await retainedCount(refs), 0, `${label}: intent released`);
    assert.deepEqual(h.loader.getConfig(), configured, `${label}: config`);
    if (status !== "destroyed") {
      assert.deepEqual(h.loader.getCameraPose(), configuredPose(), label);
      h.loader.show();
      await settle();
      h.frame(30);
      assert.equal(h.calls.at(-1), "evaluate", `${label}: configured baseline`);
      assert.deepEqual(h.loader.getCameraPose(), configuredPose(), label);
    }
    h.loader.destroy();
  }
  assert.ok(anchor.kept);

  // Pending commands, then failed initialization: the retry starts from
  // configuration (the Host-level order is checked below).
  const pending = camera();
  let fail;
  pending.hooks.initialize = () =>
    new Promise((_, reject) => {
      fail = reject;
    });
  pending.loader.show();
  await settle();
  assert.equal(pending.loader.transitionCamera(command(X, 1, 1_000)), true);
  assert.equal(pending.loader.transitionCamera(command(Y, 1, 0)), true);
  fail(new Error("unavailable"));
  await settle();
  assert.equal(pending.loader.getState().error.code, "initialization");
  assert.deepEqual(pending.loader.getCameraPose(), configuredPose());
  pending.hooks.initialize = undefined;
  pending.loader.show();
  await settle();
  pending.frame(10);
  assert.deepEqual(pending.calls, ["evaluate"], "configured baseline");
  pending.loader.destroy();
});

test("R2-F01 the presentation receipt is bounded: no published result, geometry or preparation is retained", async () => {
  const h = await shown(orbit);
  assert.equal(h.loader.transitionCamera(command(X, 1, 100)), true);
  h.frame(200);
  h.loader.pause();
  const refs = [];
  h.hooks.command = ({ base }) => {
    const result = {
      status: "success",
      frame: [[0, 0, 0]],
      pose: base.target,
    };
    refs.push(new WeakRef(result), new WeakRef(result.frame));
    return result;
  };
  h.frame(300);
  h.hooks.command = undefined;
  assert.equal(h.frames.size, 0, "paused and clean");
  assert.equal(refs.length, 2);
  assert.equal(await retainedCount(refs), 0, "the published result is free");
  // R1-F01 holds on the bounded receipt: the presented target is quiet.
  assert.deepEqual(h.loader.holdCamera(), { orientation: X, zoom: 1 });
  assert.equal(h.frames.size, 0, "holding the presented terminal is quiet");
  assert.equal(h.loader.transitionCamera(command(Y, 1, 0)), true);
  assert.equal(h.frames.size, 1, "a changed pose redraws once");
  h.loader.destroy();
});

test("R2-F01 a stale wake that stays reachable retains no camera intent or receipt", async () => {
  const h = await shown(orbit, { retainWakes: true });
  assert.equal(h.loader.transitionCamera(command(X, 1, 100)), true);
  const refs = trackIntent(h);
  h.frame(200);
  h.hooks.command = undefined;
  assert.equal(refs.length, 2, "the finished segment is the receipt");
  h.loader.hide();
  assert.equal(await retainedCount(refs), 0);
  h.loader.destroy();
});

// A bare Host whose adapter records when retirement drops activation state.
function retirementHost({ initialize, evaluate } = {}) {
  const f = fixture();
  let retired = 0;
  const host = new ActivationHost(f.platform, {
    duration: 1,
    still: true,
    retire() {
      retired++;
      f.events.push("retire");
    },
    initialize: initialize ?? (async () => ({})),
    session: () => ({
      evaluate: () =>
        evaluate?.() ?? { status: "success", running: false, settled: {} },
      admit: (result) => result,
      prepare: () => "frame",
    }),
  });
  return { f, host, retired: () => retired };
}

test("R2-F01 every retirement drops activation state once, before any cleanup", async () => {
  const cleanup = new Set([
    "cancel-frame",
    "cancel-delay",
    "detach",
    "unsubscribe",
  ]);
  const presented = async (options) => {
    const r = retirementHost(options);
    r.host.show();
    await settle();
    r.f.frame(10);
    return r;
  };
  for (const [label, start, retire] of [
    ["hide", presented, (r) => r.host.request().withdraw()],
    ["destroy", presented, (r) => r.host.destroy()],
    [
      "failed initialization",
      async () =>
        retirementHost({
          initialize: () => Promise.reject(new Error("unavailable")),
        }),
      async (r) => {
        r.host.show();
        await settle();
      },
    ],
    [
      "evaluation failure",
      async () => {
        const r = retirementHost({
          evaluate: () => ({ status: "failure", category: "non-finite" }),
        });
        r.host.show();
        await settle();
        return r;
      },
      (r) => r.f.frame(10),
    ],
    [
      "transaction clock fault",
      presented,
      (r) => {
        r.f.time(-1);
        assert.equal(
          r.host.transact(() => [1]),
          "clock",
        );
      },
    ],
    [
      "ownership loss",
      presented,
      (r) => {
        r.f.disconnect();
        r.host.theme("dark");
      },
    ],
    ["replacement", presented, (r) => r.host.replace()],
  ]) {
    const r = await start();
    const mark = r.f.events.length;
    await retire(r);
    const tail = r.f.events.slice(mark);
    assert.equal(r.retired(), 1, `${label}: once`);
    assert.equal(tail[0], "retire", `${label}: first`);
    assert.ok(
      tail.slice(1).some((event) => cleanup.has(event)),
      `${label}: cleanup follows`,
    );
    r.host.destroy();
  }
});

test("R2-F01 a replacement started by reentrant cleanup keeps its newer intent", async () => {
  const h = await shown(orbit);
  assert.equal(h.loader.transitionCamera(command(X, 1, 0)), true);
  h.frame(10);
  const old = h.surfaces[0];
  const detach = old.detach;
  old.detach = function () {
    old.detach = detach;
    detach.call(this);
    // Cleanup reenters: show retries and a newer hold commits.
    h.loader.show();
    h.loader.transitionCamera(command(Y, 0.5, 0));
  };
  h.hooks.command = () => ({ status: "failure", category: "non-finite" });
  h.frame(20);
  h.hooks.command = undefined;
  assert.deepEqual(h.loader.getState(), { status: "pending", paused: false });
  assert.deepEqual(h.loader.getCameraPose(), { orientation: Y, zoom: 0.5 });
  const bases = [];
  h.hooks.command = ({ base }) => {
    bases.push(base);
  };
  await settle();
  h.frame(30);
  assert.deepEqual(bases, [
    { kind: "held", pose: { orientation: Y, zoom: 0.5 } },
  ]);
  assert.deepEqual(h.loader.getState(), { status: "submitted", paused: false });
  h.loader.destroy();
});

test("R2-F02 committing camera operations check ownership first; a loss retires and reports supersession", async () => {
  for (const [loss, lose] of [
    ["disconnected slot", (h) => h.disconnect()],
    [
      "lost surface",
      (h) => {
        h.surfaces[0].lost = true;
      },
    ],
  ]) {
    for (const [label, prepare, call, outcome] of [
      [
        "finite transition",
        () => {},
        (h) => h.loader.transitionCamera(command(Y, 1, 1_000)),
        false,
      ],
      [
        "immediate transition",
        () => {},
        (h) => h.loader.transitionCamera(command(Y, 1, 0)),
        false,
      ],
      [
        "hold while running",
        (h) => {
          h.loader.transitionCamera(command(X, 1, 1_000));
          h.frame(10);
        },
        (h) => h.loader.holdCamera(),
        null,
      ],
      [
        "quiet hold at the presented terminal",
        presentTerminal,
        (h) => h.loader.holdCamera(),
        null,
      ],
    ]) {
      const name = `${loss}, ${label}`;
      const h = await shown(orbit);
      prepare(h);
      lose(h);
      assert.equal(h.loader.getState().status, "submitted", `${name}: latent`);
      const calls = h.calls.length;
      assert.equal(call(h), outcome, name);
      assert.deepEqual(h.loader.getState(), lost, name);
      assert.equal(h.surfaces[0].attached, false, `${name}: withdrawn`);
      assert.equal(h.frames.size + h.timers.size + h.listeners.size, 0, name);
      assert.ok(
        h.calls.slice(calls).every((call) => call === "pose"),
        `${name}: no frame evaluation`,
      );
      assert.throws(() => h.loader.getCameraPose(), isLoaderError("destroyed"));
      h.loader.destroy();
    }
  }
});

test("R2-F02 a fault after an undetected loss is not attributed; the loss retires the activation", async () => {
  const corrupt = (h) => {
    h.hooks.pose = () => {
      throw new Error("corrupt ABI output");
    };
    h.time(20);
  };
  for (const [label, fault, call, outcome] of [
    [
      "clock, transition",
      (h) => h.time(-1),
      (h) => h.loader.transitionCamera(command(Y)),
      false,
    ],
    ["clock, hold", (h) => h.time(-1), (h) => h.loader.holdCamera(), null],
    ["sampler, hold", corrupt, (h) => h.loader.holdCamera(), null],
    [
      "sampler, retarget",
      corrupt,
      (h) => h.loader.transitionCamera(command(Y)),
      false,
    ],
  ]) {
    const h = await shown(orbit);
    h.loader.transitionCamera(command(X, 1, 1_000));
    h.frame(10);
    h.disconnect();
    fault(h);
    assert.equal(call(h), outcome, label);
    assert.deepEqual(h.loader.getState(), lost, label);
    h.loader.destroy();
  }
  // A read reports the superseded operation as a stale read.
  const read = await shown(orbit);
  read.disconnect();
  read.time(-1);
  assert.throws(() => read.loader.getCameraPose(), isLoaderError("evaluation"));
  assert.deepEqual(read.loader.getState(), lost);
  read.loader.destroy();
});

test("R2-F02 reads and no-op operations keep lazy loss detection without an ownership check", async () => {
  const held = await shown(orbit);
  assert.equal(held.loader.transitionCamera(command(X, 1, 0)), true);
  held.frame(10);
  held.disconnect();
  const checks = held.checks();
  const pose = { orientation: X, zoom: 1 };
  assert.deepEqual(held.loader.getCameraPose(), pose);
  assert.deepEqual(held.loader.holdCamera(), pose, "an equal hold");
  assert.equal(held.loader.transitionCamera(command(X, 1, 0)), true);
  assert.equal(held.checks(), checks, "no check without a commit");
  assert.equal(held.loader.getState().status, "submitted", "still latent");
  held.loader.destroy();

  // Row 4: an exact duplicate keeps a running segment without a check.
  const running = await shown(orbit);
  assert.equal(running.loader.transitionCamera(command(Y, 1, 1_000)), true);
  running.frame(10);
  running.disconnect();
  const before = running.checks();
  assert.equal(running.loader.transitionCamera(command(Y, 1, 1_000)), true);
  assert.equal(running.checks(), before);
  assert.equal(running.loader.getState().status, "submitted");
  // The next committing operation detects the loss.
  assert.equal(running.loader.transitionCamera(command(X, 1, 1_000)), false);
  assert.deepEqual(running.loader.getState(), lost);
  running.loader.destroy();
});

test("R2-F02 an ownership check that reenters is rechecked before a commit or failure", async () => {
  // Revocation inside the check destroys the handle mid-operation.
  const revoked = await shown(orbit);
  revoked.hooks.connected = () => {
    revoked.hooks.connected = undefined;
    revoked.loader.destroy();
    return false;
  };
  assert.equal(revoked.loader.transitionCamera(command(Y, 1, 0)), false);
  assert.deepEqual(revoked.loader.getState(), {
    status: "destroyed",
    paused: false,
  });
  assert.deepEqual(revoked.loader.getDiagnostics(), {
    cleanup: [],
    droppedCleanupCount: 0,
  });

  // A reentrant reset supersedes the commit.
  const reset = await shown(orbit);
  reset.hooks.connected = () => {
    reset.hooks.connected = undefined;
    reset.loader.reset();
    return true;
  };
  assert.equal(reset.loader.transitionCamera(command(Y, 1, 1_000)), false);
  assert.deepEqual(reset.loader.getState(), {
    status: "submitted",
    paused: false,
  });
  assert.deepEqual(reset.loader.getCameraPose(), configuredPose());
  reset.loader.destroy();

  // A reentrant reset supersedes an evaluator fault: nothing is attributed.
  const fault = await shown(orbit);
  fault.loader.transitionCamera(command(X, 1, 1_000));
  fault.frame(10);
  fault.hooks.pose = () => {
    throw new Error("corrupt ABI output");
  };
  fault.time(20);
  fault.hooks.connected = () => {
    fault.hooks.connected = undefined;
    fault.hooks.pose = undefined;
    fault.loader.reset();
    return true;
  };
  assert.equal(fault.loader.holdCamera(), null);
  assert.deepEqual(fault.loader.getState(), {
    status: "submitted",
    paused: false,
  });
  fault.loader.destroy();

  // A replacement started inside the check takes nothing from the old call.
  const replaced = await shown(orbit);
  replaced.hooks.connected = () => {
    replaced.hooks.connected = undefined;
    replaced.loader.hide();
    replaced.loader.show();
    return true;
  };
  assert.equal(replaced.loader.transitionCamera(command(Y, 1, 0)), false);
  assert.deepEqual(replaced.loader.getState(), {
    status: "pending",
    paused: false,
  });
  await settle();
  replaced.frame(30);
  assert.equal(replaced.calls.at(-1), "evaluate", "configured baseline");
  assert.deepEqual(replaced.loader.getCameraPose(), configuredPose());
  replaced.loader.destroy();
});
