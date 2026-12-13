// Phase 8F-3 (ADR-0011): one-base-color appearance. Configuration admission,
// the integer role rule against an independent oracle, and the paint-only
// lifecycle on the real runtime loader and Host with fake binders and a
// controlled clock. F05 compares every color change with a matched
// nonstructural configure on an identical loader.
import assert from "node:assert/strict";
import test from "node:test";
import { roleTable, stageRoles, takeRoles } from "../dist/src/appearance.js";
import { LoaderConfigError, normalizeConfig } from "../dist/src/config.js";
import { runtimeLoader } from "../dist/src/loader.js";
import { fixture, pose, settle } from "./fixture.mjs";

// ---------------------------------------------------------------------------
// Independent oracle: the accepted table and rule, restated with BigInt
// rational arithmetic and its own parsing and serialization.
const oracleWeights = {
  block: [0, 26, -30],
  orbit: [54, 26, 0, -27, -45],
  helix: [-26, -10, 12, 32],
  crystal: [-35, 0, 22, -12, 44, 9],
  wave: [-25, -8, 22, 10],
  particle: [-30, -12, 20, 6],
};
function oracle(preset, base) {
  const channels = [1, 3, 5].map((i) => BigInt(`0x${base.substr(i, 2)}`));
  return oracleWeights[preset].map((weight) => {
    const m = BigInt(Math.abs(weight));
    const anchor = weight > 0 ? 255n : 0n;
    return `#${channels
      .map((c) => {
        // BigInt division truncates; all operands are nonnegative.
        const out = ((100n - m) * c + m * anchor + 50n) / 100n;
        return out.toString(16).padStart(2, "0");
      })
      .join("")
      .toUpperCase()}`;
  });
}

const presets = Object.keys(oracleWeights);
const representative = [
  "#000000",
  "#FFFFFF",
  "#FF0000",
  "#00FF00",
  "#0000FF",
  "#808080",
  "#7F7F7F",
  "#8B5CF6",
  "#168B85",
  "#123456",
  "#FEDCBA",
  "#010101",
  "#FEFEFE",
];

test("appearance · role tables match the independent integer oracle", () => {
  // Every channel value, through a gray ramp, plus representative colors.
  const colors = [...representative];
  for (let v = 0; v < 256; v++) {
    const hex = v.toString(16).padStart(2, "0").toUpperCase();
    colors.push(`#${hex}${hex}${hex}`);
  }
  let roles = 0;
  for (const preset of presets) {
    for (const color of colors) {
      const table = roleTable(preset, color);
      assert.deepEqual([...table.roles], oracle(preset, color), color);
      assert.equal(table.baseColor, color);
      assert.ok(Object.isFrozen(table) && Object.isFrozen(table.roles));
      assert.deepEqual(JSON.parse(`[0${table.staging}]`)[1], [...table.roles]);
      roles += table.roles.length;
    }
  }
  // Known values, ties round up: (74·0x80 + 26·255 + 50)/100 = 161.52 → A1.
  assert.deepEqual(oracle("block", "#808080"), [
    "#808080",
    "#A1A1A1",
    "#5A5A5A",
  ]);
  assert.deepEqual(
    [...roleTable("block", "#808080").roles],
    ["#808080", "#A1A1A1", "#5A5A5A"],
  );
  // Weight 0 preserves the base; black and white saturate toward anchors.
  assert.equal(roleTable("crystal", "#123456").roles[1], "#123456");
  assert.equal(roleTable("orbit", "#8B5CF6").roles[2], "#8B5CF6");
  assert.deepEqual(
    [...roleTable("wave", "#000000").roles],
    ["#000000", "#000000", "#383838", "#1A1A1A"],
  );
  assert.ok(roles > 6000);
});

