// Shared helpers of the Phase 5B acceptance runners.
import { ink } from "./png.mjs";

export const presets = [
  "block",
  "orbit",
  "helix",
  "crystal",
  "wave",
  "particle",
];

/** One recorded acceptance check. */
export function recorder(results, engine) {
  return async (item, name, run) => {
    const started = Date.now();
    try {
      const details = await run();
      results.push({
        engine,
        item,
        name,
        pass: true,
        ms: Date.now() - started,
        details,
      });
      console.log(`PASS ${engine} #${item} ${name}`);
    } catch (error) {
      results.push({
        engine,
        item,
        name,
        pass: false,
        ms: Date.now() - started,
        error: String(error?.stack ?? error),
      });
      console.log(
        `FAIL ${engine} #${item} ${name}\n  ${String(error?.message ?? error)}`,
      );
    }
  };
}

export function expect(condition, message, details) {
  if (!condition)
    throw new Error(
      `${message}${details === undefined ? "" : `: ${JSON.stringify(details)}`}`,
    );
}

/** Opens a generated page and waits for the harness to load the package. */
export async function open(context, origin, params = {}) {
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(String(error)));
  const query = new URLSearchParams({ pkg: "pkg", csp: "none", ...params });
  await page.goto(`${origin}/page?${query}`);
  await page.waitForFunction(() => window.__ready === true);
  const loadErrors = await page.evaluate(() => window.__harness.errors.slice());
  expect(loadErrors.length === 0, "package load failed", loadErrors);
  page.pageErrors = pageErrors;
  return page;
}

export async function screenshotInk(page, clip) {
  return ink(await page.screenshot({ clip }));
}
