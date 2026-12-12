// Phase 8F-2: the camera command Host integration (ADR-0011) with the actual
// release-source Wasm, the real runtime loader and Host, a controlled
// monotonic clock and independent expected values (closed-form axis-angle
// rotations, explicit matrices, exact binary fractions and A/A runs). Run by
// runtime.mjs before the browser checks, or directly with an optional Wasm
// path argument.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { admitQuaternion } from "../../dist/src/camera-pose.js";
import { normalizeConfig } from "../../dist/src/config.js";
import { runtimeLoader } from "../../dist/src/loader.js";
import {
  bindCatalog,
  bindOrbit,
  bindTrack,
  wasmReaders,
} from "../../dist/src/runtime-wasm.js";
import {
  bindCatalogTransition,
  bindOrbitTransition,
  bindTransitionPose,
} from "../../dist/src/runtime-wasm-camera.js";
import { budgets, distance, normError, sameBits } from "../camera-vectors.mjs";
import { fixture, settle } from "../fixture.mjs";
import { runtimeWasm } from "./server.mjs";

const readers = wasmReaders(WebAssembly);
const identity = [0, 0, 0, 1];
const qX = (degrees) => {
  const half = (degrees * Math.PI) / 360;
  return [Math.sin(half), 0, 0, Math.cos(half)];
};
const qY = (degrees) => {
  const half = (degrees * Math.PI) / 360;
  return [0, Math.sin(half), 0, Math.cos(half)];
};
/** Independent rotation matrix of a unit XYZW quaternion (active, column vectors). */
function matrix([x, y, z, w]) {
  return [
    [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
    [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
    [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
  ];
}
const multiply = (a, b) =>
  a.map((row) =>
    [0, 1, 2].map((j) => row.reduce((sum, v, k) => sum + v * b[k][j], 0)),
  );
const transpose = (m) => m[0].map((_, j) => m.map((row) => row[j]));
const apply = (m, v) =>
  m.map((row) => row.reduce((s, x, k) => s + x * v[k], 0));

function closePose(pose, orientation, zoom, label) {
  assert.ok(normError(pose.orientation) <= budgets.norm, `${label} norm`);
  const d = distance(pose.orientation, orientation);
  assert.ok(d <= budgets.distance, `${label} distance ${d}`);
  assert.ok(Math.abs(pose.zoom - zoom) <= budgets.zoom, `${label} zoom`);
}
function exactPose(pose, orientation, zoom, label) {
  assert.ok(
    sameBits(pose.orientation, orientation) && sameBits([pose.zoom], [zoom]),
    `${label}: ${JSON.stringify(pose)} vs ${JSON.stringify([orientation, zoom])}`,
  );
}
/** Calls that evaluate; output-pointer getters are side-effect-free reads. */
const evaluating = (log) => log.filter(([name]) => !name.endsWith("_ptr"));
const samePose = (a, b) =>
  sameBits(a.orientation, b.orientation) && sameBits([a.zoom], [b.zoom]);

/** Records every exported call of every instance created by one harness. */
function recorder() {
  const log = [];
  return {
    log,
    count(name, from = 0) {
      let n = 0;
      for (let i = from; i < log.length; i++) if (log[i][0] === name) n++;
      return n;
    },
    readers(instance) {
      const wrapped = {};
      for (const [name, value] of Object.entries(instance.exports))
        wrapped[name] =
          typeof value === "function"
            ? (...args) => {
                log.push([name, args]);
                return value(...args);
              }
            : value;
      return { exports: () => wrapped, buffer: readers.buffer };
    },
  };
}

let module;
let instances = 0;
function backends(record, commands) {
  const init = (bind, bindCommand) => async () => {
    instances++;
    const instance = await WebAssembly.instantiate(module);
    const r = record.readers(instance);
    return {
      evaluate: bind(instance, r),
      advance: bindTrack(instance, r),
      command: commands ? bindCommand(instance, r) : undefined,
      pose: commands ? bindTransitionPose(instance, r) : undefined,
    };
  };
  return {
    initializeBlock: async () => {
      throw new Error("Block is not initialized by this harness");
    },
    initializeOrbit: init(bindOrbit, bindOrbitTransition),
    initializeCatalog: init(bindCatalog, bindCatalogTransition),
  };
}

function harness(config, { commands = true, delay = 0, signals } = {}) {
  const record = recorder();
  const f = fixture({ signals });
  let hooks;
  const loader = runtimeLoader(
    normalizeConfig(config),
    f.platform,
    backends(record, commands),
    delay,
    () => {},
    (value) => {
      hooks = value;
    },
    commands,
  );
  return {
    f,
    loader,
    record,
    hooks: () => hooks,
    draw(t) {
      f.frame(t);
      return f.commits.at(-1);
    },
    pose: () => loader.getCameraPose(),
    move: (orientation, zoom, durationMs, easing) =>
      loader.transitionCamera({
        target: { orientation, zoom },
        durationMs,
        ...(easing && { easing }),
      }),
  };
}
async function shown(config, options) {
  const h = harness(config, options);
  h.loader.show();
  await settle();
  return h;
}

const orbitOne = {
  preset: "orbit",
  object: { count: 1 },
  camera: { yawDeg: 0, pitchDeg: 0, rollDeg: 0, zoom: 0.25 },
};
const staticWave = {
  preset: "wave",
  object: { amplitude: 0 },
  camera: { yawDeg: 0, pitchDeg: 0, rollDeg: 0 },
};

/** Orbit staging -> [view x, view y, zoom] of sphere 0 (count 1, 160 px). */
function orbitView(commit, { radius = 1.5, size = 0.25 } = {}) {
  const [width, height, diameter, left, top] = JSON.parse(commit);
  const half = diameter / 2;
  const scale = half / size;
  const zoom = (scale * (radius + size)) / (0.45 * Math.min(width, height));
  return [
    (left + half - width / 2) / scale,
    (height / 2 - top - half) / scale,
    zoom,
  ];
}

async function clockAndZoom() {
  // Accepted clock/zoom fixture: 0.25 -> 1 over 1000 ms, first owned
  // submission at host 400 ms is tick zero.
  const h = harness(orbitOne);
  h.loader.show();
  assert.equal(h.move(identity, 1, 1000), true);
  assert.equal(h.f.clockReads.length, 0, "no clock read before submission");
  exactPose(h.pose(), identity, 0.25, "pending origin");
  await settle();
  h.draw(400);
  exactPose(h.pose(), identity, 0.25, "first submission");
  const at250 = h.draw(650);
  closePose(h.pose(), identity, 0.4375, "250 running ms");
  assert.ok(Math.abs(orbitView(at250)[2] - 0.4375) < 1e-12, "zoom drawn once");
  h.loader.pause();
  h.draw(700);
  h.f.time(10_650);
  closePose(h.pose(), identity, 0.4375, "paused 10 s");
  assert.equal(h.move(identity, 0.75, 500), true);
  h.draw(10_650);
  h.loader.resume();
  h.draw(10_900);
  closePose(h.pose(), identity, 0.59375, "+250 ms after retarget");
  const end = h.draw(11_150);
  exactPose(h.pose(), identity, 0.75, "+500 ms exact endpoint");
  assert.ok(Math.abs(orbitView(end)[2] - 0.75) < 1e-12);
  // Duration boundaries: 1 ms, 60 000 ms, and invalid values.
  assert.equal(h.move(identity, 1, 60_000), true);
  h.f.time(11_150 + 60_000 - 0.001);
  assert.ok(h.pose().zoom < 1, "one microsecond before the maximum");
  h.f.time(11_150 + 60_000);
  exactPose(h.pose(), identity, 1, "maximum duration endpoint");
  h.f.time(80_000);
  assert.equal(h.move(identity, 0.5, 1), true);
  h.f.time(80_000.5);
  assert.ok(h.pose().zoom > 0.5 && h.pose().zoom < 1);
  h.f.time(80_001);
  exactPose(h.pose(), identity, 0.5, "1 ms endpoint");
  for (const durationMs of [60_001, -1, 0.5, Number.NaN, "1", undefined])
    assert.throws(
      () => h.move(identity, 1, durationMs),
      (error) => error.code === "invalid-config",
    );
  h.loader.destroy();
  console.log("8F-2 Q3 clock/zoom fixture and duration boundaries passed");
}

async function geodesicAndConvention() {
  // identity -> 180 deg about X: a represented tie (d = 0) whose start-local
  // axis +X is positive; independent closed form at linear u.
  const h = await shown(orbitOne);
  h.draw(0);
  assert.equal(h.move([1, 0, 0, 0], 1, 600), true);
  for (const ms of [0, 1, 150, 300, 450, 599]) {
    const commit = h.draw(ms);
    const u = ms / 600;
    const pose = h.pose();
    closePose(pose, qX(180 * u), 0.25 + 0.75 * u, `geodesic ${ms} ms`);
    // Full composition and projection: object phase from its own D2 timed
    // sample, view = inverse(base) * world, centered orthographic fit.
    const theta = Math.PI * u;
    const angle = (2 * Math.PI * ((ms * 1000) % 1_500_000)) / 1_500_000;
    const world = [1.5 * Math.cos(angle), 0, 1.5 * Math.sin(angle)];
    const view = apply(transpose(matrix(qX((theta * 180) / Math.PI))), world);
    const [vx, vy, zoom] = orbitView(commit);
    assert.ok(Math.abs(vx - view[0]) < 2 ** -40, `view x ${ms}`);
    assert.ok(Math.abs(vy - view[1]) < 2 ** -40, `view y ${ms}`);
    assert.ok(Math.abs(zoom - pose.zoom) < 1e-12, `drawn zoom ${ms}`);
    if (ms === 300) {
      // Q1: at linear halfway, world +Y becomes view -Z.
      const y = apply(transpose(matrix(pose.orientation)), [0, 1, 0]);
      assert.ok(Math.abs(y[2] + 1) < 2 ** -44 && Math.abs(y[1]) < 2 ** -44);
    }
  }
  h.draw(600);
  exactPose(h.pose(), [1, 0, 0, 0], 1, "exact terminal");
  h.loader.destroy();

  // Both F01 cut fixtures through the Host from a = (0.5, 0.5, 0.5, 0.5),
  // with the opposite arc as a deliberately wrong control.
  const fixtures = [
    [
      [1, -(2 ** -56), -1, 0],
      [
        0.853553390593274, 0.353553390593274, -0.146446609406726,
        0.353553390593274,
      ],
    ],
    [
      [1, 2 ** -56, -1, -(2 ** -56)],
      [
        -0.146446609406726, 0.353553390593274, 0.853553390593274,
        0.353553390593274,
      ],
    ],
  ];
  for (const [raw, expected] of fixtures) {
    const c = await shown(orbitOne);
    c.draw(0);
    c.move([0.5, 0.5, 0.5, 0.5], 1, 0);
    c.f.time(100);
    assert.equal(c.move(raw, 1, 600), true);
    c.f.time(400);
    const mid = c.pose().orientation;
    assert.ok(distance(mid, expected) <= budgets.distance, `F01 ${raw}`);
    const b = admitQuaternion(raw);
    const wrong = [0, 1, 2, 3].map((i) => 0.5 - b[i]);
    const n = Math.hypot(...wrong);
    assert.ok(
      distance(
        mid,
        wrong.map((v) => v / n),
      ) > 1,
      "opposite arc control is distinguished",
    );
    c.f.time(700);
    exactPose(c.pose(), b, 1, "F01 exact admitted target");
    c.loader.destroy();
  }
  console.log("8F-2 Q1/Q2 geodesic, projection and F01 Host fixtures passed");
}

async function knownMatrix() {
  // Q1: base +90 deg about Y (held command) and periodic +90 deg about X
  // (custom orbit path at phase 0.25, paused at tick zero). World +X becomes
  // view +Z; the swapped composition would give view +Y.
  const config = {
    preset: "orbit",
    object: { count: 1 },
    camera: {
      motion: { type: "orbit", axis: [1, 0, 0], angleDeg: 360, phase: 0.25 },
    },
  };
  const h = harness(config);
  h.loader.show();
  h.loader.pause();
  await settle();
  assert.equal(h.move(qY(90), 1, 0), true);
  const commit = h.draw(0);
  const [vx, vy] = orbitView(commit);
  const world = [1.5, 0, 0];
  const correct = apply(
    transpose(multiply(matrix(qX(90)), matrix(qY(90)))),
    world,
  );
  const swapped = apply(
    transpose(multiply(matrix(qY(90)), matrix(qX(90)))),
    world,
  );
  assert.ok(
    Math.abs(correct[2] - 1.5) < 1e-15 && Math.abs(swapped[1] - 1.5) < 1e-15,
  );
  assert.ok(
    Math.abs(vx - correct[0]) < 2 ** -40 &&
      Math.abs(vy - correct[1]) < 2 ** -40,
  );
  assert.ok(Math.abs(vy - swapped[1]) > 1, "swapped order is distinguished");
  // The legacy Euler path with configured yaw 90 agrees within tolerance.
  const legacy = harness(
    { ...config, camera: { ...config.camera, yawDeg: 90, pitchDeg: 0 } },
    { commands: false },
  );
  legacy.loader.show();
  legacy.loader.pause();
  await settle();
  const [lx, ly] = orbitView(legacy.draw(0));
  assert.ok(Math.abs(lx - vx) < 2 ** -40 && Math.abs(ly - vy) < 2 ** -40);
  h.loader.destroy();
  legacy.loader.destroy();
  console.log("8F-2 Q1 known matrix case and swapped-order control passed");
}

async function sparseAndDense() {
  const dense = await shown(orbitOne);
  const sparse = await shown(orbitOne);
  for (const h of [dense, sparse]) {
    h.draw(0);
    h.f.time(10);
    h.move([1, 0, 0, 0], 1, 600, "easeInOutSine");
  }
  const common = new Map();
  for (let ms = 10; ms <= 800; ms += 16) {
    const commit = dense.draw(ms);
    if ((ms - 10) % 160 === 0) common.set(ms, [commit, dense.pose()]);
  }
  for (const [ms, [commit, pose]] of common) {
    assert.equal(sparse.draw(ms), commit, `same frame at ${ms}`);
    assert.ok(samePose(sparse.pose(), pose), `same pose at ${ms}`);
  }
  // Independent easing reference at s = 0.25 (D2 EaseInOutSine).
  const s = 160 / 600;
  const u = (1 - Math.cos(Math.PI * s)) / 2;
  closePose(common.get(170)[1], qX(180 * u), 0.25 + 0.75 * u, "eased");
  dense.loader.destroy();
  sparse.loader.destroy();
  console.log(
    `8F-2 Q3 sparse vs dense sampling matched at ${common.size} common ticks`,
  );
}

async function equalConfiguration() {
  const run = async (edit) => {
    const h = await shown(orbitOne);
    h.draw(0);
    h.f.time(100);
    h.move([1, 0, 0, 0], 1, 600);
    const poses = new Map();
    for (let ms = 150; ms <= 900; ms += 50) {
      edit?.(h, ms);
      h.draw(ms);
      poses.set(ms, h.pose());
    }
    h.loader.destroy();
    return poses;
  };
  const reference = await run();
  // Fresh equal configuration objects on every frame (React-style), plus
  // playback, object, periodic-motion edits and a rejected malformed update.
  const fresh = await run((h, ms) => {
    const next = JSON.parse(JSON.stringify(orbitOne));
    if (ms >= 300) next.playback = { speed: 2, direction: "reverse" };
    if (ms >= 400) next.object = { count: 1, durationMs: 900, rate: 3 };
    if (ms >= 500) next.camera = { ...next.camera, motion: { type: "right" } };
    h.loader.configure(next);
    if (ms === 600)
      assert.throws(
        () => h.loader.configure({ ...next, camera: { zoom: 2 } }),
        (error) => error.code === "invalid-config",
      );
  });
  for (const [ms, pose] of reference)
    assert.ok(samePose(fresh.get(ms), pose), `equal configure at ${ms}`);
  exactPose(fresh.get(700), [1, 0, 0, 0], 1, "original deadline kept");
  assert.ok(!samePose(fresh.get(650), fresh.get(700)), "still moving at 650");

  // Negative control: a restarted segment shifts the deadline.
  const restarted = await run((h, ms) => {
    if (ms === 400) h.move([1, 0, 0, 0], 1, 601);
  });
  assert.ok(!samePose(restarted.get(700), reference.get(700)));
  // Positive controls: a changed base or a count replacement cancels.
  let changed;
  await run((h, ms) => {
    if (ms === 400)
      h.loader.configure({
        ...orbitOne,
        camera: { yawDeg: 10, pitchDeg: 0, rollDeg: 0, zoom: 0.25 },
      });
    if (ms === 450) changed = h.pose();
  });
  const yaw = normalizeConfig({
    ...orbitOne,
    camera: { yawDeg: 10, pitchDeg: 0, rollDeg: 0, zoom: 0.25 },
  });
  const h = await shown(yaw);
  exactPose(changed, h.pose().orientation, 0.25, "changed base applies now");
  h.loader.destroy();
  const replaced = await shown(orbitOne);
  replaced.draw(0);
  replaced.move([1, 0, 0, 0], 1, 600);
  replaced.loader.configure({ ...orbitOne, object: { count: 2 } });
  exactPose(replaced.pose(), identity, 0.25, "count replacement clears intent");
  replaced.loader.destroy();
  console.log("8F-2 Q4 equal-value configure regression and controls passed");
}

async function retargetAndHold() {
  // F02 linear references: X 0 -> 180 deg, zoom 0.25 -> 1 over 600 ms.
  const start = async () => {
    const h = await shown(orbitOne);
    h.draw(0);
    h.move([1, 0, 0, 0], 1, 600);
    h.f.time(300);
    return h;
  };
  let h = await start();
  closePose(h.pose(), qX(90), 0.625, "300 ms");
  assert.equal(h.move([1, 0, 0, 0], 1, 600), true, "scheduled duplicate");
  h.f.time(450);
  closePose(h.pose(), qX(135), 0.8125, "duplicate keeps deadline");
  h.f.time(600);
  exactPose(h.pose(), [1, 0, 0, 0], 1, "duplicate endpoint");
  h.loader.destroy();

  h = await start();
  const sampled = h.pose();
  assert.equal(h.move(sampled.orientation, sampled.zoom, 0), true);
  const admitted = admitQuaternion(sampled.orientation);
  for (const ms of [450, 600]) {
    h.f.time(ms);
    exactPose(h.pose(), admitted, 0.625, `immediate hold ${ms}`);
  }
  h.loader.destroy();

  h = await start();
  assert.equal(h.move([1, 0, 0, 0], 0.75, 600), true, "retarget");
  closePose(h.pose(), qX(90), 0.625, "C0 at the retarget tick");
  h.f.time(600);
  closePose(h.pose(), qX(135), 0.6875, "retarget 600 ms");
  h.f.time(900);
  exactPose(h.pose(), [1, 0, 0, 0], 0.75, "retarget endpoint");
  h.loader.destroy();

  h = await start();
  assert.equal(h.move(h.pose().orientation, 0.75, 600), true, "zoom only");
  h.f.time(600);
  closePose(h.pose(), qX(90), 0.6875, "zoom-only from the sample");
  h.loader.destroy();

  // Paused retarget starts at the same tick and advances only after resume.
  h = await start();
  h.loader.pause();
  h.draw(300);
  h.move([1, 0, 0, 0], 0.75, 600);
  h.f.time(5_000);
  closePose(h.pose(), qX(90), 0.625, "paused retarget does not advance");
  h.loader.resume();
  h.f.time(5_300);
  closePose(h.pose(), qX(135), 0.6875, "after resume");
  h.loader.destroy();

  // Row 5: a finite request whose admitted target equals the sample holds.
  const z = await shown(orbitOne);
  z.draw(0);
  z.move(identity, 1, 600);
  z.f.time(300);
  exactPose(z.pose(), identity, 0.625, "zoom-only sample");
  assert.equal(z.move(identity, 0.625, 600), true);
  z.f.time(600);
  exactPose(z.pose(), identity, 0.625, "row 5 holds the sample");
  z.loader.destroy();

  // Atomic hold returns the exact current pose, retained thereafter.
  h = await start();
  const before = h.pose();
  const held = h.loader.holdCamera();
  assert.ok(samePose(held, before), "hold is the authoritative sample");
  held.orientation[0] = 7;
  h.f.time(1_000);
  assert.ok(samePose(h.pose(), before), "detached and retained");
  assert.ok(samePose(h.loader.holdCamera(), before), "hold while held");
  h.draw(1_000);
  // Same-tick immediate edit changes the next finite origin.
  h.move(qY(45), 0.5, 0);
  h.move([1, 0, 0, 0], 1, 600);
  exactPose(h.pose(), admitQuaternion(qY(45)), 0.5, "next origin");
  h.loader.destroy();
  console.log("8F-2 Q4 retarget, scheduled duplicate, row 5 and hold passed");
}

async function playbackIndependence() {
  const run = async (edit, commands = true) => {
    const h = await shown(orbitOne, { commands });
    h.draw(0);
    if (commands) h.move([1, 0, 0, 0], 1, 600);
    const poses = [];
    const first = h.record.log.length;
    for (let ms = 50; ms <= 800; ms += 50) {
      edit?.(h, ms);
      h.draw(ms);
      if (commands) poses.push(h.pose());
    }
    const object = h.record.log
      .slice(first)
      .filter(([name]) => /^orbit_(timed|composed|transition)$/.test(name))
      .map(([name, args]) => (name === "orbit_timed" ? args[0] : args[3]));
    h.loader.destroy();
    return { poses, object };
  };
  const edit = (h, ms) => {
    if (ms === 200)
      h.loader.configure({
        ...orbitOne,
        playback: { speed: 3, direction: "reverse" },
        object: { count: 1, rate: 2 },
      });
  };
  const reference = await run();
  const edited = await run(edit);
  for (const [i, pose] of reference.poses.entries())
    assert.ok(samePose(edited.poses[i], pose), "playback does not scale");
  const legacy = await run(edit, false);
  assert.deepEqual(edited.object, legacy.object, "independent object cursor");
  assert.notDeepEqual(reference.object, edited.object, "playback edit applied");
  console.log(
    `8F-2 Q3 playback independence and ${legacy.object.length} D2 cursor samples passed`,
  );
}

async function deadlines() {
  const T2 = 9_007_199_254_740_000; // MAX - 991 microseconds
  const h = await shown(orbitOne);
  h.draw(0);
  h.f.time(9_007_199_252_740.5); // tick MAX - 2 000 491
  assert.equal(h.move([1, 0, 0, 0], 1, 2_000), true, "deadline MAX - 491");
  h.f.time(T2 / 1000);
  const before = h.pose();
  const { commits, frames } = h.f;
  const frameCount = frames.size;
  const commitCount = commits.length;
  assert.equal(h.move([1, 0, 0, 0], 1, 2_000), true, "unfinished duplicate");
  assert.throws(
    () => h.move(identity, 0.5, 1),
    (error) => error.code === "clock",
  );
  assert.ok(samePose(h.pose(), before), "rejected proposal keeps the segment");
  assert.equal(h.loader.getState().status, "submitted");
  assert.equal(frames.size, frameCount);
  assert.equal(commits.length, commitCount);
  const held = h.loader.holdCamera();
  assert.ok(samePose(held, before), "hold at the boundary");
  assert.equal(h.move(identity, 0.5, 0), true, "immediate at the boundary");
  exactPose(h.pose(), identity, 0.5, "immediate target");
  // Row 5 precedes row 6: a target equal to the held pose needs no deadline.
  assert.equal(h.move(identity, 0.5, 60_000), true, "row 5 at the boundary");
  exactPose(h.pose(), identity, 0.5, "row 5 keeps the hold");
  h.loader.destroy();
  console.log("8F-2 M3 row 6 deadline overflow and boundary bypasses passed");
}

async function lifecycle() {
  // Hidden and failed reads use the configured adapter without clock or Wasm.
  const config = {
    ...orbitOne,
    camera: { yawDeg: 20, pitchDeg: 25, rollDeg: 5, zoom: 0.5 },
  };
  const hidden = harness(config);
  const created = instances;
  assert.equal(hidden.move(qX(10), 1, 100), false);
  assert.equal(hidden.loader.holdCamera(), null);
  const configured = hidden.pose();
  assert.equal(configured.zoom, 0.5);
  assert.equal(hidden.f.clockReads.length + instances - created, 0);
  hidden.loader.destroy();
  for (const call of [
    () => hidden.pose(),
    () => hidden.loader.holdCamera(),
    () => hidden.move(identity, 1, 0),
  ])
    assert.throws(call, (error) => error.code === "destroyed");
  assert.equal(hidden.loader.getConfig().preset, "orbit");

  // Pending: the segment originates at tick zero; no Wasm before submission.
  const pending = harness(orbitOne, { delay: 100 });
  pending.loader.show();
  pending.f.time(50);
  assert.equal(pending.move([1, 0, 0, 0], 1, 600), true);
  exactPose(pending.pose(), identity, 0.25, "pending origin");
  assert.equal(pending.record.log.length, 0);
  pending.f.timer(100);
  await settle();
  pending.draw(400);
  exactPose(pending.pose(), identity, 0.25, "first submission origin");
  pending.f.time(700);
  closePose(pending.pose(), qX(90), 0.625, "advances after submission");
  // hide drops command state; show starts from configuration.
  pending.loader.hide();
  exactPose(pending.pose(), identity, 0.25, "hidden configured");
  pending.loader.show();
  pending.f.timer(800);
  await settle();
  pending.draw(900);
  pending.f.time(1_500);
  exactPose(pending.pose(), identity, 0.25, "no persistence across show");
  // reset discards intent and keeps pause.
  pending.move([1, 0, 0, 0], 1, 0);
  exactPose(pending.pose(), [1, 0, 0, 0], 1, "held before reset");
  pending.loader.pause();
  pending.loader.reset();
  exactPose(pending.pose(), identity, 0.25, "reset");
  assert.equal(pending.loader.getState().paused, true);
  pending.loader.destroy();

  // Suspended (zero size): time elapses without frames; restore draws the
  // exact endpoint once.
  const wave = await shown(staticWave);
  wave.draw(0);
  assert.equal(wave.f.frames.size, 0, "static preset idle");
  wave.move([1, 0, 0, 0], 1, 600);
  wave.draw(100);
  wave.f.notify({ width: 0 });
  assert.equal(wave.loader.getState().status, "suspended");
  assert.equal(wave.f.frames.size, 0);
  wave.f.time(900);
  exactPose(wave.pose(), [1, 0, 0, 0], 1, "deadline without a frame");
  assert.equal(wave.move(qX(90), 1, 100), true, "suspended command");
  wave.f.time(1_000);
  wave.f.notify({ width: 160 });
  wave.draw(1_000);
  exactPose(wave.pose(), admitQuaternion(qX(90)), 1, "endpoint");
  assert.equal(wave.f.frames.size, 0, "terminal drawn once");
  wave.loader.destroy();
  console.log("8F-2 L1 hidden, pending, hide/show, reset and suspended passed");
}

async function preference() {
  const h = await shown(orbitOne);
  h.draw(0);
  h.move([1, 0, 0, 0], 1, 600);
  h.f.time(200);
  h.f.notify({ preference: "reduce" });
  exactPose(h.pose(), [1, 0, 0, 0], 1, "reduced snaps");
  h.f.notify({ preference: "full" });
  h.f.time(400);
  exactPose(h.pose(), [1, 0, 0, 0], 1, "full never resumes");
  h.f.notify({ preference: "unknown" });
  assert.equal(h.move(identity, 0.5, 600), true);
  exactPose(h.pose(), identity, 0.5, "unknown resolves immediately");
  h.f.notify({ preference: "full" });
  h.move([1, 0, 0, 0], 1, 600);
  h.loader.pause();
  h.f.notify({ preference: "reduce" });
  exactPose(h.pose(), [1, 0, 0, 0], 1, "paused reduction snaps");
  h.loader.destroy();
  console.log("8F-2 Q6 reduced/unknown preference transitions passed");
}

async function bfcache() {
  const reference = await shown(orbitOne);
  reference.draw(0);
  reference.move([1, 0, 0, 0], 1, 600);
  reference.f.time(300);
  const expected = reference.pose();
  reference.loader.destroy();

  const h = await shown(orbitOne);
  h.draw(0);
  h.move([1, 0, 0, 0], 1, 600);
  h.f.time(200);
  h.hooks().freeze();
  assert.equal(h.f.frames.size, 0, "frozen cancels wakes");
  h.f.time(60_000);
  h.hooks().thaw();
  h.f.notify({ width: 0 });
  h.f.time(60_100);
  assert.ok(samePose(h.pose(), expected), "frozen interval adds no time");
  h.f.notify({ width: 160 });
  h.draw(60_100);
  h.f.time(60_500);
  exactPose(h.pose(), [1, 0, 0, 0], 1, "completes after restore");
  h.loader.destroy();
  console.log("8F-2 Q3 BFCache freeze/restore and zero-size restore passed");
}

async function wakesAndCrossings() {
  const h = await shown(staticWave);
  h.draw(0);
  assert.equal(h.f.frames.size, 0);
  let mark = h.record.log.length;
  h.move([1, 0, 0, 0], 1, 300);
  assert.equal(h.f.frames.size, 1, "one redraw for the commit");
  let draws = 0;
  for (let ms = 50; h.f.frames.size; ms += 50) {
    h.draw(ms);
    draws++;
  }
  assert.equal(draws, 6, "frames until and including the terminal");
  const calls = evaluating(h.record.log.slice(mark));
  assert.ok(calls.every(([name]) => name === "catalog_transition"));
  assert.equal(calls.length, draws, "one evaluating call per frame");
  assert.ok(
    calls.every(([, args]) => args[6] === 0n),
    "direct track sample",
  );
  // Reads: stored poses need no Wasm; an interior read is one pose call.
  mark = h.record.log.length;
  h.pose();
  assert.equal(h.f.frames.size, 0, "a read schedules nothing");
  h.loader.holdCamera();
  h.pose();
  assert.equal(h.record.log.length, mark, "terminal and held reads");
  h.move(identity, 1, 600);
  h.draw(400);
  mark = h.record.log.length;
  h.f.time(500);
  h.pose();
  assert.deepEqual(
    evaluating(h.record.log.slice(mark)).map(([name]) => name),
    ["transition_pose"],
  );
  assert.equal(h.f.frames.size, 1, "running transition keeps one wake");
  h.loader.destroy();
  console.log("8F-2 Q9 idle wakes, terminal frame and Wasm crossings passed");
}

async function legacyPreservation() {
  const configs = [
    { preset: "orbit" },
    { preset: "orbit", camera: { yawDeg: 40, motion: { type: "swing" } } },
    { preset: "helix", playback: { speed: 2 } },
    {
      preset: "crystal",
      camera: { motion: { type: "orbit", axis: [0, 1, 0] } },
    },
    { preset: "wave" },
    staticWave,
    { preset: "particle", object: { rate: 0.5 } },
  ];
  let frames = 0;
  for (const config of configs) {
    const runs = [];
    for (const commands of [false, true]) {
      const h = await shown(config, { commands });
      for (let ms = 0; ms <= 400; ms += 40) {
        if (h.f.frames.size) h.draw(ms);
        if (commands && ms === 200) h.pose();
      }
      runs.push({ commits: h.f.commits, log: h.record.log });
      h.loader.destroy();
    }
    assert.deepEqual(runs[1].commits, runs[0].commits, config.preset);
    assert.deepEqual(runs[1].log, runs[0].log, `${config.preset} crossings`);
    assert.ok(
      runs[1].log.every(([name]) => !/transition|^pose_/.test(name)),
      "no camera export on the legacy path",
    );
    frames += runs[0].commits.length;
  }
  console.log(
    `8F-2 legacy path preserved: ${frames} identical frames and Wasm call logs`,
  );
}

export async function verifyCameraHost(path = runtimeWasm) {
  module = await WebAssembly.compile(await readFile(path));
  await clockAndZoom();
  await geodesicAndConvention();
  await knownMatrix();
  await sparseAndDense();
  await equalConfiguration();
  await retargetAndHold();
  await playbackIndependence();
  await deadlines();
  await lifecycle();
  await preference();
  await bfcache();
  await wakesAndCrossings();
  await legacyPreservation();
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  await verifyCameraHost(process.argv[2]);
