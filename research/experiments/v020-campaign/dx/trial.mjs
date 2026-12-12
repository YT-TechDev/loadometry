import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, copyFile, rm, symlink, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { performance } from "node:perf_hooks";
import { checkTarball } from "../../../../packages/loadometry/check.mjs";
import { capabilities, compactIndex, fields } from "./capabilities.mjs";
import { validateText } from "./validation.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../../../..");
const tools = createRequire(join(resolve(process.env.DX_TOOLS ?? "."), "package.json"));
const archive = resolve(process.argv[2] ?? "loadometry-0.1.1.tgz");
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const digest = hash(await readFile(archive));
assert.equal(digest, "9a4a605dc7a46a36c1a8a85e95c4faf54633563ec7659bd0089911d37daf1840");
await checkTarball(archive, { publication: true, version: "0.1.1" });
const temp = await mkdtemp(join(tmpdir(), "loadometry-dx-fixture-"));
try {
  execFileSync("tar", ["-xzf", archive, "-C", temp]);
  const pkgDir = join(temp, "package");
  const read = (path) => readFile(join(pkgDir, path), "utf8");
  const schema = JSON.parse(await read("schema/config.schema.json"));
  const pkg = JSON.parse(await read("package.json"));
  const entry = join(pkgDir, pkg.exports["."].default);
  const declarations = join(pkgDir, pkg.exports["."].types);
  const packedGuide = await read("LOADOMETRY-AGENTS.md");
  const workGuide = await readFile(join(root, "packages/loadometry/LOADOMETRY-AGENTS.md"), "utf8");
  const packedRuntime = await import(pathToFileURL(entry));
  const { normalizeConfig: normalize, LoaderError } = packedRuntime;
  assert.deepEqual(Object.keys(packedRuntime), ["LoaderError", "createLoader", "normalizeConfig"]);
  const baselineManifest = JSON.parse(await readFile(join(root, "packages/loadometry/package.json"), "utf8"));
  const baselineSHA = "2d78604584c451296585006f879f090f547724d1";
  const baselineTree = execFileSync("git", ["rev-parse", baselineSHA + "^{tree}"], { cwd: root, encoding: "utf8" }).trim();
  assert.equal(baselineTree, "ff2708639b6a135ff862036c24136675179b2d90");
  execFileSync("git", ["diff", "--exit-code", baselineSHA, "--", "packages", "examples/playground"], { cwd: root });
  assert.equal(baselineManifest.version, pkg.version);
  assert.deepEqual(schema, JSON.parse(await readFile(join(root, "packages/loadometry/schema/config.schema.json"), "utf8")));
  assert.equal(await read(pkg.exports["."].types), await readFile(join(root, "packages/web/src/public/declarations.d.ts"), "utf8"));
  assert.equal(packedGuide, workGuide);
  const guideVersion = packedGuide.match(/`loadometry` \*\*(\d+\.\d+\.\d+)\*\*/)?.[1];
  assert.equal(guideVersion, "0.1.0");
  assert.notEqual(guideVersion, pkg.version);

  const { default: Ajv2020 } = tools("ajv/dist/2020.js");
  const schemaValid = new Ajv2020({ strict: false, allErrors: true, coerceTypes: false, useDefaults: false }).compile(schema);
  const result = { baselineSHA, baselineTree, node: process.version, package: pkg.version, config: 1, tarballSHA256: digest, packedEsmSHA256: hash(await readFile(entry)), packedTypesSHA256: hash(await readFile(declarations)), packedSchemaSHA256: hash(await read("schema/config.schema.json")), packedGuideSHA256: hash(packedGuide), guideClaims: guideVersion, exactSchemaDeclarationsAndGuideMatchBaseline: true, fixtures: [] };
  const project = capabilities(schema, normalize, pkg.version);
  assert.equal(Object.keys(project.presets).length, 6);
  assert.equal(project.cameraMotions.length, 9);
  const recorded = JSON.stringify(project);
  const index = compactIndex(schema, project);
  assert.deepEqual(Object.keys(index.presets), Object.keys(project.presets));
  result.expandedMetadataBytes = Buffer.byteLength(recorded);
  result.staticIndexBytes = Buffer.byteLength(JSON.stringify(index));
  result.schemaBytes = Buffer.byteLength(await read("schema/config.schema.json"));
  const measureProjection = () => {
    const observations = [];
    for (let batch = 0; batch < 5; batch++) {
      const start = performance.now();
      for (let n = 0; n < 100; n++) capabilities(schema, normalize, pkg.version);
      observations.push((performance.now() - start) / 100);
    }
    return observations;
  };
  result.projectionMillisecondsPerCall = measureProjection();
  if (process.env.DX_CAPABILITIES) await writeFile(process.env.DX_CAPABILITIES, JSON.stringify(project, null, 2) + "\n");
  if (process.env.DX_INDEX) await writeFile(process.env.DX_INDEX, JSON.stringify(index, null, 2) + "\n");
  const runtime = (input) => {
    try { return { ok: true, config: normalize(input) }; }
    catch (error) {
      assert(error instanceof LoaderError);
      return { ok: false, code: error.code };
    }
  };
  const check = (label, input, expectedSchema, expectedRuntime) => {
    const before = JSON.stringify(input);
    const s = schemaValid(input);
    const r = runtime(input);
    assert.equal(s, expectedSchema, label);
    assert.equal(r.ok ? "accept" : r.code, expectedRuntime, label);
    assert.equal(JSON.stringify(input), before, label + " mutated input");
    result.fixtures.push({ label, schema: s, runtime: r.ok ? "accept" : r.code });
    return r.config;
  };
  function defaultChecks(metadata, normalized) {
    for (const [name, hint] of Object.entries(metadata)) {
      if (Object.hasOwn(hint, "default")) {
        assert.equal(normalized[name], hint.default, name);
        result.defaultAnnotationsMatched = (result.defaultAnnotationsMatched ?? 0) + 1;
      }
    }
  }
  for (const [preset, info] of Object.entries(project.presets)) {
    const base = check(preset + " defaults", { preset }, true, "accept");
    check(preset + " normalized roundtrip", JSON.parse(JSON.stringify(base)), true, "accept");
    assert.deepEqual(base, info.defaults);
    const objectBranch = schema.allOf.find((arm) => arm.if.properties.preset.const === preset);
    const objectShape = schema.$defs[objectBranch.then.properties.object.$ref.split("/").at(-1)];
    defaultChecks(fields(schema, objectShape), base.object);
    defaultChecks(project.shared.playback, base.playback);
    if (info.camera) defaultChecks(info.camera, base.camera);
    for (const [field, domain] of Object.entries(fields(schema, objectShape)))
      if (typeof domain.maximum === "number")
        check(preset + "." + field + " one above maximum", { preset, object: { [field]: domain.maximum + 1 } }, false, "invalid-config");
  }
  for (const motion of project.cameraMotions) {
    const { type } = motion;
    const motionConfig = type === "orbit" ? { type, axis: [0, 1, 0] } : { type };
    const normalized = check("camera defaults: " + type, { preset: "orbit", camera: { motion: motionConfig } }, true, "accept");
    assert.deepEqual(normalized.camera.motion, motion.defaults);
    defaultChecks(motion.fields, normalized.camera.motion);
  }
  check("known intentional gap: Orbit strict half chord", { preset: "orbit", object: { count: 32, radius: 1.5, size: 0.25 } }, true, "invalid-config");
  check("known intentional gap: Orbit half radius", { preset: "orbit", object: { count: 4, radius: 0.25, size: 0.25 } }, true, "invalid-config");
  check("Block repeat without gap", { preset: "block", object: { loop: "repeat" } }, false, "unsupported-config");
  check("Block repeat with zero gap", { preset: "block", object: { loop: "repeat", gap: 0 } }, true, "accept");
  check("Block camera", { preset: "block", camera: {} }, false, "unsupported-config");
  check("preset-incompatible object field", { preset: "orbit", object: { gap: 0 } }, false, "invalid-config");
  check("appearance not supported", { preset: "wave", material: {} }, false, "unsupported-config");
  check("duration upper limit accepted", { preset: "helix", object: { durationMs: 4_294_967 } }, true, "accept");
  check("phase upper endpoint rejected", { preset: "helix", object: { phase: 1 } }, false, "invalid-config");
  check("camera zoom upper endpoint accepted", { preset: "helix", camera: { zoom: 1 } }, true, "accept");
  check("camera zoom upper endpoint rejected", { preset: "helix", camera: { zoom: 1.1 } }, false, "invalid-config");
  check("partial orbit default pingPong", { preset: "orbit", camera: { motion: { type: "orbit", axis: [0, 1, 0], angleDeg: 90 } } }, true, "accept");
  check("partial orbit explicit repeat", { preset: "orbit", camera: { motion: { type: "orbit", axis: [0, 1, 0], angleDeg: 90, loop: "repeat" } } }, false, "unsupported-config");
  check("camera orbit zero axis", { preset: "orbit", camera: { motion: { type: "orbit", axis: [0, 0, 0] } } }, false, "invalid-config");
  assert.equal(runtime({ preset: "orbit", camera: { zoom: undefined } }).config.camera.zoom, 1);
  assert.deepEqual(Object.keys(project.experimentalCandidates).sort(), ["features", "note"]);

  const cases = [
    ["{", "invalid-json", "json-syntax"],
    ['{"preset":"orbit"}', null, null],
    ['{"preset":"block","camera":{"zoom":"DO_NOT_REPORT"}}', "unsupported-config", "block-fixed-view"],
    ['{"preset":"block","object":{"loop":"repeat"}}', "unsupported-config", "block-repeat-gap"],
    ['{"preset":"orbit","object":{"count":32,"radius":1.5,"size":0.25}}', "invalid-config", "orbit-object"],
    ['{"preset":"wave","material":{"DO_NOT_REPORT":"DO_NOT_REPORT"}}', "unsupported-config", "appearance-unsupported"],
    ['{"preset":"orbit","camera":{"zoom":"DO_NOT_REPORT"}}', "invalid-config", "camera-zoom"],
    ['{"preset":"DO_NOT_REPORT"}', "unsupported-config", "preset"],
    ['{"preset":"orbit","DO_NOT_REPORT":"DO_NOT_REPORT"}', "invalid-config", "unspecified"],
    ['{"preset":"block","material":{},"camera":{}}', "unsupported-config", "unspecified"],
    ['{"preset":"orbit","camera":{"motion":{"type":"orbit","axis":[0,1,0],"angleDeg":90,"loop":"repeat"}}}', "unsupported-config", "partial-orbit-loop"],
  ];
  result.diagnostics = cases.map(([text, code, rule]) => {
    const value = validateText(text, normalize, schema, LoaderError);
    assert.equal(value.ok, code === null);
    if (value.ok) return { ok: true };
    assert.equal(value.detail.code, code);
    assert.equal(value.detail.rule, rule);
    assert(!JSON.stringify(value).includes("DO_NOT_REPORT"));
    return value.detail;
  });

  const consumer = join(temp, "consumer");
  const modules = join(consumer, "node_modules");
  await mkdir(modules, { recursive: true });
  for (const name of ["loadometry", "react", "react-dom", "@types"]) {
    await symlink(name === "loadometry" ? pkgDir : join(resolve(process.env.DX_TOOLS ?? "."), "node_modules", name), join(modules, name), "dir");
  }
  for (const file of ["examples.tsx", "contract.types.ts"]) await copyFile(join(here, file), join(consumer, file));
  await writeFile(join(consumer, "package.json"), '{"type":"module"}');
  execFileSync(process.execPath, [tools.resolve("typescript/bin/tsc"), "--strict", "--exactOptionalPropertyTypes", "--noEmit", "--skipLibCheck", "--jsx", "react-jsx", "--module", "NodeNext", "--target", "ES2022", "examples.tsx", "contract.types.ts"], { cwd: consumer, stdio: "inherit" });
  result.packedTypecheck = "pass";
  const output = await tools("esbuild").build({
    absWorkingDir: consumer, entryPoints: ["examples.tsx"], format: "esm", jsx: "automatic", bundle: true, write: false,
    plugins: [{ name: "exact-packed-entry", setup(build) { build.onResolve({ filter: /^loadometry$/ }, () => ({ path: "/loadometry.js", external: true })); } }],
  });
  const routes = Object.fromEntries(await Promise.all([
    ["/", "text/html", readFile(join(here, "fixture.html"))],
    ["/examples.js", "text/javascript", Promise.resolve(output.outputFiles[0].contents)],
    ["/loadometry.js", "text/javascript", readFile(entry)],
  ].map(async ([path, type, bytes]) => [path, [type, await bytes]])));
  if (process.env.DX_BROWSER) {
    const server = createServer((request, response) => {
      const route = routes[request.url.split("?")[0]];
      if (!route) { response.writeHead(404); response.end(); return; }
      response.writeHead(200, { "Content-Type": route[0] });
      response.end(route[1]);
    });
    await new Promise((resolve, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", resolve); });
    let browser;
    try {
      const options = { executablePath: process.env.DX_BROWSER, headless: true };
      if (process.env.DX_BROWSER_NO_GPU === "1") options.args = ["--disable-gpu"];
      browser = await tools("playwright-core").chromium.launch(options);
      const page = await browser.newPage({ reducedMotion: "reduce" });
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.goto("http://127.0.0.1:" + server.address().port + "/?capture=1");
      const blank = await page.locator("#control").screenshot();
      async function captureStage(stage, selector) {
        await page.waitForFunction((name) => document.body.dataset.stage === name || document.querySelector("output").textContent !== "Running", stage);
        assert.equal(await page.locator("body").getAttribute("data-stage"), stage,
          (await page.locator("output").textContent()) + " " + errors.join("; "));
        const bytes = await page.locator(selector).screenshot();
        assert(!bytes.equals(blank), `${stage} equals blank control`);
        let held;
        if (stage === "orbit") {
          await new Promise((done) => setTimeout(done, 120));
          held = (await page.locator(selector).screenshot()).equals(bytes);
          assert(held, "Orbit screenshot changed with reduced motion");
        }
        await page.evaluate((name) => { document.body.dataset.proceed = name; }, stage);
        return { screenshotSHA256: hash(bytes), differsFromBlank: true, ...(held !== undefined ? { held } : {}) };
      }
      const orbit = await captureStage("orbit", "#vanilla");
      const block = await captureStage("block", "#react .slot");
      await page.waitForFunction(() => document.querySelector("output").textContent !== "Running");
      const receipt = JSON.parse(await page.locator("output").textContent());
      assert.equal(receipt.ok, true, JSON.stringify(receipt));
      assert.deepEqual(errors, []);
      result.browser = { browser: browser.version(), engine: "headless Chromium", reducedMotion: "automation-emulated", blankScreenshotSHA256: hash(blank), orbit, block, ...receipt };
    } finally {
      await browser?.close();
      server.close();
    }
  } else result.browser = "not run: DX_BROWSER unset";
  console.log(JSON.stringify(result, null, 2));
} finally {
  await rm(temp, { recursive: true, force: true });
}
