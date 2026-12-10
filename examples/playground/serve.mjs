import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const directory = fileURLToPath(new URL("../../target/playground/", import.meta.url));
const contentTypes = { html: "text/html", js: "text/javascript", css: "text/css" };
const routes = {
  "/": "/index.html",
  "/measure": "/measure.html",
  "/fixtures": "/fixtures.html",
  "/fixtures/away": "/away.html",
  "/fixtures/frame": "/frame.html",
  "/fixtures/csp": "/csp.html",
};

export async function serve({ host = "127.0.0.1", port = 3000 } = {}) {
  await readFile(`${directory}index.html`);
  const server = createServer(async (request, response) => {
    const path = new URL(request.url, "http://localhost").pathname;
    const file = routes[path] ?? path;
    const type = contentTypes[file.split(".").at(-1)];
    if (!type || !/^\/(?:vendor\/)?[\w.-]+$/.test(file)) {
      response.writeHead(404).end("Not found");
      return;
    }
    try {
      const body = await readFile(directory + file.slice(1));
      response.writeHead(200, {
        "Content-Type": `${type}; charset=utf-8`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-cache",
        "Content-Security-Policy": "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'",
      }).end(request.method === "HEAD" ? undefined : body);
    } catch {
      response.writeHead(404).end("Not found");
    }
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, resolve);
  });
  const origin = `http://${host}:${server.address().port}`;
  return { origin, close: () => new Promise((resolve) => server.close(resolve)) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { origin } = await serve({
    host: process.env.PLAYGROUND_HOST,
    port: Number(process.env.PLAYGROUND_PORT ?? 3000),
  });
  console.log(`Loadometry Playground at ${origin}`);
}
