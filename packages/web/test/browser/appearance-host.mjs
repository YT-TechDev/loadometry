// Phase 8F-3 F05 (ADR-0011): color-only configuration with the actual Wasm,
// the real runtime loader and Host and a controlled clock. Each color change
// or removal is compared with a matched nonstructural configure on an
// identical loader: the same geometry, logical times, activation,
// visibility and redraw opportunities. Every exported Wasm call with its
// arguments (track, evaluation, camera, pose and output-pointer reads),
// every instantiation and every surface is recorded and compared. Run by runtime.mjs, or directly with an
// optional Wasm path argument.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { roleTable } from "../../dist/src/appearance.js";
import { normalizeConfig } from "../../dist/src/config.js";
import { runtimeLoader } from "../../dist/src/loader.js";
import {
  bindBlock,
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
import { fixture, settle } from "../fixture.mjs";
import { runtimeWasm } from "./server.mjs";

const readers = wasmReaders(WebAssembly);
let module;

function harness(config, commands) {
  const log = [];
  let instances = 0;
  const wrap = (instance) => {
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
  };
  const init = (bind, bindCommand) => async () => {
    instances++;
    const instance = await WebAssembly.instantiate(module);
    const r = wrap(instance);
    return {
      evaluate: bind(instance, r),
      advance: bindTrack(instance, r),
      command: commands && bindCommand ? bindCommand(instance, r) : undefined,
      pose:
        commands && bindCommand ? bindTransitionPose(instance, r) : undefined,
    };
  };
  const f = fixture();
  const loader = runtimeLoader(
    normalizeConfig(config),
    f.platform,
    {
      initializeBlock: init(bindBlock),
      initializeOrbit: init(bindOrbit, bindOrbitTransition),
      initializeCatalog: init(bindCatalog, bindCatalogTransition),
    },
    0,
    () => {},
    undefined,
    commands,
  );
  return { f, loader, log, instances: () => instances };
}

const suffix = /,\["#[0-9A-F]{6}"(,"#[0-9A-F]{6}")*\]\]$/;
const strip = (staging) => staging.replace(suffix, "]");

const configs = [
  { preset: "block" },
  { preset: "orbit" },
  { preset: "orbit", camera: { yawDeg: 40, motion: { type: "swing" } } },
  { preset: "helix" },
  { preset: "crystal", camera: { motion: { type: "orbit", axis: [0, 1, 0] } } },
  { preset: "wave" },
  { preset: "wave", object: { amplitude: 0 }, camera: { yawDeg: 0 } },
  { preset: "particle" },
];
const colors = ["#3366CC", "#000000", "#ffffff", undefined, "#808080"];

/** Running, then paused, then suspended: matched configures in each state. */
async function matched(config, commands) {
  const a = harness(config, commands);
  const b = harness(config, commands);
  const both = (run) => {
    run(a);
    run(b);
  };
  both((h) => h.loader.show());
  await settle();
  let now = 0;
  // The role table every published frame of B must carry (none: default).
  let expected = "]";
  const frame = () => {
    now += 20;
    assert.equal(a.f.frames.size, b.f.frames.size, "redraw opportunities");
    if (!a.f.frames.size) return;
    both((h) => h.f.frame(now));
    const last = b.f.commits.at(-1);
    assert.equal(suffix.exec(last)?.[0] ?? "]", expected, "current roles");
  };
  frame();
  const configure = (color) => {
    a.loader.configure({ ...config });
    b.loader.configure(
      color ? { ...config, appearance: { baseColor: color } } : { ...config },
    );
    expected = color
      ? `${roleTable(config.preset, color.toUpperCase()).staging}]`
      : "]";
  };
  if (commands && config.preset !== "block") {
    now += 5;
    both((h) => h.f.time(now));
    both((h) =>
      h.loader.transitionCamera({
        target: { orientation: [1, 0, 0, 0], zoom: 0.5 },
        durationMs: 200,
      }),
    );
  }
  // Running.
  for (const color of colors) {
    now += 5;
    both((h) => h.f.time(now));
    configure(color);
    frame();
    frame();
  }
  // Paused: one eligible redraw per configure.
  both((h) => h.loader.pause());
  frame();
  for (const color of colors) {
    now += 5;
    both((h) => h.f.time(now));
    configure(color);
    frame();
    assert.equal(b.f.frames.size, 0, "paused: at most one redraw");
  }
  // Suspended: no frame until drawable.
  both((h) => h.loader.resume());
  frame();
  both((h) => h.f.notify({ visible: false }));
  if (a.f.frames.size) frame();
  const commits = b.f.commits.length;
  for (const color of colors) configure(color);
  assert.equal(a.f.frames.size + b.f.frames.size, 0, "suspended: no frame");
  assert.equal(b.f.commits.length, commits, "suspended: no write");
  configure("#C0FFEE");
  both((h) => h.f.notify({ visible: true }));
  frame();
  frame();
  // Removal restores the exact default staging.
  configure(undefined);
  frame();
  assert.equal(b.f.commits.at(-1), a.f.commits.at(-1), "removal is exact");

  assert.deepEqual(b.log, a.log, `${config.preset}: identical Wasm calls`);
  assert.equal(b.instances(), 1);
  assert.equal(b.instances(), a.instances());
  assert.equal(b.f.surfaces.length, a.f.surfaces.length);
  assert.equal(b.f.surfaces.length, 1);
  assert.equal(b.f.commits.length, a.f.commits.length);
  assert.equal(b.f.clockReads.length, a.f.clockReads.length);
  for (let i = 0; i < b.f.commits.length; i++)
    assert.equal(strip(b.f.commits[i]), a.f.commits[i], `frame ${i}`);
  const evaluating = a.log.filter(([name]) => !name.endsWith("_ptr")).length;
  both((h) => h.loader.destroy());
  return {
    frames: a.f.commits.length,
    calls: a.log.length,
    evaluating,
    painted: b.f.commits.filter((s) => suffix.test(s)).length,
  };
}

export async function verifyAppearanceHost(path = runtimeWasm) {
  module = await WebAssembly.compile(await readFile(path));
  const totals = { frames: 0, calls: 0, evaluating: 0, painted: 0 };
  for (const config of configs)
    for (const commands of [false, true]) {
      const counts = await matched(config, commands);
      for (const key of Object.keys(totals)) totals[key] += counts[key];
    }
  console.log(
    `8F-3 F05: ${totals.frames} matched frames (${totals.painted} painted), ` +
      `${totals.calls} identical Wasm calls (${totals.evaluating} evaluating), ` +
      "no extra initialization, surface or redraw",
  );
  return totals;
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  await verifyAppearanceHost(process.argv[2]);
