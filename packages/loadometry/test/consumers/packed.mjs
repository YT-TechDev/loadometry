// Phase 5B item 10: installs the packed tarball into a disposable project
// outside the repository and checks TypeScript resolution, Node import,
// native ESM with an import map (three engines), an esbuild bundle, and Vite
// build and dev (Chromium). React StrictMode is covered by react.mjs.
//   node packages/loadometry/test/consumers/packed.mjs [--publication] [--engines chromium,firefox,webkit] [--out dir]
import { execFileSync } from "node:child_process";
import { cp, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { presets } from "../common.mjs";
import { vanillaCamera } from "./camera.mjs";
import { metadata } from "./metadata.mjs";
import { requireWeb } from "../package.mjs";
import sourcePackage from "../../package.json" with { type: "json" };
import {
  args,
  esbuild,
  freePort,
  pinned,
  project,
  save,
  scratch,
  serve,
  serveStatic,
  tsc,
} from "./support.mjs";

const playwright = requireWeb("playwright");
const options = args();
const nodeFixtureArgs = ["node-import.mjs"];
if (process.argv.includes("--publication"))
  nodeFixtureArgs.push("--publication-version", sourcePackage.version);
const tools = { vite: pinned.vite, ajv: pinned.ajv };
const installed = await project(
  scratch("packed"),
  [
    ["vanilla", "vanilla"],
    ["../../../../examples/camera-interaction/interaction.js", "vanilla/interaction.js"],
    ["types", "types"],
    ["node-import.mjs", "node-import.mjs"],
  ],
  tools,
);
const { dir } = installed;
await writeFile(
  join(dir, "vite.exclude.config.js"),
  'export default { optimizeDeps: { exclude: ["loadometry"] } };\n',
);
await writeFile(
  join(dir, "native.html"),
  '<!doctype html><meta charset="utf-8"><script type="importmap">{"imports":{"loadometry":"/node_modules/loadometry/dist/index.js"}}</script><p role="status">Loading…</p><div id="stage"></div><script type="module" src="/vanilla/main.js"></script>\n',
);

const report = {
  installed,
  typescript: execFileSync(tsc, ["--version"], { encoding: "utf8" }).trim(),
  checks: {},
};
const record = (name, pass, details) => {
  report.checks[name] = { pass, ...details };
  console.log(`${pass ? "pass" : "FAIL"} ${name}`);
};

record("offline metadata and controls", true, await metadata(dir));

for (const config of ["bundler", "node16", "node10", "exact", "loose"]) {
  try {
    execFileSync(tsc, ["-p", `types/tsconfig.${config}.json`], {
      cwd: dir,
      encoding: "utf8",
    });
    record(`typecheck ${config}`, true, {});
  } catch (error) {
    record(`typecheck ${config}`, false, {
      output: String(error.stdout).slice(0, 2000),
    });
  }
}

try {
  const line = execFileSync(process.execPath, nodeFixtureArgs, {
    cwd: dir,
    encoding: "utf8",
  }).trim();
  record("node import", true, JSON.parse(line));
} catch (error) {
  record("node import", false, {
    output: `${error.stdout}${error.stderr}`.slice(0, 2000),
  });
}

async function vanilla(browser, url) {
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(String(error)));
    page.on(
      "console",
      (message) => message.type() === "error" && errors.push(message.text()),
    );
    await page.goto(url);
    await page.waitForFunction(
      () => typeof window.consumerReport === "function",
      null,
      { timeout: 20_000 },
    );
    const result = await page.evaluate(() => window.consumerReport());
    const pass =
      result.typedError === true &&
      presets.every(
        (preset) => result.presets[preset] === "submitted children=1",
      ) &&
      errors.length === 0;
    return { pass, ...result, errors };
  } finally {
    await context.close();
  }
}

execFileSync(tsc, ["--strict", "--noEmit", "--allowJs", "--target", "es2022",
  "--moduleResolution", "bundler", "--module", "esnext", "vanilla/camera.ts"],
  { cwd: dir, stdio: "inherit" });
execFileSync(esbuild, ["vanilla/camera.ts", "--bundle", "--format=esm",
  "--outfile=vanilla/camera.js"], { cwd: dir });

const browsers = {};
try {
  for (const name of options.engines) {
    browsers[name] = await playwright[name].launch();
    report[name] = browsers[name].version();
  }

  // Native ESM with an import map, served as installed.
  let server = await serveStatic(dir);
  for (const [name, browser] of Object.entries(browsers)) {
    await vanillaCamera(browser, `${server.origin}/vanilla/camera.html`);
    record(`TypeScript camera ${name}`, true, {});
    const result = await vanilla(browser, `${server.origin}/native.html`);
    record(`native import map ${name}`, result.pass, result);
  }
  server.close();

  const chromium = browsers.chromium;
  if (chromium) {
    // esbuild bundle (repository-pinned esbuild).
    execFileSync(
      esbuild,
      [
        "vanilla/main.js",
        "--bundle",
        "--format=esm",
        "--platform=browser",
        "--outdir=out/esbuild",
      ],
      {
        cwd: dir,
        stdio: "pipe",
      },
    );
    await cp(
      join(dir, "vanilla/index.html"),
      join(dir, "out/esbuild/index.html"),
    );
    server = await serveStatic(join(dir, "out/esbuild"));
    let result = await vanilla(chromium, `${server.origin}/`);
    server.close();
    record("esbuild bundle chromium", result.pass, {
      esbuild: execFileSync(esbuild, ["--version"], {
        encoding: "utf8",
      }).trim(),
      ...result,
    });

    // Vite production build.
    execFileSync(
      "npx",
      [
        "vite",
        "build",
        "vanilla",
        "--outDir",
        "../out/vite",
        "--emptyOutDir",
        "--logLevel",
        "warn",
      ],
      {
        cwd: dir,
        stdio: "pipe",
      },
    );
    server = await serveStatic(join(dir, "out/vite"));
    result = await vanilla(chromium, `${server.origin}/`);
    server.close();
    record("vite build chromium", result.pass, {
      assets: await readdir(join(dir, "out/vite/assets")),
      ...result,
    });

    // Vite dev server: default dependency optimization, then excluded.
    for (const [label, extra] of [
      ["vite dev chromium", []],
      [
        "vite dev optimizeDeps.exclude chromium",
        ["--config", "vite.exclude.config.js"],
      ],
    ]) {
      const port = await freePort();
      const dev = await serve(
        "npx",
        [
          "vite",
          "vanilla",
          ...extra,
          "--port",
          String(port),
          "--strictPort",
          "--host",
          "127.0.0.1",
        ],
        {
          cwd: dir,
          port,
        },
      );
      try {
        result = await vanilla(chromium, `${dev.origin}/`);
        record(label, result.pass, result);
      } catch (error) {
        record(label, false, {
          failure: String(error).slice(0, 800),
          server: dev.output().slice(-2000),
        });
      } finally {
        dev.close();
      }
    }
  }
} finally {
  for (const browser of Object.values(browsers)) await browser.close();
}

await save(options.out, "consumers-packed.json", report);
const failed = Object.entries(report.checks).filter(([, check]) => !check.pass);
console.log(
  failed.length
    ? `FAILED: ${failed.map(([name]) => name).join(", ")}`
    : "packed consumers: all pass",
);
process.exitCode = failed.length ? 1 : 0;
