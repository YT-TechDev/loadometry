// Phase 8F-1: the private camera transition ABI of the actual release Wasm
// against the independent M1 vectors, legacy preservation and invalid input.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  bindCatalog,
  bindOrbit,
  wasmReaders,
} from "../../dist/src/runtime-wasm.js";
import {
  bindCatalogTransition,
  bindOrbitTransition,
  bindTransitionPose,
} from "../../dist/src/runtime-wasm-camera.js";
import {
  budgets,
  distance,
  normError,
  orbitRecord,
  records,
  sameBits,
  sampleRecord,
} from "../camera-vectors.mjs";

const readers = wasmReaders(WebAssembly);

/** Counts calls of every exported function through the private readers. */
function counted(instance) {
  const counts = new Map();
  const wrapped = {};
  for (const [name, value] of Object.entries(instance.exports)) {
    wrapped[name] =
      typeof value === "function"
        ? (...args) => {
            counts.set(name, (counts.get(name) ?? 0) + 1);
            return value(...args);
          }
        : value;
  }
  return {
    counts,
    readers: { exports: () => wrapped, buffer: readers.buffer },
  };
}

function checkSamples(sample) {
  let interior = 0;
  let worst = [0, 0, 0];
  for (const fields of records("sample")) {
    const v = sampleRecord(fields);
    const result = sample({ kind: "segment", ...v });
    assert.equal(result.status, "success", v.name);
    const { orientation, zoom } = result.pose;
    if (v.exact !== 0) {
      assert.ok(sameBits(orientation, v.reference), v.name);
      assert.ok(sameBits([zoom], [v.zoom]), v.name);
      continue;
    }
    interior++;
    const observed = [
      normError(orientation),
      distance(orientation, v.reference),
      Math.abs(zoom - v.zoom),
    ];
    assert.ok(observed[0] <= budgets.norm, v.name);
    assert.ok(observed[1] <= budgets.distance, `${v.name} ${observed[1]}`);
    assert.ok(observed[2] <= budgets.zoom, v.name);
    worst = worst.map((value, i) => Math.max(value, observed[i]));
  }
  assert.equal(interior, 74);
  return worst;
}

function checkOrbit(evaluate) {
  let count = 0;
  for (const fields of records("orbit")) {
    const v = orbitRecord(fields);
    const result = evaluate(v.geometry, v.sample, v.view);
    assert.equal(result.status, "success", v.name);
    assert.ok(Math.abs(result.pose.zoom - v.zoom) <= budgets.zoom, v.name);
    const budget = budgets.projection * Math.max(1, v.geometry.radius);
    result.frame.forEach((center, i) => {
      for (let axis = 0; axis < 3; axis++)
        assert.ok(
          Math.abs(center[axis] - v.centers[i][axis]) <= budget,
          `${v.name} ${i}`,
        );
    });
    count++;
  }
  assert.equal(count, 5);
}

const catalogConfigs = [
  {
    preset: "helix",
    object: { count: 32, turns: 2.5, radius: 1.5, height: 3 },
  },
  { preset: "crystal", object: { size: 1.25, pulse: 0.3 } },
  { preset: "wave", object: { count: 24, amplitude: 1.2, wavelength: 6 } },
  { preset: "particle", object: { count: 64, radius: 2, seed: 7 } },
];

/** Held configured-adapter poses against the unchanged Euler exports. */
function checkPreservation(instance) {
  const legacyCatalog = bindCatalog(instance, readers);
  const commandCatalog = bindCatalogTransition(instance, readers);
  const legacyOrbit = bindOrbit(instance, readers);
  const commandOrbit = bindOrbitTransition(instance, readers);
  const motion = { type: "left", loop: "repeat", easing: "linear" };
  const sample = {
    kind: "composed",
    raw: 2n ** 52n / 6n,
    loop: "repeat",
    easing: "linear",
  };
  let comparisons = 0;
  for (const fields of records("config")) {
    const [yawDeg, pitchDeg, rollDeg] = [
      fields.float(),
      fields.float(),
      fields.float(),
    ];
    const pose = { orientation: fields.quaternion(), zoom: 0.25 };
    const euler = { yawDeg, pitchDeg, rollDeg, motion, raw: 2n ** 49n };
    const command = { base: { kind: "held", pose }, motion, raw: 2n ** 49n };
    for (const config of catalogConfigs) {
      const a = legacyCatalog(config, sample, euler);
      const b = commandCatalog(config, sample, command);
      assert.equal(b.status, "success");
      assert.equal(b.pose.zoom, 0.25);
      assert.equal(b.frame.extent, a.frame.extent);
      const budget = budgets.projection * Math.max(1, a.frame.extent);
      const byIndex = (marks) => [...marks].sort((p, q) => p.index - q.index);
      const [ma, mb] = [byIndex(a.frame.marks), byIndex(b.frame.marks)];
      assert.equal(ma.length, mb.length);
      const close = (p, q) => p.every((c, k) => Math.abs(c - q[k]) <= budget);
      ma.forEach((mark, i) => {
        assert.equal(mark.index, mb[i].index);
        assert.deepEqual(mark.radii, mb[i].radii);
        assert.ok(close(mark.center, mb[i].center));
      });
      assert.deepEqual(
        a.frame.facets.map((f) => f.index),
        b.frame.facets.map((f) => f.index),
      );
      a.frame.facets.forEach((facet, i) => {
        const other = b.frame.facets[i].vertices;
        assert.ok(facet.vertices.every((p, k) => close(p, other[k])));
      });
      comparisons++;
    }
    const geometry = { count: 12, radius: 2, size: 0.3 };
    const a = legacyOrbit(geometry, sample, euler);
    const b = commandOrbit(geometry, sample, command);
    assert.equal(b.status, "success");
    // Far-to-near order may differ only at (near-)equal depths, so match
    // each legacy center to its unique nearest command center.
    const unused = new Set(b.frame);
    const gap = (p, q) => Math.max(...p.map((c, k) => Math.abs(c - q[k])));
    for (const center of a.frame) {
      let best;
      for (const candidate of unused)
        if (!best || gap(center, candidate) < gap(center, best))
          best = candidate;
      assert.ok(gap(center, best) <= budgets.projection * 2);
      unused.delete(best);
    }
    comparisons++;
  }
  return comparisons;
}

