// Builds the D4 measurement bootstraps from the unmodified Web sources.
// The probe variant applies exact, single-occurrence anchor insertions in
// memory (the pattern of packages/web/test/browser/performance/instrument.mjs).
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL("./", import.meta.url));
export const root = fileURLToPath(new URL("../../../", import.meta.url));
export const out = `${root}target/renderer-d4/`;
const require = createRequire(`${root}packages/web/package.json`);
const { build } = require("esbuild");
const probe = `${here}probe.ts`;

const anchors = {
  "host.ts": [
    [
      "    this.#attempt = attempt;\n    let category",
      "    this.#attempt = attempt; const __t0 = probe.t();\n    let category",
    ],
    [
      "const result = session.evaluate(sample);",
      'const __te = probe.t(); const result = session.evaluate(sample); probe.add("evaluate", __te);',
    ],
    [
      "const frame = session.admit(result, sample);",
      'const __ta = probe.t(); const frame = session.admit(result, sample); probe.add("admit", __ta);',
    ],
    [
      "const staging = session.prepare(frame, context, sample);",
      'const __tr = probe.t(); const staging = session.prepare(frame, context, sample); probe.add("prepare", __tr);',
    ],
    [
      "        const discard = descriptor(owned, \"stage\")",
      "        const __ts = probe.t(); const discard = descriptor(owned, \"stage\")",
    ],
    [
      "          : undefined;\n        try {",
      '          : undefined; probe.add("stage", __ts);\n        try {',
    ],
    [
      "          owned.publish(staging);",
      '          const __tp = probe.t(); owned.publish(staging); probe.add("publish", __tp);',
    ],
    [
      "    } finally {\n      this.#attempt = undefined;",
      "    } finally { probe.callback(__t0);\n      this.#attempt = undefined;",
    ],
  ],
  "runtime-wasm.ts": [
    [
      "    let status: number;\n",
      "    let status: number; const __tw = probe.t();\n",
    ],
    [
      "    if (status !== 0) return { status: \"failure\", category: failure(status) };\n\n    const view = viewOutput(8 * 40);",
      "    probe.add(\"wasm\", __tw); if (status !== 0) return { status: \"failure\", category: failure(status) };\n\n    const view = viewOutput(8 * 40);",
    ],
    [
      "    const status =\n      sample.kind !== \"composed\" && !view",
      "    const __tw = probe.t(); const status =\n      sample.kind !== \"composed\" && !view",
    ],
    [
      "    if (status !== 0) return { status: \"failure\", category: failure(status) };\n\n    const buffer = viewOutput(count * 24);",
      "    probe.add(\"wasm\", __tw); if (status !== 0) return { status: \"failure\", category: failure(status) };\n\n    const buffer = viewOutput(count * 24);",
    ],
    [
      "    const status = composed(\n      wire[0],",
      "    const __tw = probe.t(); const status = composed(\n      wire[0],",
    ],
    [
      "    if (status !== 0) return { status: \"failure\", category: failure(status) };\n\n    const crystal = config.preset === \"crystal\";",
      "    probe.add(\"wasm\", __tw); if (status !== 0) return { status: \"failure\", category: failure(status) };\n\n    const crystal = config.preset === \"crystal\";",
    ],
  ],
  "browser-loader.ts": [
    [
      "          const module = await compileWasm(",
      "          const __ti = probe.t(); const module = await compileWasm(",
    ],
    [
      "          const instance = new Instance(module);",
      '          probe.event("compile", __ti); const __tn = probe.t(); const instance = new Instance(module); probe.event("instantiate", __tn);',
    ],
    [
      "            value.advance(raw, elapsed, cycleUs, velocity),",
      '            (() => { const __tt = probe.t(); try { return value.advance(raw, elapsed, cycleUs, velocity); } finally { probe.add("track", __tt); } })(),',
    ],
  ],
};

