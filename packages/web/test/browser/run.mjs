import assert from "node:assert/strict";
import { stdin } from "node:process";
import { chromium } from "playwright";
import { startServer } from "./server.mjs";

const [mode, backend] = process.argv.slice(2);
const server = await startServer(
  mode === "serve" ? Number(process.env.PORT || 3000) : 0,
  mode === "serve" ? process.env.HOST || "127.0.0.1" : "127.0.0.1",
);
const launch = () =>
  chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
try {
  if (mode === "serve") {
    console.log(server.origin);
    await new Promise((resolve) => {
      process.once("SIGINT", resolve);
      process.once("SIGTERM", resolve);
    });
  } else if (mode === "measure") {
    const { measure } = await import("./measure.mjs");
    console.log(JSON.stringify(await measure(launch, server.origin), null, 2));
  } else {
    const browser = await launch();
    try {
      const context = await browser.newContext({
        viewport: { width: 1200, height: 900 },
        reducedMotion: "no-preference",
      });
      const page = await context.newPage();
      if (mode === "host") {
        await page.route("**/host", async (route) => {
          const response = await route.fetch();
          const html = await response.text();
          const visibility =
            /visible: \(\) => (readVisibility\(\w+\)) === "visible"/;
          assert.match(html, visibility);
          await route.fulfill({
            response,
            body: html.replace(
              visibility,
              'visible: () => (globalThis.fixtureVisibility ?? $1) === "visible"',
            ),
          });
        });
      }
      const route = mode === "svg" || mode === "svg-capture" ? "host" : mode;
      await page.goto(`${server.origin}/${route}`);
      if (mode === "conformance") {
        let input = "";
        for await (const chunk of stdin) input += chunk;
        const result = await page.evaluate(
          async ({ backend, requests }) => {
            const { run } = await import("/dist/test/browser/conformance.js");
            return run(backend, requests);
          },
          { backend, requests: JSON.parse(input) },
        );
        console.log(JSON.stringify(result));
      } else if (mode === "svg-capture") {
        const { captureSvg } = await import("./svg-capture.mjs");
        await captureSvg(page, browser, server.origin);
      } else if (mode === "svg") {
        const { exerciseSvg } = await import("./svg.mjs");
        await exerciseSvg(page, browser, server.origin);
      } else if (mode === "host") {
        const { exercise } = await import("./host.mjs");
        await exercise(page);
      } else {
        throw new Error(`Unknown browser mode ${mode}`);
      }
    } finally {
      await browser.close();
    }
  }
} finally {
  await server.close();
}
