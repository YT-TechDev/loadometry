import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const probe = "globalThis.loadometryProbe";
const time = `${probe}.time()`;
const stamp = (name) => `${probe}.mark("${name}")`;
const stage = (name, start) => `${probe}.stage("${name}", ${start})`;
const change = (name, count) => `${probe}.change("${name}", ${count})`;

function replace(source, pairs, path) {
  for (const [anchor, replacement] of pairs) {
    assert.equal(
      source.split(anchor).length,
      2,
      `Measurement anchor: ${path}: ${anchor}`,
    );
    source = source.replace(anchor, () => replacement);
  }
  return source;
}

function host(mode) {
  const anchors = [
    [
      "g.requestedAt = start;",
      `g.requestedAt = start; ${probe}.mark("deadline", end);`,
    ],
    ["void this.#acquire(g);", `${stamp("delayGate")}; void this.#acquire(g);`],
    [
      "const pose = ownPose(result.pose, this.#motion, sample);",
      `const pose = ownPose(result.pose, this.#motion, sample);
       if (!g.submitted) ${stamp("validPose")};`,
    ],
    [
      "owned.publish(staging);",
      `owned.publish(staging); if (!g.submitted) ${stamp("svgSubmission")};`,
    ],
  ];
  if (mode === "cost") {
    anchors.push(
      [
        "const now = this.#now(platform);\n      const ticks = g.timeline.tick(now);",
        `const clockStart = ${time};
         const now = this.#now(platform);\n      const ticks = g.timeline.tick(now);`,
      ],
      [
        "const result = session.evaluate(this.#motion, sample);",
        `${stage("clock", "clockStart")};
         const evaluationStart = ${time};
         const result = session.evaluate(this.#motion, sample);
         ${stage("evaluatorInclusive", "evaluationStart")};
         const admissionStart = ${time};`,
      ],
      [
        'if (!g.submitted) globalThis.loadometryProbe.mark("validPose");',
        `${stage("hostPoseCopy", "admissionStart")};
         if (!g.submitted) ${stamp("validPose")};`,
      ],
      [
        "const staging = session.prepare(pose, context, sample);",
        `const geometryStart = ${time};
         const staging = session.prepare(pose, context, sample);
         ${stage("geometry", "geometryStart")};`,
      ],
      ['stage = "stage";', `stage = "stage"; const stageStart = ${time};`],
      [
        "          : undefined;\n        try {",
        `          : undefined; ${stage("svgStage", "stageStart")};\n        try {`,
      ],
      ['stage = "publish";', `stage = "publish"; const submitStart = ${time};`],
      [
        "owned.publish(staging); if (!g.submitted)",
        `owned.publish(staging); ${stage("svgSubmission", "submitStart")}; if (!g.submitted)`,
      ],
      [
        'this.#arm(g, "frame", (callback) => platform.frame(callback));',
        `const armStart = ${time};
         this.#arm(g, "frame", (callback) => platform.frame(callback));
         ${stage("frameArm", "armStart")};`,
      ],
    );
  }
  if (mode === "ownership") {
    anchors.push([
      "const session = await this.initialize(g.ledger, signal(controller));",
      `${change("pendingInitializations", 1)};
       const session = await this.initialize(g.ledger, signal(controller)).finally(() => {
         ${change("pendingInitializations", -1)};
       });`,
    ]);
  }
  return anchors;
}

function native(mode) {
  if (mode === "cost") {
    return [
      [
        "const callback = () => {",
        "const callback = (timestamp?: number) => {",
      ],
      [
        "if (current()) deliver();",
        `if (current() && kind === "frame") {
           const start = ${time};
           deliver();
           ${probe}.callback(timestamp, start);
         } else if (current() && kind === "timer") deliver();`,
      ],
    ];
  }
  if (mode !== "ownership") return [];
  return [
    [
      "if (current()) deliver();",
      `${probe}.change(kind, -1); if (current()) deliver();`,
    ],
    [
      "    return () => {\n      if (!pending) return;\n      pending = false;",
      `    ${probe}.change(kind, 1);
        return () => {
          if (!pending) return;
          pending = false;
          ${probe}.change(kind, -1);`,
    ],
    [
      '      return () =>\n        removeListener(document, "visibilitychange", listener, false);',
      `${change("documentListeners", 1)};
       return () => {
         removeListener(document, "visibilitychange", listener, false);
         ${change("documentListeners", -1)};
       };`,
    ],
    [
      '      return () => removeListener(media, "change", listener, false);',
      `${change("mediaListeners", 1)};
       return () => {
         removeListener(media, "change", listener, false);
         ${change("mediaListeners", -1)};
       };`,
    ],
    [
      "return () => disconnect(observer);",
      `${change("resizeObservers", 1)};
       return () => { disconnect(observer); ${change("resizeObservers", -1)}; };`,
    ],
    [
      "add(instances, destroy);",
      `add(instances, destroy); ${change("hosts", 1)};`,
    ],
    [
      "remove(instances, destroy);",
      `remove(instances, destroy); ${change("hosts", -1)};`,
    ],
  ];
}