test("appearance · staging carries a validated role table; omitted is unchanged", () => {
  const table = roleTable("helix", "#336699");
  assert.equal(stageRoles("[1,2]", undefined), "[1,2]");
  const staged = stageRoles("[1,[2,3]]", table);
  const data = JSON.parse(staged);
  assert.deepEqual(takeRoles(data, 4), [...table.roles]);
  assert.deepEqual(data, [1, [2, 3]]);
  const legacy = [1, [2, 3]];
  assert.equal(takeRoles(legacy, 4), undefined);
  assert.deepEqual(legacy, [1, [2, 3]]);
  for (const roles of [
    ["#336699"],
    ["#336699", "#336699", "#336699", "#33669"],
    ["#336699", "#336699", "#336699", "#33669g"],
    ["#336699", "#336699", "#336699", "#33669a"],
    ["#336699", "#336699", "#336699", "red    "],
    ["#336699", "#336699", "#336699", 3],
  ])
    assert.throws(() => takeRoles([1, roles], 4), Error, JSON.stringify(roles));
});

// ---------------------------------------------------------------------------
// Configuration admission.
function rejects(input, code, label) {
  assert.throws(
    () => normalizeConfig(input),
    (error) =>
      error instanceof LoaderConfigError &&
      error.code === code &&
      error.message.length > 0,
    label,
  );
}

test("appearance config · strict #RRGGBB, uppercase normalization, omission", () => {
  for (const preset of presets) {
    const plain = normalizeConfig({ preset });
    assert.equal(Object.hasOwn(plain, "appearance"), false);
    for (const omitted of [
      { preset, appearance: undefined },
      { preset, appearance: {} },
      { preset, appearance: { baseColor: undefined } },
    ]) {
      const normalized = normalizeConfig(omitted);
      assert.deepEqual(normalized, plain);
      assert.equal(Object.hasOwn(normalized, "appearance"), false);
      assert.equal(JSON.stringify(normalized), JSON.stringify(plain));
    }
    for (const [input, expected] of [
      ["#a1b2c3", "#A1B2C3"],
      ["#A1B2C3", "#A1B2C3"],
      ["#aBcDeF", "#ABCDEF"],
      ["#000000", "#000000"],
      ["#ffffff", "#FFFFFF"],
    ]) {
      const normalized = normalizeConfig({
        preset,
        appearance: { baseColor: input },
      });
      assert.deepEqual(normalized, {
        ...plain,
        appearance: { baseColor: expected },
      });
      assert.deepEqual(Object.keys(normalized).at(-1), "appearance");
      assert.ok(Object.isFrozen(normalized.appearance));
      // Detached JSON round trip is stable and canonical.
      const json = JSON.parse(JSON.stringify(normalized));
      assert.deepEqual(normalizeConfig(json), normalized);
      assert.equal(
        JSON.stringify(normalizeConfig(json)),
        JSON.stringify(normalized),
      );
    }
  }
});

test("appearance config · rejects null, unknown keys, accessors and unsupported values", () => {
  const invalidColors = [
    null,
    "",
    "#fff",
    "#FFFFFFF",
    "#FFFFF",
    "FFFFFF",
    "#GGGGGG",
    "#12345g",
    " #FFFFFF",
    "#FFFFFF ",
    "#FFFFFF\n",
    "#FFFFF\n",
    "#ＦＦＦＦＦＦ",
    "#FF FF F",
    "red",
    "rgb(0,0,0)",
    "var(--x)",
    "#FFFFFFFF",
    "#0000ff80",
    0xffffff,
    true,
    {},
    ["#FFFFFF"],
    new String("#FFFFFF"),
  ];
  for (const preset of presets) {
    for (const baseColor of invalidColors)
      rejects(
        { preset, appearance: { baseColor } },
        "invalid-config",
        `${preset} ${String(baseColor)}`,
      );
    for (const appearance of [
      null,
      "#FFFFFF",
      ["#FFFFFF"],
      0,
      { baseColor: "#FFFFFF", opacity: 1 },
      { color: "#FFFFFF" },
      { material: {} },
      Object.create({ baseColor: "#FFFFFF" }),
      new (class Appearance {
        baseColor = "#FFFFFF";
      })(),
      Object.defineProperty({}, "baseColor", { value: "#FFFFFF" }),
    ])
      rejects({ preset, appearance }, "invalid-config", `${preset} record`);
    let called = false;
    rejects(
      {
        preset,
        appearance: {
          get baseColor() {
            called = true;
            return "#FFFFFF";
          },
        },
      },
      "invalid-config",
      "accessor",
    );
    let outer = false;
    rejects(
      {
        preset,
        get appearance() {
          outer = true;
          return {};
        },
      },
      "invalid-config",
      "outer accessor",
    );
    assert.equal(called || outer, false);
  }
  // A Proxy record is not inspected through its traps beyond descriptors.
  rejects(
    { preset: "orbit", appearance: { baseColor: "#FFFFFF", extra: undefined } },
    "invalid-config",
    "unknown key even when undefined",
  );
});