/** Corrupted private input reaches the actual exports and is rejected. */
function checkInvalidAbi(exports) {
  const identity = [0, 0, 0, 1];
  const call = (start, startZoom, target, targetZoom, d, e, easing) =>
    exports.transition_pose(
      ...start,
      startZoom,
      ...target,
      targetZoom,
      BigInt(d),
      BigInt(e),
      easing,
    );
  assert.equal(call(identity, 1, identity, 1, 1000, 10, 0), 0);
  const invalid = [
    [[0, 0, 0, -1], 1, identity, 1, 1000, 10, 0],
    [[-0, 0, 0, 1], 1, identity, 1, 1000, 10, 0],
    [[0, 0, 0, 0.5], 1, identity, 1, 1000, 10, 0],
    [[Number.NaN, 0, 0, 1], 1, identity, 1, 1000, 10, 0],
    [identity, 0.25 - 2 ** -54, identity, 1, 1000, 10, 0],
    [identity, 1, identity, Number.POSITIVE_INFINITY, 1000, 10, 0],
    [identity, 1, identity, 1, 60_000_001, 10, 0],
    [identity, 1, identity, 1, -1, 0, 0],
    [identity, 1, identity, 1, 1000, -1, 0],
    [identity, 1, identity, 1, 1000, 2 ** 53, 0],
    [identity, 1, identity, 1, 1000, 10, 3],
  ];
  for (const args of invalid) assert.equal(call(...args), 1, `${args}`);
  // Orbit: tag 0 requires zero segment fields; unknown tags are invalid.
  const orbit = (tag, target, duration) =>
    exports.orbit_transition(
      1,
      1,
      0.25,
      0n,
      0n,
      0,
      0,
      tag,
      0,
      0,
      0,
      1,
      1,
      ...target,
      0,
      BigInt(duration),
      0n,
      0,
      0,
      0,
      0,
      0,
      0,
      0n,
      0,
      0,
    );
  assert.equal(orbit(0, [0, 0, 0, 0], 0), 0);
  assert.equal(orbit(0, [0, 0, 0, 1], 0), 1);
  assert.equal(orbit(0, [0, 0, 0, 0], 5), 1);
  assert.equal(orbit(0, [-0, 0, 0, 0], 0), 1);
  assert.equal(orbit(2, [0, 0, 0, 0], 0), 1);
  return invalid.length + 5;
}

export async function verifyCameraTransitionBinding(path) {
  const bytes = await readFile(path);
  const { instance } = await WebAssembly.instantiate(bytes);
  const names = WebAssembly.Module.exports(new WebAssembly.Module(bytes)).map(
    (entry) => entry.name,
  );
  for (const name of [
    "pose_output_ptr",
    "transition_pose",
    "orbit_transition",
    "catalog_transition",
  ])
    assert.ok(names.includes(name), name);

  const probe = counted(instance);
  const sample = bindTransitionPose(instance, probe.readers);
  const worst = checkSamples(sample);
  checkOrbit(bindOrbitTransition(instance, probe.readers));
  // One evaluating Wasm call per command frame or pose read, no others.
  assert.deepEqual(
    [...probe.counts.entries()].sort(),
    [
      ["orbit_output_ptr", 5],
      ["orbit_transition", 5],
      ["pose_output_ptr", 81 + 5],
      ["transition_pose", 81],
    ].sort(),
  );
  const comparisons = checkPreservation(instance);
  const invalid = checkInvalidAbi(instance.exports);
  console.log(
    `8F-1 camera transition Wasm: 81 pose vectors (max norm ${worst[0]}, ` +
      `distance ${worst[1]}, zoom ${worst[2]}), 5 Orbit projections, ` +
      `${comparisons} legacy-preservation comparisons, ${invalid} invalid ABI controls`,
  );
}