const surfaces = [
  [
    "let pending: ReturnType<typeof decode> | undefined;",
    `${change("svgAllocations", 1)}; let pending: ReturnType<typeof decode> | undefined;`,
  ],
  [
    "      drawing = undefined;",
    `      if (drawing) ${change("svgAllocations", -1)}; drawing = undefined;`,
  ],
];

const wasm = [
  ["? wasm.phase(phase, h, g, easing)", "? evaluatePhase(phase, h, g, easing)"],
  [
    "  const run = (motion: Motion, sample: PoseSample): number => {",
    `  const evaluatePhase = (p: number, h: number, g: number, easing: number) => {
          const start = ${time};
          const status = wasm.phase(p, h, g, easing);
          ${stage("wasmCall", "start")};
          return status;
        };
        const run = (motion: Motion, sample: PoseSample): number => {`,
  ],
  [
    "return wasm.timed(BigInt(ticks), BigInt(duration), h, g, easing);",
    `const t = BigInt(ticks);
     const d = BigInt(duration);
     const start = ${time};
     const status = wasm.timed(t, d, h, g, easing);
     ${stage("wasmCall", "start")};
     return status;`,
  ],
  [
    "const readPose = (): Pose => {",
    `const readPose = (): Pose => { const start = ${time};`,
  ],
  [
    "    return pose;",
    `    ${stage("bindingPoseCopy", "start")}; return pose;`,
  ],
];

const bootstrap = (mode) => [
  [
    'import { bootstrap, enrolled } from "../../src/browser-native.js";',
    `import { bootstrap, enrolled } from "../../src/browser-native.js";
     import { installProbe } from "./performance/probe.mjs";`,
  ],
  [
    "const { current, revoke, whenParsed } = enrolled(identity);",
    `const { current, revoke, whenParsed } = enrolled(identity);
     const probe = installProbe("${mode}");
     probe.mark("enrolled");`,
  ],
  [
    "mount: (slot: HTMLElement, motion: Motion, evaluate: Evaluate) =>\n    svgPrototype(identity, slot, motion, evaluate),",
    "mount: (slot: HTMLElement, motion: Motion, evaluate: Evaluate, delay: number) =>\n    svgPrototype(identity, slot, motion, evaluate, delay),",
  ],
  ['"/dist/test/browser/svg-demo.js"', '"/performance-app.js"'],
  [
    "  void import(demo).then(({ run }) => {",
    `  probe.mark("appJsStart");
     void import(demo).then(({ run }) => {
       probe.mark("appJsEnd");`,
  ],
  [
    "    if (current()) run(integration);",
    "    if (current()) run(integration).catch((error) => { console.error(error); document.documentElement.dataset.failure = String(error); });",
  ],
];

export async function buildMeasurement(mode, evaluator = false) {
  const sources = evaluator
    ? { "wasm.ts": wasm }
    : {
        "svg-bootstrap.ts": bootstrap(mode),
        "host.ts": host(mode),
        "browser-native.ts": native(mode),
        "svg-surface.ts": mode === "ownership" ? surfaces : [],
      };
  const result = await build({
    absWorkingDir: root,
    entryPoints: [
      evaluator ? "experiments/wasm.ts" : "test/browser/svg-bootstrap.ts",
    ],
    bundle: true,
    format: evaluator ? "esm" : "iife",
    platform: "browser",
    target: "es2022",
    legalComments: "none",
    write: false,
    plugins: [
      {
        name: "q22-observation",
        setup(builder) {
          builder.onLoad(
            {
              filter:
                /(?:svg-bootstrap|host|browser-native|svg-surface|wasm)\.ts$/,
            },
            async ({ path }) => {
              const pairs = sources[path.split(/[\\/]/).at(-1)];
              if (pairs?.length) {
                return {
                  loader: "ts",
                  contents: replace(await readFile(path, "utf8"), pairs, path),
                };
              }
            },
          );
        },
      },
    ],
  });
  return result.outputFiles[0].text;
}
