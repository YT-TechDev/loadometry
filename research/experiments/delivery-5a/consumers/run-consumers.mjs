// Installs each packed prototype tarball into a temporary consumer project
// outside the repository and checks representative integrations in
// Chromium. Build tools are temporary consumer dependencies; nothing is added
// to the repository's package manifests.
//   LOADOMETRY_5A_SCRATCH=/tmp/x node research/experiments/delivery-5a/consumers/run-consumers.mjs
import { execFileSync, spawn } from "node:child_process";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import http from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { buildAll, out, root } from "../build.mjs";

const here = fileURLToPath(new URL("./", import.meta.url));
const scratch = process.env.LOADOMETRY_5A_SCRATCH ?? join(tmpdir(), "loadometry-5a-consumers");
const require = createRequire(`${root}packages/web/package.json`);
const playwright = require("playwright");
const tools = { vite: "8.4.2", react: "19.3.1", "react-dom": "19.3.1" };
const tsc = `${root}packages/web/node_modules/.bin/tsc`;
const esbuild = `${root}packages/web/node_modules/.bin/esbuild`;
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".wasm": "application/wasm",
  ".css": "text/css",
};

function serveStatic(base) {
  const server = http.createServer(async (request, response) => {
    let path = normalize(decodeURIComponent(new URL(request.url, "http://x").pathname));
    if (path.endsWith("/")) path += "index.html";
    try {
      const body = await readFile(join(base, path));
      response.writeHead(200, { "Content-Type": types[extname(path)] ?? "application/octet-stream" }).end(body);
    } catch {
      response.writeHead(404).end();
    }
  });
  return new Promise((resolve) =>
    server.listen(0, "127.0.0.1", () =>
      resolve({ origin: `http://127.0.0.1:${server.address().port}`, close: () => server.close() }),
    ),
  );
}

async function devServer(cwd, args) {
  const port = 5100 + Math.floor(Math.random() * 800);
  const child = spawn("npx", ["vite", ...args, "--port", String(port), "--strictPort", "--host", "127.0.0.1"], {
    cwd,
    stdio: ["ignore", "pipe", "pipe"],
    // Own process group, so closing stops npx and the Vite process it starts.
    detached: true,
  });
  const stop = () => {
    try {
      process.kill(-child.pid);
    } catch {}
  };
  let output = "";
  child.stdout.on("data", (chunk) => (output += chunk));
  child.stderr.on("data", (chunk) => (output += chunk));
  const origin = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 200; i++) {
    try {
      await fetch(origin);
      return { origin, close: stop, output: () => output };
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  stop();
  throw new Error(`Vite dev server did not start: ${output}`);
}

async function vanilla(browser, url) {
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(String(error)));
    await page.goto(url);
    await page.waitForFunction(() => typeof window.consumerReport === "function", null, { timeout: 20_000 });
    return { ...(await page.evaluate(() => window.consumerReport())), errors };
  } finally {
    await context.close();
  }
}

async function reactFixture(browser, url) {
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(String(error)));
    await page.goto(url);
    const spinner = page.locator("#spinner > *");
    await spinner.first().waitFor({ timeout: 20_000 });
    const initial = await page.evaluate(() => window.fixtureLog());
    const initialChildren = await spinner.count();
    await page.evaluate(() => window.setFixture({ busy: false }));
    await page.waitForFunction(() => document.querySelector("#spinner").childElementCount === 0);
    await page.evaluate(() => window.setFixture({ busy: true }));
    await spinner.first().waitFor();
    await page.evaluate(() => window.setFixture({ preset: "wave" }));
    await page.waitForTimeout(300);
    await page.evaluate(() => window.setFixture({ mounted: false }));
    await page.evaluate(() => window.setFixture({ mounted: true }));
    await spinner.first().waitFor();
    return {
      initial,
      initialChildren,
      final: await page.evaluate(() => window.fixtureLog()),
      finalChildren: await spinner.count(),
      errors,
    };
  } finally {
    await context.close();
  }
}

