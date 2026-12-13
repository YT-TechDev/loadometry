// Phase 5B item 4: the twelve Phase 5A-R2 React configuration and visibility
// cases against the installed packed tarball, in a Vite production build and
// in Vite development (StrictMode), in Chromium, Firefox and WebKit, with the
// Phase 5A-R1 serialized-key pattern as a negative control for cases 9 and 10.
// The original twelve cases are carried over from
// research/experiments/delivery-5a/consumers (react-r2/, run-react-r2.mjs).
//   node packages/loadometry/test/consumers/react.mjs [--engines ...] [--out dir]
import { execFileSync } from "node:child_process";
import { requireWeb } from "../package.mjs";
import { reactCamera } from "./camera.mjs";
import {
  args,
  freePort,
  pinned,
  project,
  save,
  scratch,
  serve,
  serveStatic,
} from "./support.mjs";

const playwright = requireWeb("playwright");
const options = args();
const tools = {
  vite: pinned.vite,
  react: pinned.react,
  "react-dom": pinned["react-dom"],
};

// Each case returns { pass, ...observations }. Waits poll the page state
// without touching `busy`, so a replacement must submit on its own.
async function scenario(page, url, strict) {
  const snap = () => page.evaluate(() => window.fixture.snapshot());
  const set = (patch) => page.evaluate((p) => window.fixture.set(p), patch);
  const until = async (predicate, timeout = 5000) => {
    const start = Date.now();
    let last;
    while (Date.now() - start < timeout) {
      last = await snap();
      if (predicate(last)) return { ok: true, ms: Date.now() - start, last };
      await page.waitForTimeout(10);
    }
    return { ok: false, ms: timeout, last };
  };
  const shown = (preset) => (s) =>
    s.status === "submitted" &&
    s.config?.preset === preset &&
    s.mountKind === preset &&
    s.children === 1;
  const cases = {};

  await page.goto(url);
  await page.waitForFunction(() => window.fixture !== undefined);

  // 1. Initial mount with busy=true.
  let wait = await until(shown("orbit"));
  const initial = wait.last;
  cases["1 initial busy"] = {
    pass:
      wait.ok &&
      (!strict ||
        (initial.handles === 2 && initial.sameContainerAsPrevious === true)),
    ms: wait.ms,
    handles: initial.handles,
    log: initial.log,
  };

  // 2. Preset change while busy stays true.
  const before = await snap();
  await set({ config: { preset: "wave" } });
  const immediate = await snap();
  wait = await until(shown("wave"));
  cases["2 preset change while busy"] = {
    pass: wait.ok && wait.last.handleId === before.handleId,
    ms: wait.ms,
    statusRightAfterChange: immediate.status,
    childrenRightAfterChange: immediate.children,
    sameHandle: wait.last.handleId === before.handleId,
    final: {
      status: wait.last.status,
      preset: wait.last.config?.preset,
      mount: wait.last.mountKind,
    },
  };

  // 3. Same-preset geometry and playback change while busy.
  await set({
    config: {
      preset: "wave",
      playback: { speed: 2 },
      object: { amplitude: 1.2 },
    },
  });
  wait = await until(
    (s) =>
      shown("wave")(s) &&
      s.config.playback.speed === 2 &&
      s.config.object.amplitude === 1.2,
  );
  cases["3 same-preset change while busy"] = {
    pass: wait.ok && wait.last.handleId === before.handleId,
    ms: wait.ms,
    final: {
      status: wait.last.status,
      speed: wait.last.config?.playback.speed,
      amplitude: wait.last.config?.object.amplitude,
    },
  };

  // 4. Configuration change while hidden, then show.
  await set({ busy: false });
  const hiddenNow = await snap();
  await set({ config: { preset: "helix" } });
  await page.waitForTimeout(200);
  const hiddenLater = await snap();
  await set({ busy: true });
  wait = await until(shown("helix"));
  cases["4 change while hidden"] = {
    pass:
      hiddenNow.status === "hidden" &&
      hiddenNow.children === 0 &&
      hiddenLater.status === "hidden" &&
      hiddenLater.children === 0 &&
      hiddenLater.config?.preset === "helix" &&
      wait.ok,
    hiddenRightAfterHide: {
      status: hiddenNow.status,
      children: hiddenNow.children,
    },
    whileHiddenAfterConfigure: {
      status: hiddenLater.status,
      children: hiddenLater.children,
      preset: hiddenLater.config?.preset,
    },
    showMs: wait.ms,
  };

  // 5. Busy transitions: each hide withdraws before the call returns.
  const withdrawals = [];
  for (let i = 0; i < 5; i++) {
    await set({ busy: false });
    const s = await snap();
    withdrawals.push(s.status === "hidden" && s.children === 0);
    await set({ busy: true });
  }
  wait = await until(shown("helix"));
  cases["5 busy transitions"] = {
    pass: withdrawals.every(Boolean) && wait.ok,
    withdrawals,
    finalMs: wait.ms,
  };

  // 8. Invalid configuration keeps the previous valid state.
  const valid = await snap();
  await set({ config: { preset: "helix", object: { count: 0 } } });
  await set({ config: { preset: "block", camera: {} } });
  await page.waitForTimeout(100);
  const afterInvalid = await snap();
  await set({ config: { preset: "crystal" } });
  wait = await until(shown("crystal"));
  cases["8 invalid configuration"] = {
    pass:
      afterInvalid.reported.slice(-2).join(",") ===
        "LoaderError:invalid-config,LoaderError:unsupported-config" &&
      JSON.stringify(afterInvalid.config) === JSON.stringify(valid.config) &&
      afterInvalid.status === "submitted" &&
      afterInvalid.mountKind === "helix" &&
      wait.ok,
    reported: afterInvalid.reported,
    retained: afterInvalid.config?.preset,
    status: afterInvalid.status,
    recoveredMs: wait.ms,
  };

  // 9. A distinct invalid configuration whose JSON equals the current valid
  // one (an unknown key holding undefined) must reach validation. Built in
  // the page, because Playwright argument serialization drops undefined.
  const beforeSameJson = await snap();
  const sameJson = await page.evaluate(() => {
    const config = { preset: "crystal", extra: undefined };
    const sameSerialization =
      JSON.stringify(config) === JSON.stringify({ preset: "crystal" });
    window.fixture.set({ config });
    return { sameSerialization };
  });
  await page.waitForTimeout(100);
  const afterSameJson = await snap();
  cases["9 same-JSON invalid configuration"] = {
    pass:
      sameJson.sameSerialization &&
      afterSameJson.reported.length === beforeSameJson.reported.length + 1 &&
      afterSameJson.reported.at(-1) === "LoaderError:invalid-config" &&
      JSON.stringify(afterSameJson.config) ===
        JSON.stringify(beforeSameJson.config) &&
      afterSameJson.status === "submitted" &&
      afterSameJson.mountKind === "crystal" &&
      afterSameJson.handleId === beforeSameJson.handleId,
    sameSerialization: sameJson.sameSerialization,
    newReports: afterSameJson.reported.slice(beforeSameJson.reported.length),
    retained: afterSameJson.config?.preset,
    status: afterSameJson.status,
  };

  // 10. A cyclic configuration is rejected by the loader's validation, not by
  // an exception during React rendering.
  const beforeCycle = await snap();
  const cycle = await page.evaluate(() => {
    const config = { preset: "crystal", object: {} };
    config.object.self = config;
    try {
      window.fixture.set({ config });
      return { threw: null };
    } catch (error) {
      return { threw: String(error) };
    }
  });
  await page.waitForTimeout(100);
  const afterCycle = await snap();
  cases["10 cyclic configuration"] = {
    pass:
      cycle.threw === null &&
      afterCycle.errors.length === beforeCycle.errors.length &&
      afterCycle.reported.length === beforeCycle.reported.length + 1 &&
      afterCycle.reported.at(-1) === "LoaderError:invalid-config" &&
      JSON.stringify(afterCycle.config) ===
        JSON.stringify(beforeCycle.config) &&
      afterCycle.status === "submitted" &&
      afterCycle.mountKind === "crystal",
    setThrew: cycle.threw,
    newRenderErrors: afterCycle.errors.slice(beforeCycle.errors.length),
    newReports: afterCycle.reported.slice(beforeCycle.reported.length),
    retained: afterCycle.config?.preset,
  };

  // 11. Recovery to a valid configuration after the invalid updates.
  await set({ config: { preset: "wave", object: { count: 5 } } });
  wait = await until((s) => shown("wave")(s) && s.config.object.count === 5);
  cases["11 recovery after invalid updates"] = {
    pass: wait.ok && wait.last.handleId === afterCycle.handleId,
    ms: wait.ms,
    sameHandle: wait.last.handleId === afterCycle.handleId,
  };

  // 6. Unmount before and during initialization. (a) Unmount in the same
  // task as the mount, while the activation still awaits its first size
  // observation. (b) Poll in the page and unmount in the first task that sees
  // `pending` (initialization started, no commit yet); up to five attempts.
  await set({ mounted: false });
  const early = await page.evaluate(() => {
    window.fixture.set({ mounted: true });
    const atMount = window.fixture.snapshot();
    window.fixture.set({ mounted: false });
    return {
      statusAtUnmount: atMount.status,
      afterUnmount: window.fixture.snapshot().status,
    };
  });
  const attempts = [];
  for (let attempt = 0; attempt < 5; attempt++) {
    const result = await page.evaluate(async () => {
      window.fixture.set({ mounted: true });
      const seen = [];
      for (let i = 0; i < 2000; i++) {
        const status = window.fixture.snapshot().status;
        if (seen[seen.length - 1] !== status) seen.push(status);
        if (status === "pending") {
          window.fixture.set({ mounted: false });
          return {
            seen,
            statusAtUnmount: status,
            afterUnmount: window.fixture.snapshot().status,
          };
        }
        if (status === "submitted" || status === "failed") break;
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
      window.fixture.set({ mounted: false });
      return {
        seen,
        statusAtUnmount: null,
        afterUnmount: window.fixture.snapshot().status,
      };
    });
    attempts.push(result);
    if (result.statusAtUnmount === "pending") break;
  }
  await page.waitForTimeout(500);
  const settled = await snap();
  const caught = attempts.find((a) => a.statusAtUnmount === "pending");
  cases["6 unmount during initialization"] = {
    pass:
      early.afterUnmount === "destroyed" &&
      Boolean(caught) &&
      caught.afterUnmount === "destroyed" &&
      settled.children === 0 &&
      settled.cleanup === 0 &&
      settled.errors.length === 0,
    beforeInitialization: early,
    duringInitialization: caught ?? null,
    attempts: attempts.length,
    childrenAfter: settled.children,
    cleanupDiagnostics: settled.cleanup,
  };

  // 7. Remount: StrictMode setup, cleanup, setup on one container, then submit.
  const count = settled.handles;
  await set({ mounted: true, config: { preset: "particle" } });
  wait = await until(shown("particle"));
  cases["7 remount and container reuse"] = {
    pass:
      wait.ok &&
      wait.last.handles === count + (strict ? 2 : 1) &&
      (!strict || wait.last.sameContainerAsPrevious === true),
    newHandles: wait.last.handles - count,
    sameContainerAsPrevious: wait.last.sameContainerAsPrevious,
    ms: wait.ms,
  };

  // 12. Initial creation failure: no handle exists, later prop changes do not
  // create one, and remounting with a valid configuration recovers.
  const beforeFailure = await snap();
  await set({ mounted: false });
  await set({
    config: { preset: "orbit", object: { count: 0 } },
    mounted: true,
  });
  await set({ config: { preset: "orbit" } });
  await page.waitForTimeout(200);
  const afterFailure = await snap();
  await set({ mounted: false });
  await set({ mounted: true });
  wait = await until(shown("orbit"));
  const failures = afterFailure.reported.slice(beforeFailure.reported.length);
  cases["12 initial creation failure and remount"] = {
    pass:
      afterFailure.handles === beforeFailure.handles &&
      failures.length > 0 &&
      failures.every((r) => r === "LoaderError:invalid-config") &&
      wait.ok &&
      wait.last.handles > beforeFailure.handles,
    creationFailures: failures.length,
    handlesCreatedWhileFailed: afterFailure.handles - beforeFailure.handles,
    recoveredByRemountMs: wait.ms,
  };

  const final = await snap();
  return { cases, pageErrors: final.errors, log: final.log };
}

async function r1Control(page, url) {
  const snap = () => page.evaluate(() => window.fixture.snapshot());
  await page.goto(url);
  await page.waitForFunction(() => window.fixture !== undefined);
  await page.waitForFunction(
    () => window.fixture.snapshot().status === "submitted",
    null,
    { timeout: 5000 },
  );
  await page.evaluate(() =>
    window.fixture.set({ config: { preset: "crystal" } }),
  );
  await page.waitForFunction(
    () => window.fixture.snapshot().config?.preset === "crystal",
    null,
    { timeout: 5000 },
  );
  const before = await snap();
  await page.evaluate(() =>
    window.fixture.set({ config: { preset: "crystal", extra: undefined } }),
  );
  await page.waitForTimeout(200);
  const afterSameJson = await snap();
  const cycle = await page.evaluate(() => {
    const config = { preset: "crystal", object: {} };
    config.object.self = config;
    try {
      window.fixture.set({ config });
      return null;
    } catch (error) {
      return String(error);
    }
  });
  await page.waitForTimeout(200);
  const afterCycle = await snap();
  return {
    sameJsonReachedValidation:
      afterSameJson.reported.length > before.reported.length,
    cycleSetThrew: cycle?.slice(0, 160) ?? null,
    cycleRenderErrors: afterCycle.errors
      .slice(before.errors.length)
      .map((e) => e.slice(0, 160)),
    cycleReachedValidation:
      afterCycle.reported.length > afterSameJson.reported.length,
    defectReproduced:
      afterSameJson.reported.length === before.reported.length &&
      (cycle !== null || afterCycle.errors.length > before.errors.length),
  };
}

const installed = await project(
  scratch("react"),
  [["react", "react-r2"]],
  tools,
);
const { dir } = installed;
execFileSync(
  "npx",
  [
    "vite",
    "build",
    "react-r2",
    "--outDir",
    "../out/react-r2",
    "--emptyOutDir",
    "--logLevel",
    "warn",
  ],
  {
    cwd: dir,
    stdio: "pipe",
  },
);

const report = { installed, engines: {}, r1Control: {} };
const built = await serveStatic(`${dir}/out/react-r2`);
const port = await freePort();
const dev = await serve(
  "npx",
  [
    "vite",
    "react-r2",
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
  for (const name of options.engines) {
    const browser = await playwright[name].launch();
    report.engines[name] = { version: browser.version() };
    try {
      await reactCamera(browser, `${dev.origin}/?pattern=camera`);
      console.log(`pass StrictMode camera trajectory ${name}`);
      for (const [label, origin, strict] of [
        ["vite build (production)", built.origin, false],
        ["vite dev (StrictMode)", dev.origin, true],
      ]) {
        const context = await browser.newContext();
        const page = await context.newPage();
        const pageErrors = [];
        page.on("pageerror", (error) => pageErrors.push(String(error)));
        try {
          const result = await scenario(
            page,
            `${origin}/?pattern=corrected`,
            strict,
          );
          report.engines[name][label] = {
            ...result,
            playwrightPageErrors: pageErrors,
          };
        } catch (error) {
          report.engines[name][label] = {
            failure: String(error).slice(0, 500),
            playwrightPageErrors: pageErrors,
          };
        } finally {
          await context.close();
        }
      }
      const context = await browser.newContext();
      try {
        report.r1Control[name] = await r1Control(
          await context.newPage(),
          `${dev.origin}/?pattern=r1`,
        );
      } catch (error) {
        report.r1Control[name] = { failure: String(error).slice(0, 500) };
      } finally {
        await context.close();
      }
    } finally {
      await browser.close();
    }
  }
} finally {
  built.close();
  dev.close();
}

let failed = 0;
for (const [name, result] of Object.entries(report.engines)) {
  for (const [label, run] of Object.entries(result)) {
    if (label === "version") continue;
    if (run.failure) {
      failed++;
      console.log(`${name} ${label}: FAILURE ${run.failure}`);
      continue;
    }
    const cases = Object.entries(run.cases);
    const errors = run.pageErrors.length + run.playwrightPageErrors.length;
    run.pass =
      cases.length === 12 &&
      cases.every(([, value]) => value.pass) &&
      errors === 0;
    if (!run.pass) failed++;
    const summary = cases.map(
      ([key, value]) => `${key.split(" ")[0]}:${value.pass ? "pass" : "FAIL"}`,
    );
    console.log(
      `${name} ${result.version} ${label}: ${summary.join(" ")} errors=${errors}`,
    );
  }
  const control = report.r1Control[name];
  if (control?.defectReproduced !== true) failed++;
  console.log(
    `${name} R1 control: defectReproduced=${control?.defectReproduced}`,
  );
}
await save(options.out, "consumers-react.json", report);
console.log(
  failed
    ? `react regression: ${failed} failing runs`
    : "react regression: all pass",
);
process.exitCode = failed ? 1 : 0;