test("appearance config · legacy validation precedence is preserved", () => {
  const bad = { baseColor: "nope" };
  const cases = [
    // Unknown top-level key: the allowlist runs first.
    [
      { preset: "orbit", appearance: bad, extra: 1 },
      "invalid-config",
      /unknown field/,
    ],
    [
      { preset: "orbit", version: 2, appearance: bad },
      "unsupported-config",
      /version/,
    ],
    [{ preset: "spiral", appearance: bad }, "unsupported-config", /preset/i],
    [{ appearance: bad }, "invalid-config", /preset/],
    [
      { preset: "orbit", material: {}, appearance: bad },
      "unsupported-config",
      /Material/,
    ],
    [
      { preset: "block", camera: undefined, appearance: bad },
      "unsupported-config",
      /Block/,
    ],
    [
      { preset: "block", object: { loop: "repeat" }, appearance: bad },
      "unsupported-config",
      /gap/,
    ],
    [
      { preset: "orbit", playback: { speed: 9 }, appearance: bad },
      "invalid-config",
      /speed/,
    ],
    [
      { preset: "helix", object: { count: 99 }, appearance: bad },
      "invalid-config",
      /count/,
    ],
    [
      { preset: "wave", camera: { zoom: 2 }, appearance: bad },
      "invalid-config",
      /zoom/,
    ],
    [
      {
        preset: "orbit",
        camera: { motion: { type: "swing", loop: "repeat" } },
        appearance: bad,
      },
      "unsupported-config",
      /Swing/,
    ],
    // Only the appearance is invalid.
    [{ preset: "crystal", appearance: bad }, "invalid-config", /baseColor/],
  ];
  for (const [input, code, message] of cases)
    assert.throws(
      () => normalizeConfig(input),
      (error) =>
        error instanceof LoaderConfigError &&
        error.code === code &&
        message.test(error.message),
      JSON.stringify(input),
    );
  // Material stays unsupported even next to a valid appearance.
  rejects(
    {
      preset: "orbit",
      appearance: { baseColor: "#FFFFFF" },
      material: undefined,
    },
    "unsupported-config",
  );
});

// ---------------------------------------------------------------------------
// Lifecycle on the real runtime loader and Host.
const units = 2n ** 52n;
function advance(raw, elapsed, cycleUs, velocity) {
  const denominator = BigInt(cycleUs) * 1_000_000_000_000n;
  const modulus = denominator * units;
  const numerator = raw * denominator + BigInt(elapsed) * velocity * units;
  return (((numerator % modulus) + modulus) % modulus) / denominator;
}

/**
 * A runtime loader over fake binders for every preset family. `calls`
 * journals each actual binder call (track helper, evaluation, command,
 * pose) and each initialization; the fixture records surfaces and staging.
 */