await buildAll();
await rm(scratch, { recursive: true, force: true });
const report = { tools, results: {} };
const browser = await playwright.chromium.launch();
report.chromium = browser.version();
try {
  for (const variant of ["embedded", "external"]) {
    const dir = join(scratch, variant);
    await mkdir(dir, { recursive: true });
    for (const name of ["vanilla", "react", "types"]) await cp(join(here, name), join(dir, name), { recursive: true });
    await cp(join(here, "node-import.mjs"), join(dir, "node-import.mjs"));
    await writeFile(join(dir, "package.json"), '{ "type": "module", "private": true }\n');
    await writeFile(join(dir, "vite.exclude.config.js"), 'export default { optimizeDeps: { exclude: ["loadometry"] } };\n');
    await writeFile(
      join(dir, "native.html"),
      '<!doctype html><meta charset="utf-8"><script type="importmap">{"imports":{"loadometry":"/node_modules/loadometry/dist/index.js"}}</script><p role="status">Loading…</p><div id="stage"></div><script type="module" src="/vanilla/main.js"></script>\n',
    );
    execFileSync(
      "npm",
      ["install", "--no-audit", "--no-fund", `${out}loadometry-${variant}.tgz`, ...Object.entries(tools).map(([n, v]) => `${n}@${v}`)],
      { cwd: dir, stdio: "pipe" },
    );
    const result = (report.results[variant] = {});
    for (const resolution of ["bundler", "node16", "node10"]) {
      try {
        execFileSync(tsc, ["-p", `types/tsconfig.${resolution}.json`], { cwd: dir, encoding: "utf8" });
        result[`typecheck ${resolution}`] = "pass";
      } catch (error) {
        result[`typecheck ${resolution}`] = `fail: ${error.stdout}`.slice(0, 600);
      }
    }
    result["node import"] = execFileSync("node", ["node-import.mjs", "loadometry"], { cwd: dir, encoding: "utf8" }).trim();

    // Native ESM with an import map, served as-is.
    let server = await serveStatic(dir);
    result["native import map"] = await vanilla(browser, `${server.origin}/native.html`);
    server.close();

    // esbuild bundle (repository-pinned esbuild).
    execFileSync(esbuild, ["vanilla/main.js", "--bundle", "--format=esm", "--platform=browser", "--outdir=out/esbuild"], { cwd: dir, stdio: "pipe" });
    await cp(join(dir, "vanilla/index.html"), join(dir, "out/esbuild/index.html"));
    server = await serveStatic(join(dir, "out/esbuild"));
    result["esbuild bundle"] = await vanilla(browser, `${server.origin}/`);
    server.close();

    // Vite production builds.
    for (const app of ["vanilla", "react"]) {
      execFileSync("npx", ["vite", "build", app, "--outDir", `../out/vite-${app}`, "--emptyOutDir", "--logLevel", "warn"], { cwd: dir, stdio: "pipe" });
      server = await serveStatic(join(dir, `out/vite-${app}`));
      result[`vite build ${app}`] =
        app === "vanilla" ? await vanilla(browser, `${server.origin}/`) : await reactFixture(browser, `${server.origin}/`);
      server.close();
    }
    result["vite build assets"] = execFileSync("ls", ["out/vite-vanilla/assets"], { cwd: dir, encoding: "utf8" }).trim().split("\n");

    // Vite dev server: default dependency optimization, then excluded.
    for (const [label, args] of [
      ["vite dev vanilla", ["vanilla"]],
      ["vite dev vanilla optimizeDeps.exclude", ["vanilla", "--config", "vite.exclude.config.js"]],
      ["vite dev react (StrictMode)", ["react"]],
    ]) {
      const dev = await devServer(dir, args);
      try {
        result[label] = label.includes("react") ? await reactFixture(browser, `${dev.origin}/`) : await vanilla(browser, `${dev.origin}/`);
      } catch (error) {
        result[label] = { failure: String(error).slice(0, 400) };
      } finally {
        dev.close();
      }
    }
    console.log(variant, JSON.stringify(result, null, 1));
  }
} finally {
  await browser.close();
}
await writeFile(`${root}research/evidence/phase-5a/raw/consumers.json`, `${JSON.stringify(report, null, 2)}\n`);
