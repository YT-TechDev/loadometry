// Phase 5B item 9: a Next.js App Router production consumer of the packed
// tarball, installed into a disposable project outside the repository.
// `next build` and `next start` run with server-probe.mjs preloaded; Chromium
// drives hydration, presentation, configuration, unmount and navigation.
//   node packages/loadometry/test/consumers/next.mjs [--out dir]
import { execFileSync } from "node:child_process";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { requireWeb } from "../package.mjs";
import {
  args,
  freePort,
  here,
  pinned,
  project,
  save,
  scratch,
  serve,
} from "./support.mjs";

const playwright = requireWeb("playwright");
const options = args();
const tools = Object.fromEntries(
  [
    "next",
    "react",
    "react-dom",
    "typescript",
    "@types/react",
    "@types/react-dom",
    "@types/node",
  ].map((name) => [name, pinned[name]]),
);
const installed = await project(
  scratch("next"),
  [
    ["next/app", "app"],
    ["next/next.config.mjs", "next.config.mjs"],
    ["next/tsconfig.json", "tsconfig.json"],
  ],
  tools,
  { private: true },
);
const { dir } = installed;
const probe = (phase) => ({
  NEXT_TELEMETRY_DISABLED: "1",
  NODE_OPTIONS: `--import=${pathToFileURL(`${here}server-probe.mjs`)}`,
  LOADOMETRY_PROBE_LOG: join(dir, `probe-${phase}`),
});
const next = join(dir, "node_modules/.bin/next");
const report = { installed, checks: {} };
const record = (name, pass, details = {}) => {
  report.checks[name] = { pass, ...details };
  console.log(`${pass ? "pass" : "FAIL"} ${name}`);
};

// Production build (type checking included).
let buildOutput;
try {
  buildOutput = execFileSync(next, ["build"], {
    cwd: dir,
    encoding: "utf8",
    env: { ...process.env, ...probe("build") },
  });
  record("next build", true);
} catch (error) {
  record("next build", false, {
    output: `${error.stdout}${error.stderr}`.slice(-4000),
  });
  await save(options.out, "consumers-next.json", report);
  process.exit(1);
}
report.buildOutput = buildOutput.split("\n");

