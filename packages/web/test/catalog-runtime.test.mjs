import assert from "node:assert/strict";
import test from "node:test";
import { normalizeConfig } from "../dist/src/config.js";
import { runtimeLoader } from "../dist/src/loader.js";
import { deferred, fixture, settle } from "./fixture.mjs";

const units = 1n << 52n;

function advance(raw, elapsed, cycleUs, velocity) {
  const denominator = BigInt(cycleUs) * 1_000_000_000_000n;
  const modulus = denominator * units;
  const numerator = raw * denominator + BigInt(elapsed) * velocity * units;
  return (((numerator % modulus) + modulus) % modulus) / denominator;
}

function catalogRuntime(config, options = {}) {
  const f = fixture();
  const samples = [];
  const initializeCatalog = async (resources, signal) => {
    await options.initialize?.(resources, signal);
    return {
      advance,
      evaluate(settings, sample, view) {
        samples.push({ settings, sample, view });
        const count = settings.object.count;
        const frame = {
          extent: 2,
          marks: Array.from({ length: count }, (_, index) => ({
            index,
            center: [index * 0.1, 0, 0],
            radii: [0.1, 0.1],
          })),
          facets: [],
        };
        options.frame?.(frame);
        return {
          status: "success",
          frame,
        };
      },
    };
  };
  const surface = f.platform.surface;
  if (options.stage) {
    f.platform.surface = () => ({ ...surface(), stage: options.stage });
  }
  const loader = runtimeLoader(normalizeConfig(config), f.platform, {
    initializeCatalog,
  });
  return { ...f, loader, samples };
}

const particle = {
  preset: "particle",
  object: { count: 2, durationMs: 640, phase: 0.125 },
  camera: { motion: { type: "right", durationMs: 1280, phase: 0.25 } },
};

test("D3 keeps both cursors on count replacement and resets only on preset switch", async () => {
  const { loader, ...f } = catalogRuntime(particle);
  loader.show();
  await settle();
  f.frame(1000);
  f.frame(1160);
  loader.pause();

  const original = f.surfaces[0];
  loader.configure({ ...particle, object: { ...particle.object, seed: 91 } });
  f.frame(1250);
  assert.equal(f.surfaces.length, 1);
  assert.equal(f.samples.at(-1).settings.object.seed, 91);

  loader.configure({ ...particle, object: { ...particle.object, count: 3 } });
  assert.equal(original.attached, false);
  await settle();
  f.frame(1500);
  const { settings, sample, view } = f.samples.at(-1);
  assert.equal(settings.object.count, 3);
  assert.equal(sample.raw, (3n * units) / 8n);
  assert.equal(view.raw, (3n * units) / 8n);
  assert.equal(loader.getState().paused, true);

  loader.configure({ preset: "helix", object: { phase: 0.75, count: 2 } });
  assert.equal(f.surfaces[1].attached, false);
  await settle();
  f.frame(1700);
  assert.equal(f.samples.at(-1).sample.raw, (3n * units) / 4n);
  assert.equal(f.samples.at(-1).view.raw, 0n);
  assert.equal(f.frames.size, 0);
  loader.destroy();
});

test("D3 static Wave and reduced or zero-size presentations need no recurring wakes", async () => {
  const { loader, ...f } = catalogRuntime({
    preset: "wave",
    object: { count: 2, amplitude: 0 },
  });
  loader.show();
  await settle();
  f.frame(100);
  assert.equal(f.frames.size, 0);
  assert.equal(f.samples.at(-1).sample.kind, "direct");

  f.time(260);
  loader.configure({
    ...loader.getConfig(),
    camera: { motion: { type: "swing", durationMs: 640 } },
  });
  f.frame(260);
  assert.equal(f.frames.size, 1);
  assert.equal(f.samples.at(-1).view.raw, 0n);
  f.frame(420);
  assert.equal(f.samples.at(-1).view.raw, units / 8n);

  f.notify({ preference: "reduce" });
  f.frame(580);
  assert.deepEqual(f.samples.at(-1).sample, { kind: "direct", phase: 0 });
  assert.equal(f.samples.at(-1).view.raw, 0n);
  assert.equal(f.frames.size, 0);
  f.notify({ width: 0 });
  assert.equal(f.surfaces[0].attached, false);
  assert.equal(f.frames.size, 0);
  f.notify({ width: 24 });
  f.frame(740);
  assert.equal(f.surfaces[0].attached, true);
  assert.equal(f.frames.size, 0);
  loader.destroy();
});

test("D3 reentrant structural updates reject stale staging and retire a delayed binding once", async () => {
  const old = deferred();
  const released = [];
  let first = true;
  let replace = true;
  let discarded = 0;
  let oldSignal;
  const f = catalogRuntime(particle, {
    async initialize(resources, signal) {
      if (!first) return;
      first = false;
      oldSignal = signal;
      await resources.acquireAsync(
        "catalog-test-binding",
        () => old.promise,
        (value) => {
          released.push(value);
          throw new Error("Retirement failed");
        },
      );
    },
    stage() {
      if (replace) {
        replace = false;
        f.loader.configure({ preset: "wave", object: { count: 2 } });
      }
      return () => discarded++;
    },
  });

  f.loader.show();
  f.loader.configure({ preset: "helix", object: { count: 2 } });
  assert.equal(oldSignal.aborted, true);
  await settle();
  f.frame(1000);
  assert.equal(f.commits.length, 0);
  assert.equal(discarded, 1);
  await settle();
  f.frame(1100);
  assert.equal(f.commits.length, 1);
  assert.equal(f.samples.at(-1).settings.preset, "wave");

  old.resolve("retired particle binding");
  await settle();
  assert.deepEqual(f.loader.getDiagnostics(), {
    cleanup: [
      {
        activationId: "1",
        code: "cleanup",
        stage: "catalog-test-binding",
        residualResourceStatus: "unknown",
      },
    ],
    droppedCleanupCount: 0,
  });
  f.loader.destroy();
  assert.deepEqual(released, ["retired particle binding"]);
});

test("D3 rejects invalid binding identities, depth order and mark bounds before publication", async () => {
  const controls = [
    ({ marks }) => {
      marks[1].index = marks[0].index;
    },
    ({ marks }) => {
      marks[0].center[2] = 0.1;
    },
    ({ marks }) => {
      marks.reverse();
    },
    ({ marks }) => {
      marks[0].radii[1] = 2.1;
    },
  ];
  for (const frame of controls) {
    const { loader, ...f } = catalogRuntime(particle, { frame });
    loader.show();
    await settle();
    f.frame(1000);
    assert.equal(f.commits.length, 0);
    assert.equal(f.frames.size, 0);
    assert.equal(loader.getState().status, "failed");
    assert.equal(loader.getState().error.code, "evaluation");
    loader.destroy();
  }
});