function harness(config, { commands = false } = {}) {
  const f = fixture();
  const calls = [];
  const counted = (raw, elapsed, cycleUs, velocity) => {
    calls.push("advance");
    return advance(raw, elapsed, cycleUs, velocity);
  };
  const orbitFrame = (geometry) => ({
    status: "success",
    frame: Array.from({ length: geometry.count }, () => [0, 0, 0]),
  });
  const catalogFrame = (current) =>
    current.preset === "crystal"
      ? {
          status: "success",
          frame: {
            extent: 1,
            marks: [],
            facets: Array.from({ length: 12 }, (_, index) => ({
              index,
              vertices: [
                [0, 0],
                [0.5, 0],
                [0, 0.5],
              ],
            })),
          },
        }
      : {
          status: "success",
          frame: {
            extent: 1,
            facets: [],
            marks: Array.from({ length: current.object.count }, (_, index) => ({
              index,
              center: [0, 0, 0],
              radii: [0.1, 0.1],
            })),
          },
        };
  const interior = ({ start, target, durationUs, elapsedUs }) => ({
    orientation: target.orientation,
    zoom: start.zoom + ((target.zoom - start.zoom) * elapsedUs) / durationUs,
  });
  const commanded = (base) =>
    base.kind === "held"
      ? base.pose
      : base.elapsedUs >= base.durationUs
        ? base.target
        : base.elapsedUs === 0
          ? base.start
          : interior(base);
  const inputs = [];
  const backends = {
    async initializeBlock() {
      calls.push("initialize");
      return {
        evaluate(motion) {
          calls.push("evaluate");
          return { status: "success", pose: pose(motion.h) };
        },
        advance: counted,
      };
    },
    async initializeOrbit() {
      calls.push("initialize");
      return {
        evaluate(geometry) {
          calls.push("evaluate");
          return orbitFrame(geometry);
        },
        command(geometry, _sample, input) {
          calls.push("command");
          inputs.push(input.base);
          return { ...orbitFrame(geometry), pose: commanded(input.base) };
        },
        pose(base) {
          calls.push("pose");
          return { status: "success", pose: interior(base) };
        },
        advance: counted,
      };
    },
    async initializeCatalog() {
      calls.push("initialize");
      return {
        evaluate(current) {
          calls.push("evaluate");
          return catalogFrame(current);
        },
        command(current, _sample, input) {
          calls.push("command");
          inputs.push(input.base);
          return { ...catalogFrame(current), pose: commanded(input.base) };
        },
        pose(base) {
          calls.push("pose");
          return { status: "success", pose: interior(base) };
        },
        advance: counted,
      };
    },
  };
  const loader = runtimeLoader(
    normalizeConfig(config),
    f.platform,
    backends,
    0,
    () => {},
    undefined,
    commands,
  );
  return { ...f, loader, calls, inputs };
}

const suffix = /,\["#[0-9A-F]{6}"(,"#[0-9A-F]{6}")*\]\]$/;
const strip = (staging) => staging.replace(suffix, "]");
const rolesOf = (staging) => {
  const match = suffix.exec(staging);
  return match ? JSON.parse(match[0].slice(1, -1)) : undefined;
};

/** Running loaders for `config` (A, control) and `config` (B, candidate). */
async function pair(config, options) {
  const a = harness(config, options);
  const b = harness(config, options);
  for (const h of [a, b]) {
    h.loader.show();
    await settle();
    h.frame(0);
  }
  return [a, b];
}

const baseConfigs = {
  block: { preset: "block" },
  orbit: { preset: "orbit", object: { count: 4 } },
  helix: { preset: "helix", object: { count: 5 } },
  crystal: { preset: "crystal" },
  wave: { preset: "wave", object: { count: 4 } },
  particle: { preset: "particle", object: { count: 6 } },
};

