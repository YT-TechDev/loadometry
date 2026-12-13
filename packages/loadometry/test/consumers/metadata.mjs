import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { capabilities, checkDocuments } from "../../capabilities.mjs";
import { presets } from "../common.mjs";

// Ajv is a pinned scratch consumer tool only. No schema mutation or coercion.
export async function metadata(dir) {
  const require = createRequire(join(dir, "package.json"));
  const Ajv = require("ajv/dist/2020");
  const { normalizeConfig } = await import(pathToFileURL(require.resolve("loadometry")));
  const { version } = require("loadometry/package.json");
  const read = (file) => readFile(join(dir, "node_modules/loadometry", file), "utf8");
  const guide = await read("LOADOMETRY-AGENTS.md");
  const json = await read("docs/capabilities.json");
  const schema = JSON.parse(await read("schema/config.schema.json"));
  const validate = new Ajv({ strict: true }).compile(schema);
  const index = JSON.parse(json);
  const expected = capabilities(version, schema, normalizeConfig);
  function verify(text, agent = guide) {
    checkDocuments(version, agent, text);
    assert.equal(text, expected, "capability drift");
  }
  verify(json);
  assert.deepEqual(Object.keys(index.presets), presets);
  assert.deepEqual(index.configVersions, [1]);
  assert.equal(index.formatVersion, 1);

  for (const ref of [
    ...index.runtime.refs,
    ...Object.values(index.restrictions).map((r) => r.ref),
  ]) {
    const [file, anchor] = ref.split("#");
    const doc = await read(`docs/${file}`);
    const headings = [...doc.matchAll(/^#+ (.+)$/gm)].map(([, title]) =>
      title.toLowerCase().replaceAll(" ", "-"),
    );
    assert.ok(headings.includes(anchor), ref);
  }

  const examples = [];
  for (const preset of presets) {
    const item = index.presets[preset];
    assert.equal(item.camera, preset !== "block");
    assert.equal(item.appearance, true);
    const ids = ["plain-data", "no-material"];
    if (preset === "block") ids.push("block-camera", "block-repeat");
    else ids.push("camera-path");
    if (preset === "orbit") ids.push("orbit-spacing");
    assert.deepEqual(item.restrictions, ids);
    for (const id of ids) assert.ok(index.restrictions[id].ref);
    assert.deepEqual(item.defaults, normalizeConfig({ preset }));
    assert.deepEqual(item.object.keys.toSorted(), Object.keys(item.defaults.object).sort());
    assert.ok(validate(item.defaults), JSON.stringify(validate.errors));
    assert.deepEqual(normalizeConfig(item.defaults), item.defaults);
    assert.deepEqual(
      normalizeConfig({ preset, appearance: { baseColor: undefined } }),
      item.defaults,
    );
    examples.push(item.defaults);
  }

  // Shared JSON vectors. Bounds and some path combinations are wider in TS.
  const orbit = { preset: "orbit" };
  const spacing = { ...orbit, object: { count: 32 } };
  assert.ok(validate(spacing));
  assert.throws(() => normalizeConfig(spacing), { code: "invalid-config" });
  const rejected = [
    { preset: "block", camera: {} },
    { ...orbit, material: {} },
    ...[{ type: "swing" }, { type: "orbit", axis: [1, 0, 0], angleDeg: 90 }].map((motion) => ({
      ...orbit,
      camera: { motion: { ...motion, loop: "repeat" } },
    })),
  ];
  for (const config of rejected) {
    assert.equal(validate(config), false);
    assert.throws(() => normalizeConfig(config), { code: "unsupported-config" });
  }
  for (const config of [
    { preset: "block", camera: undefined },
    { ...orbit, material: undefined },
  ])
    assert.throws(() => normalizeConfig(config), { code: "unsupported-config" });

  // Compile the actual packed literals, including the guide, in both modes.
  const snippet = guide.split("```ts file=camera-takeover.ts\n")[1].split("\n```")[0];
  await writeFile(
    join(dir, "types/installed.ts"),
    [
      snippet,
      'import type { MotionConfig, NormalizedMotionConfig } from "loadometry";',
      `const defaults: NormalizedMotionConfig[] = ${JSON.stringify(examples)};`,
      "const roundTrip: MotionConfig[] = defaults;",
      `const runtimeOnly: MotionConfig[] = ${JSON.stringify([spacing, ...rejected.slice(2)])};`,
      ...rejected
        .slice(0, 2)
        .map(
          (config, i) =>
            `// @ts-expect-error prohibited key\nconst invalid${i}: MotionConfig = ${JSON.stringify(config)};`,
        ),
    ].join("\n"),
  );

  assert.throws(() => verify(json, guide.replace(version, "0.1.0")), /guide version/);
  assert.throws(() => verify(json.replace(version, "0.1.0")), /capability version/);
  for (const mutate of [
    (p) => {
      p.wave.defaults.object.count++;
    },
    (p) => {
      p.block.camera = true;
    },
    (p) => {
      p.orbit.restrictions.pop();
    },
    (p) => {
      p.orbit.restrictions.push("obsolete");
    },
  ]) {
    const copy = structuredClone(index);
    mutate(copy.presets);
    assert.throws(() => verify(JSON.stringify(copy) + "\n"), /capability drift/);
  }
  assert.throws(() => verify(json + "\n"), /noncanonical/);
  assert.throws(
    () => verify(JSON.stringify({ ...index, buildPath: dir }) + "\n"),
    /capability drift/,
  );
  assert.throws(() => verify(json.padEnd(8193)), /8192/);
  return { version, bytes: Buffer.byteLength(json), presets };
}