// Files that contain the package code: the embedded Wasm literal, or the
// configuration validation (which survives tree shaking of createLoader).
const entry = await readFile(
  join(dir, "node_modules/loadometry/dist/index.js"),
  "utf8",
);
const markers = [
  entry.match(/"(AGFzbQ[A-Za-z0-9+/]{58})/)[1],
  "axis and angleDeg require custom orbit camera motion",
];
async function containing(base) {
  const found = {};
  for (const name of await readdir(base, { recursive: true })) {
    if (!name.endsWith(".js")) continue;
    const text = await readFile(join(base, name), "utf8");
    const hits = markers
      .filter((marker) => text.includes(marker))
      .map((marker) => (marker.startsWith("AGFzbQ") ? "wasm" : "config"));
    if (hits.length) found[join(base, name)] = hits;
  }
  return found;
}
const serverFiles = await containing(join(dir, ".next/server"));
const clientFiles = await containing(join(dir, ".next/static"));
report.packageFiles = { server: serverFiles, client: clientFiles };

const port = await freePort();
const server = await serve(
  next,
  ["start", "-p", String(port), "-H", "127.0.0.1"],
  { cwd: dir, port, env: probe("start") },
);
const browser = await playwright.chromium.launch();
report.chromium = browser.version();
const context = await browser.newContext();
const page = await context.newPage();
const consoleMessages = [];
const pageErrors = [];
page.on("console", (message) =>
  consoleMessages.push({
    type: message.type(),
    text: message.text().slice(0, 400),
  }),
);
page.on("pageerror", (error) => pageErrors.push(String(error).slice(0, 400)));
const snap = () =>
  page.evaluate(() => {
    const fixture = window.__loadometry ?? { handles: [], errors: [] };
    const last = fixture.handles.at(-1);
    const mount = last?.container.firstElementChild;
    const kind = !mount
      ? null
      : mount.hasAttribute("data-loadometry-svg")
        ? "block"
        : mount.hasAttribute("data-loadometry-orbit")
          ? "orbit"
          : mount.getAttribute("data-loadometry-catalog");
    return {
      path: location.pathname,
      handles: fixture.handles.length,
      statuses: fixture.handles.map(({ loader }) => loader.getState().status),
      status: last?.loader.getState().status ?? null,
      preset: last?.loader.getConfig().preset ?? null,
      speed: last?.loader.getConfig().playback.speed ?? null,
      kind,
      children: last?.container.childElementCount ?? null,
      connected: last?.container.isConnected ?? null,
      sameContainer:
        fixture.handles.length > 1
          ? last.container === fixture.handles.at(-2).container
          : null,
      mounts: document.querySelectorAll(
        "[data-loadometry-svg],[data-loadometry-orbit],[data-loadometry-catalog]",
      ).length,
      errors: [...fixture.errors],
      serverNormalized:
        document.getElementById("server-normalized")?.textContent ?? null,
    };
  });
const until = async (predicate, timeout = 10_000) => {
  const start = Date.now();
  let last;
  while (Date.now() - start < timeout) {
    last = await snap();
    if (predicate(last)) return { ok: true, last };
    await page.waitForTimeout(20);
  }
  return { ok: false, last };
};
const shown = (preset) => (s) =>
  s.status === "submitted" &&
  s.preset === preset &&
  s.kind === preset &&
  s.children === 1;

try {
  // Hydration, then creation after mount.
  const response = await page.goto(`${server.origin}/`);
  const ssr = await response.text();
  let wait = await until(shown("orbit"));
  record(
    "hydrate and present",
    wait.ok && wait.last.handles === 1 && wait.last.mounts === 1,
    {
      status: response.status(),
      serverHtmlHasMount: ssr.includes("data-loadometry"),
      serverNormalized: wait.last.serverNormalized,
      snapshot: wait.last,
    },
  );
  record(
    "server rendered markup has no mount",
    response.status() === 200 && !ssr.includes("data-loadometry"),
  );

  // A configuration update applies without remount.
  await page.click("#wave");
  wait = await until((s) => shown("wave")(s) && s.speed === 2);
  record("configure without remount", wait.ok && wait.last.handles === 1, {
    snapshot: wait.last,
  });

  // Caller-owned visibility.
  await page.click("#busy");
  const hidden = await until((s) => s.status === "hidden" && s.children === 0);
  await page.click("#busy");
  wait = await until(shown("wave"));
  record("hide and show", hidden.ok && wait.ok && wait.last.handles === 1, {
    hidden: hidden.last,
    shown: wait.last,
  });

  // Unmount destroys the handle and releases the container; remount creates one.
  await page.click("#mount");
  const unmounted = await until(
    (s) => s.status === "destroyed" && s.mounts === 0,
  );
  await page.click("#mount");
  wait = await until((s) => shown("wave")(s) && s.handles === 2);
  record(
    "unmount and remount",
    unmounted.ok && unmounted.last.children === 0 && wait.ok,
    {
      unmounted: unmounted.last,
      remounted: wait.last,
    },
  );

  // A rejected configuration keeps the previous valid one.
  await page.click("#invalid");
  const rejected = await until((s) => s.errors.length === 1);
  record(
    "invalid update keeps configuration",
    rejected.ok &&
      rejected.last.errors[0] === "LoaderError:invalid-config" &&
      shown("wave")(rejected.last) &&
      rejected.last.handles === 2,
    { snapshot: rejected.last },
  );

  // Client navigation away unmounts and destroys; no residual mount.
  await page.click("#other");
  await page.waitForSelector("#other-page");
  const away = await snap();
  record(
    "navigation away destroys",
    away.path === "/other" &&
      away.statuses.every((status) => status === "destroyed") &&
      away.mounts === 0 &&
      away.children === 0 &&
      away.connected === false,
    { snapshot: away },
  );

  // The specification's client module rendered from a server component.
  await page.click("#direct");
  wait = await until(
    (s) => s.path === "/direct" && shown("helix")(s) && s.handles === 3,
  );
  record(
    "client module from server component",
    wait.ok && wait.last.mounts === 1,
    { snapshot: wait.last },
  );

  await page.click("#home");
  wait = await until(
    (s) => s.path === "/" && shown("orbit")(s) && s.handles === 4,
  );
  record(
    "navigation back",
    wait.ok &&
      wait.last.statuses
        .slice(0, 3)
        .every((status) => status === "destroyed") &&
      wait.last.mounts === 1,
    { snapshot: wait.last },
  );

  // Full loads of both dynamic routes (server rendering on request).
  for (const path of ["/direct", "/"]) {
    const loaded = await page.goto(`${server.origin}${path}`);
    wait = await until(shown(path === "/" ? "orbit" : "helix"));
    record(
      `full load ${path}`,
      loaded.status() === 200 && wait.ok && wait.last.handles === 1,
      { snapshot: wait.last },
    );
  }
} finally {
  await context.close();
  await browser.close();
  server.close();
}
await new Promise((done) => setTimeout(done, 500));

const problems = consoleMessages.filter(
  ({ type, text }) =>
    (type === "error" || type === "warning") && !/favicon/.test(text),
);
record(
  "no console errors, warnings or page errors",
  problems.length === 0 && pageErrors.length === 0,
  {
    console: consoleMessages,
    pageErrors,
  },
);
const serverOutput = server.output();
report.serverOutput = serverOutput.split("\n");
const serverProblems = serverOutput
  .split("\n")
  .filter((line) =>
    /unsupported-environment|ReferenceError|is not defined|Error|⨯|warn/i.test(
      line,
    ),
  );
record("server log clean", serverProblems.length === 0, {
  lines: serverProblems,
});
const buildProblems = buildOutput
  .split("\n")
  .filter((line) =>
    /unsupported-environment|ReferenceError|is not defined|Error|⨯|warn/i.test(
      line,
    ),
  );
record("build log clean", buildProblems.length === 0, { lines: buildProblems });

// Server resource use.
const probes = {};
for (const name of await readdir(dir)) {
  if (!name.startsWith("probe-")) continue;
  probes[name] = JSON.parse(await readFile(join(dir, name), "utf8"));
}
const packageServerFiles = new Set(Object.keys(serverFiles));
const attributed = (map) =>
  Object.entries(map)
    .filter(([file]) => packageServerFiles.has(file.replace(/^file:\/\//, "")))
    .reduce((sum, [, n]) => sum + n, 0);
const fromPackage = (stack) =>
  stack.some(
    (line) =>
      line.includes("node_modules/loadometry") ||
      [...packageServerFiles].some((file) => line.includes(file)),
  );
const summary = Object.entries(probes).map(([name, value]) => ({
  name,
  argv: value.argv,
  wasm: value.wasm.length,
  packageWasm: value.wasm.filter((call) => fromPackage(call.stack)).length,
  wasmCallers: value.wasm.map((call) => `${call.api} ${call.stack[0]}`),
  totalTimers: value.totalTimers,
  packageTimers: attributed(value.timers),
  packageOwnKeys: attributed(value.ownKeys),
}));
report.serverProbe = summary;
const startProbes = summary.filter((entry) =>
  entry.name.startsWith("probe-start"),
);
record(
  "server acquires no browser resources",
  packageServerFiles.size > 0 &&
    summary.every(
      (entry) => entry.packageWasm === 0 && entry.packageTimers === 0,
    ) &&
    startProbes.some(
      (entry) => entry.packageOwnKeys > 0 && entry.totalTimers > 0,
    ),
  {
    packageServerFiles: [...packageServerFiles],
    // Informative: whether the server bundles embed the Wasm literal at all.
    serverBundlesEmbedWasm: Object.values(serverFiles).some((hits) =>
      hits.includes("wasm"),
    ),
    summary,
  },
);

await save(options.out, "consumers-next.json", report);
const failed = Object.entries(report.checks).filter(([, check]) => !check.pass);
console.log(
  failed.length
    ? `FAILED: ${failed.map(([name]) => name).join(", ")}`
    : "next consumer: all pass",
);
process.exitCode = failed.length ? 1 : 0;