test("F05 · color change and removal add no work relative to a matched configure", async () => {
  for (const preset of presets) {
    const config = baseConfigs[preset];
    const [a, b] = await pair(config);
    // Matched nonstructural configures at the same logical times.
    const steps = [
      [{ ...config }, { ...config, appearance: { baseColor: "#3366cc" } }],
      [{ ...config }, { ...config, appearance: { baseColor: "#3366CC" } }],
      [{ ...config }, { ...config, appearance: { baseColor: "#000000" } }],
      [{ ...config }, { ...config }],
      [{ ...config }, { ...config, appearance: { baseColor: "#ffffff" } }],
      [{ ...config }, { ...config, appearance: {} }],
    ];
    let now = 0;
    for (const [control, candidate] of steps) {
      now += 50;
      a.time(now);
      b.time(now);
      a.loader.configure(control);
      b.loader.configure(candidate);
      assert.equal(a.frames.size, b.frames.size, preset);
      // The redraw and every later frame until the next configure.
      for (const later of [10, 30]) {
        if (!a.frames.size) break;
        for (const h of [a, b]) h.frame(now + later);
        const color = candidate.appearance?.baseColor?.toUpperCase();
        const roles = rolesOf(b.commits.at(-1));
        assert.deepEqual(
          roles,
          color && oracle(preset, color),
          `${preset} ${color} +${later}`,
        );
        assert.equal(rolesOf(a.commits.at(-1)), undefined);
        // Identical geometry and staging apart from the role table.
        assert.equal(strip(b.commits.at(-1)), a.commits.at(-1), preset);
      }
      now += 30;
    }
    // Equal absolute and incremental counts: binder calls (including the
    // track helper), initialization, surfaces, frames, commits, clock reads.
    assert.deepEqual(b.calls, a.calls, preset);
    assert.equal(b.calls.filter((c) => c === "initialize").length, 1);
    assert.equal(b.surfaces.length, 1);
    assert.equal(b.surfaces.length, a.surfaces.length);
    assert.equal(b.commits.length, a.commits.length);
    assert.equal(b.clockReads.length, a.clockReads.length);
    assert.equal(b.loader.getState().status, "submitted");
    // Removal restores the exact default staging.
    assert.equal(b.commits.at(-1), a.commits.at(-1));
    for (const h of [a, b]) h.loader.destroy();
  }
});

test("F05 · paused, reduced, hidden and suspended activations", async () => {
  const config = baseConfigs.helix;
  const colored = { ...config, appearance: { baseColor: "#AA5500" } };

  // Paused: exactly one eligible redraw for either configure.
  const [a, b] = await pair(config);
  for (const h of [a, b]) {
    h.loader.pause();
    h.time(100);
  }
  a.loader.configure({ ...config });
  b.loader.configure(colored);
  for (const h of [a, b]) {
    h.frame(110);
    assert.equal(h.frames.size, 0, "no further paused frame");
  }
  assert.deepEqual(rolesOf(b.commits.at(-1)), oracle("helix", "#AA5500"));
  assert.deepEqual(b.calls, a.calls);
  assert.equal(strip(b.commits.at(-1)), a.commits.at(-1));
  b.loader.configure(config);
  b.frame(120);
  assert.equal(b.frames.size, 0);
  assert.equal(b.commits.at(-1), a.commits.at(-1));

  // Reduced motion: static, one redraw per configure.
  const [ra, rb] = await pair(config);
  for (const h of [ra, rb]) {
    h.notify({ preference: "reduce" });
    h.frame(5);
    assert.equal(h.frames.size, 0);
  }
  ra.loader.configure({ ...config });
  rb.loader.configure(colored);
  for (const h of [ra, rb]) {
    h.frame(10);
    assert.equal(h.frames.size, 0);
  }
  assert.deepEqual(rb.calls, ra.calls);
  assert.equal(strip(rb.commits.at(-1)), ra.commits.at(-1));

  // Suspended (invisible): no writes or frames until drawable.
  const [sa, sb] = await pair(config);
  for (const h of [sa, sb]) h.notify({ visible: false });
  const before = sb.commits.length;
  sa.loader.configure({ ...config });
  sb.loader.configure(colored);
  sb.loader.configure({ ...config, appearance: { baseColor: "#00AA55" } });
  sa.loader.configure({ ...config });
  assert.equal(sb.frames.size + sa.frames.size, 0);
  assert.equal(sb.commits.length, before);
  assert.equal(sb.loader.getState().status, "suspended");
  for (const h of [sa, sb]) {
    h.notify({ visible: true });
    h.frame(30);
  }
  assert.equal(sb.commits.length, before + 1);
  assert.deepEqual(rolesOf(sb.commits.at(-1)), oracle("helix", "#00AA55"));
  assert.deepEqual(sb.calls, sa.calls);

  // Zero size: likewise.
  sb.notify({ width: 0 });
  sb.loader.configure(config);
  assert.equal(sb.frames.size, 0);
  sb.notify({ width: 160 });
  sb.frame(40);
  assert.equal(rolesOf(sb.commits.at(-1)), undefined);

  // Hidden: no writes; the next show draws the configured color first.
  const h = harness(config);
  h.loader.configure(colored);
  assert.equal(h.surfaces.length + h.commits.length + h.frames.size, 0);
  assert.deepEqual(h.loader.getConfig().appearance, { baseColor: "#AA5500" });
  h.loader.show();
  await settle();
  h.frame(0);
  assert.deepEqual(rolesOf(h.commits[0]), oracle("helix", "#AA5500"));
  h.loader.hide();
  h.loader.configure(config);
  assert.equal(h.commits.length, 1);
  h.loader.show();
  await settle();
  h.frame(10);
  assert.equal(rolesOf(h.commits.at(-1)), undefined);
  for (const x of [a, b, ra, rb, sa, sb, h]) x.loader.destroy();
});