// Candidate patches, applied in memory to exact single-occurrence anchors.
const candidates = {
  // Research-only Canvas 2D presentation for the four D3 catalog presets.
  canvas: {
    "catalog.ts": [
      ["let staging = `[${half}`;", "let staging = `[${half},${width},${height}`;"],
    ],
    "loader.ts": [
      [
        'import { catalogSurface } from "./catalog-surface.js";',
        `import { catalogSurface } from ${JSON.stringify(`${here}canvas-surface.ts`)};`,
      ],
    ],
  },
  // One in-flight or completed compilation per factory; each activation still
  // owns its Instance, linear memory and abort check. Failures are not cached.
  modshare: {
    "browser-loader.ts": [
      [
        "  enrolled(enrollment);\n  const initialize =",
        "  enrolled(enrollment);\n  let shared: Promise<WebAssembly.Module> | undefined;\n  const initialize =",
      ],
      [
        `const module = await compileWasm(
            fetchResource(globalThis, wasmUrl, {
              __proto__: null,
              signal,
            } as RequestInit),
          );`,
        `if (!shared) {
            const pending = compileWasm(
              fetchResource(globalThis, wasmUrl, {
                __proto__: null,
              } as RequestInit),
            );
            shared = pending;
            pending.then(undefined, () => {
              if (shared === pending) shared = undefined;
            });
          }
          const module = await shared;`,
      ],
    ],
  },
  // Skip SVG attribute writes whose string value is unchanged on that node.
  attrcache: {
    "catalog-surface.ts": [
      [
        "  let withdrawalFailure: unknown;\n",
        `  let withdrawalFailure: unknown;
  const written: string[] = [];
  const put = (slotIndex: number, node: Element, name: string, value: string) => {
    if (written[slotIndex] === value) return;
    dom.attr(node, name, value);
    written[slotIndex] = value;
  };
`,
      ],
      ['dom.attr(node, "fill", palette[tone]);', 'put(i * 5, node, "fill", palette[tone]);'],
      ["dom.attr(\n              node,\n              \"d\",", "put(\n              i * 5 + 1,\n              node,\n              \"d\","],
      ['dom.attr(node, "cx", `${p[1]}`);', 'put(i * 5 + 1, node, "cx", `${p[1]}`);'],
      ['dom.attr(node, "cy", `${p[2]}`);', 'put(i * 5 + 2, node, "cy", `${p[2]}`);'],
      ['dom.attr(node, "rx", `${p[3]}`);', 'put(i * 5 + 3, node, "rx", `${p[3]}`);'],
      ['dom.attr(node, "ry", `${p[4]}`);', 'put(i * 5 + 4, node, "ry", `${p[4]}`);'],
      [
        'for (let i = length; i < capacity; i++) dom.attr(nodes[i], "d", "");',
        'for (let i = length; i < capacity; i++) put(i * 5 + 1, nodes[i], "d", "");',
      ],
    ],
  },
};

function patcher(names) {
  return {
    name: "d4-patch",
    setup(context) {
      context.onLoad({ filter: /packages\/web\/src\/[^/]+\.ts$/ }, async (args) => {
        const file = args.path.split("/").pop();
        let source = await readFile(args.path, "utf8");
        let probed = false;
        for (const name of names) {
          const pairs = name === "probe" ? anchors[file] : candidates[name]?.[file];
          if (!pairs) continue;
          probed ||= name === "probe";
          for (const [anchor, replacement] of pairs) {
            assert.equal(source.split(anchor).length, 2, `${name} ${file}: ${anchor}`);
            source = source.replace(anchor, () => replacement);
          }
        }
        if (probed) source = `import { probe } from ${JSON.stringify(probe)};\n${source}`;
        return { contents: source, loader: "ts" };
      });
    },
  };
}

export async function buildAll() {
  await mkdir(out, { recursive: true });
  const common = {
    bundle: true,
    format: "iife",
    platform: "browser",
    target: "es2022",
    legalComments: "none",
    write: false,
    metafile: true,
  };
  const results = {};
  const variants = {
    // Byte-for-byte the same bundling options as the private runtime fixture.
    plain: { entryPoints: [`${here}bootstrap.ts`] },
    // Footprint estimate only; no minified artifact is shipped or adopted.
    minified: { entryPoints: [`${here}bootstrap.ts`], minify: true },
  };
  for (const candidate of ["", "canvas", "attrcache", "modshare"]) {
    const prefix = candidate ? `${candidate}-` : "";
    if (candidate)
      variants[candidate] = { entryPoints: [`${here}bootstrap.ts`], plugins: [patcher([candidate])] };
    variants[`${prefix}probe`] = {
      entryPoints: [`${here}bootstrap-probe.ts`],
      plugins: [patcher(["probe", candidate].filter(Boolean))],
    };
  }
  variants["canvas-minified"] = {
    entryPoints: [`${here}bootstrap.ts`],
    minify: true,
    plugins: [patcher(["canvas"])],
  };
  for (const [name, options] of Object.entries(variants)) {
    const result = await build({ ...common, ...options });
    const [file] = result.outputFiles;
    assert.ok(!file.text.toLowerCase().includes("</script"));
    await writeFile(`${out}${name}.js`, file.contents);
    await writeFile(`${out}${name}.meta.json`, JSON.stringify(result.metafile));
    results[name] = file.contents.length;
  }
  return results;
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  console.log(JSON.stringify(await buildAll()));
