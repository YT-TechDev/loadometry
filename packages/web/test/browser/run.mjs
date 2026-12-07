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
      await page.goto(`${server.origin}/${mode}`);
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