test("appearance lifecycle · reset keeps, invalid updates do not mutate, replacement repaints", async () => {
  const config = baseConfigs.wave;
  const colored = { ...config, appearance: { baseColor: "#123456" } };
  const h = harness(colored);
  h.loader.show();
  await settle();
  h.frame(0);
  assert.deepEqual(rolesOf(h.commits[0]), oracle("wave", "#123456"));
  h.time(50);
  h.loader.reset();
  h.frame(60);
  assert.deepEqual(rolesOf(h.commits.at(-1)), oracle("wave", "#123456"));

  // Invalid update: throws before any revision; nothing scheduled or changed.
  const config0 = h.loader.getConfig();
  const frames = h.frames.size;
  const reads = h.clockReads.length;
  for (const bad of [
    { ...config, appearance: { baseColor: "#12345" } },
    { ...config, appearance: null },
    { ...config, appearance: { baseColor: "#123456", alpha: 1 } },
  ])
    assert.throws(() => h.loader.configure(bad), { code: "invalid-config" });
  assert.deepEqual(h.loader.getConfig(), config0);
  assert.equal(h.frames.size, frames);
  assert.equal(h.clockReads.length, reads);

  // A structural replacement (count) with a new color: new surface and
  // initialization, painted from its first frame.
  const surfaces = h.surfaces.length;
  h.loader.configure({
    preset: "wave",
    object: { count: 7 },
    appearance: { baseColor: "#FEDCBA" },
  });
  await settle();
  h.frame(100);
  assert.equal(h.surfaces.length, surfaces + 1);
  assert.deepEqual(rolesOf(h.commits.at(-1)), oracle("wave", "#FEDCBA"));

  // A preset replacement derives the new preset's roles.
  h.loader.configure({
    preset: "crystal",
    appearance: { baseColor: "#FEDCBA" },
  });
  await settle();
  h.frame(200);
  assert.deepEqual(rolesOf(h.commits.at(-1)), oracle("crystal", "#FEDCBA"));
  h.loader.destroy();
});

test("appearance lifecycle · a stale generation never repaints a newer surface", async () => {
  const config = baseConfigs.particle;
  // Every frame callback stays reachable after cancellation.
  const h = harness(config);
  const wakes = [];
  const loader = runtimeLoader(
    normalizeConfig(config),
    {
      ...h.platform,
      frame(deliver) {
        wakes.push(deliver);
        return h.platform.frame(deliver);
      },
    },
    {
      async initializeCatalog() {
        return {
          evaluate: (current) => ({
            status: "success",
            frame: {
              extent: 1,
              facets: [],
              marks: Array.from(
                { length: current.object.count },
                (_, index) => ({
                  index,
                  center: [0, 0, 0],
                  radii: [0.1, 0.1],
                }),
              ),
            },
          }),
          advance,
        };
      },
    },
  );
  loader.show();
  await settle();
  h.frame(0);
  h.time(10);
  loader.configure({ ...config, appearance: { baseColor: "#C0FFEE" } });
  const stale = wakes.at(-1);
  loader.hide();
  const commits = h.commits.length;
  stale(1);
  assert.equal(h.commits.length, commits, "retired wake does not publish");
  loader.configure({ ...config, appearance: { baseColor: "#BADA55" } });
  loader.show();
  await settle();
  stale(2);
  assert.equal(h.commits.length, commits);
  h.frame(20);
  assert.deepEqual(rolesOf(h.commits.at(-1)), oracle("particle", "#BADA55"));
  assert.equal(h.surfaces.at(-1).attached, true);
  assert.equal(h.surfaces[0].attached, false);
  loader.destroy();
});

test("appearance lifecycle · color edits keep a running camera transition and its deadline", async () => {
  for (const preset of ["orbit", "helix"]) {
    const config = { ...baseConfigs[preset], camera: { zoom: 0.5 } };
    const [a, b] = await pair(config, { commands: true });
    const target = { orientation: [1, 0, 0, 0], zoom: 1 };
    for (const h of [a, b]) {
      h.time(100);
      assert.equal(
        h.loader.transitionCamera({ target, durationMs: 600 }),
        true,
      );
      h.frame(150);
    }
    // Color-only edits, fresh equal configs and a removal mid-flight.
    const edits = [
      { ...config, appearance: { baseColor: "#FF0000" } },
      { ...config, appearance: { baseColor: "#FF0000" } },
      {
        ...config,
        camera: { ...config.camera },
        appearance: { baseColor: "#00ff00" },
      },
      { ...config },
    ];
    let now = 150;
    for (const edit of edits) {
      now += 100;
      for (const h of [a, b]) h.time(now);
      a.loader.configure({ ...config, camera: { ...config.camera } });
      b.loader.configure(edit);
      assert.deepEqual(b.loader.getCameraPose(), a.loader.getCameraPose());
      for (const h of [a, b]) h.frame(now + 10);
    }
    // Later shared ticks, the original deadline (100 + 600) and after it.
    for (const tick of [690, 700, 800]) {
      for (const h of [a, b]) h.time(tick);
      assert.deepEqual(
        b.loader.getCameraPose(),
        a.loader.getCameraPose(),
        `${tick}`,
      );
      if (a.frames.size) for (const h of [a, b]) h.frame(tick);
    }
    assert.deepEqual(b.loader.getCameraPose(), target);
    assert.deepEqual(b.inputs, a.inputs);
    // One segment throughout: the original origin tick and duration.
    const segments = b.inputs.filter((base) => base.kind === "segment");
    assert.ok(segments.length >= 5);
    assert.ok(
      segments.every((s) => s.t0 === 100_000 && s.durationUs === 600_000),
    );
    assert.deepEqual(b.calls, a.calls);
    assert.equal(b.commits.length, a.commits.length);
    for (let index = 0; index < b.commits.length; index++)
      assert.equal(strip(b.commits[index]), a.commits[index]);
    // The terminal hold adds the same work (none beyond the running object
    // motion's own wake) with and without the color edits.
    for (const h of [a, b]) h.time(900);
    const pending = [a.frames.size, b.frames.size];
    assert.deepEqual(a.loader.holdCamera(), target);
    assert.deepEqual(b.loader.holdCamera(), target);
    assert.deepEqual([a.frames.size, b.frames.size], pending);
    assert.equal(b.commits.length, a.commits.length);
    // A changed base is the positive control: it cancels the transition.
    for (const h of [a, b]) h.time(1000);
    b.loader.configure({ ...config, camera: { zoom: 0.75 } });
    assert.equal(b.loader.getCameraPose().zoom, 0.75);
    for (const h of [a, b]) h.loader.destroy();
  }
});

test("appearance lifecycle · a still preset keeps its quiet terminal hold after a color edit", async () => {
  const config = { preset: "wave", object: { count: 3, amplitude: 0 } };
  const h = harness(config, { commands: true });
  h.loader.show();
  await settle();
  h.frame(0);
  assert.equal(h.frames.size, 0, "still preset is idle");
  const target = { orientation: [1, 0, 0, 0], zoom: 0.5 };
  h.time(10);
  h.loader.transitionCamera({ target, durationMs: 100 });
  h.frame(50);
  h.time(60);
  h.loader.configure({ ...config, appearance: { baseColor: "#224466" } });
  h.frame(70);
  h.frame(110); // the terminal frame at the original deadline
  assert.equal(h.frames.size, 0);
  assert.deepEqual(rolesOf(h.commits.at(-1)), oracle("wave", "#224466"));
  const commits = h.commits.length;
  const calls = h.calls.length;
  h.time(500);
  assert.deepEqual(h.loader.holdCamera(), target);
  assert.equal(h.frames.size, 0, "presented terminal hold is quiet");
  assert.equal(h.commits.length, commits);
  assert.equal(h.calls.length, calls);
  // A color edit while still: exactly one redraw, then idle again.
  h.loader.configure(config);
  h.frame(510);
  assert.equal(h.frames.size, 0);
  assert.equal(rolesOf(h.commits.at(-1)), undefined);
  assert.deepEqual(h.loader.getCameraPose(), target);
  h.loader.destroy();
});

test("appearance schema · the published schema leaf agrees with the runtime", async () => {
  const { readFile } = await import("node:fs/promises");
  const schema = JSON.parse(
    await readFile(
      new URL("../../loadometry/schema/config.schema.json", import.meta.url),
      "utf8",
    ),
  );
  assert.deepEqual(schema.properties.appearance, {
    $ref: "#/$defs/appearance",
  });
  const leaf = schema.$defs.appearance;
  assert.equal(leaf.type, "object");
  assert.equal(leaf.additionalProperties, false);
  assert.deepEqual(Object.keys(leaf.properties), ["baseColor"]);
  assert.equal(leaf.required, undefined);
  const { minLength, maxLength, pattern } = leaf.properties.baseColor;
  const regex = new RegExp(pattern, "u");
  const schemaAccepts = (value) =>
    typeof value === "string" &&
    [...value].length >= minLength &&
    [...value].length <= maxLength &&
    regex.test(value);
  const runtimeAccepts = (value) => {
    try {
      normalizeConfig({ preset: "orbit", appearance: { baseColor: value } });
      return true;
    } catch {
      return false;
    }
  };
  const vectors = [
    "#000000",
    "#ffffff",
    "#AbCdEf",
    "#12345",
    "#1234567",
    "#12345\n",
    "#123456\n",
    "\n#123456",
    "#12345G",
    "123456#",
    "#ＦＦＦＦＦＦ",
    "",
  ];
  for (let c = 0; c < 128; c++) vectors.push(`#12345${String.fromCharCode(c)}`);
  for (const value of vectors)
    assert.equal(
      schemaAccepts(value),
      runtimeAccepts(value),
      JSON.stringify(value),
    );
  // Runtime-only rejections that JSON Schema cannot express or that JSON
  // cannot carry are documented: null is rejected by both (type string).
  assert.equal(schemaAccepts(null), false);
  assert.equal(runtimeAccepts(null), false);
});
