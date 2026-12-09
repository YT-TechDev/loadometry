// Loopback fixture server for the D4 measurement page. It serves the same
// orbit-d1 Wasm artifact and the inlined trusted bootstrap.
import { readFile } from "node:fs/promises";
import http from "node:http";
import { fileURLToPath } from "node:url";
import { out, root } from "./build.mjs";

const here = fileURLToPath(new URL("./", import.meta.url));
export const runtimeWasm = `${root}target/web-wasm-orbit/wasm32-unknown-unknown/release/loadometry_web_experiment.wasm`;

export async function startServer({ wasmCache = "no-store" } = {}) {
  const page = await readFile(`${here}index.html`, "utf8");
  const scripts = {};
  for (const name of ["plain", "probe", "canvas", "canvas-probe", "attrcache", "attrcache-probe", "modshare", "modshare-probe"])
    scripts[name] = await readFile(`${out}${name}.js`, "utf8");
  const wasm = await readFile(runtimeWasm);
  let wasmRequests = 0;
  const isolation = {
    "Cross-Origin-Opener-Policy": "same-origin",
    "Cross-Origin-Embedder-Policy": "require-corp",
    "Cross-Origin-Resource-Policy": "same-origin",
  };
  const server = http.createServer(async (request, response) => {
    const url = new URL(request.url, "http://localhost");
    try {
      if (url.pathname === "/d4") {
        const requested = url.searchParams.get("variant");
        const variant = Object.hasOwn(scripts, requested) ? requested : "plain";
        const body = page.replace(
          "<!-- loadometry-bootstrap -->",
          () => `<script>${scripts[variant]}</script>`,
        );
        response
          .writeHead(200, {
            "Content-Type": "text/html; charset=utf-8",
            "Cache-Control": "no-store",
            ...isolation,
          })
          .end(body);
      } else if (url.pathname === "/d4/app.js") {
        response
          .writeHead(200, {
            "Content-Type": "text/javascript",
            "Cache-Control": "no-store",
            ...isolation,
          })
          .end(await readFile(`${here}app.js`));
      } else if (url.pathname === "/wasm/runtime.wasm") {
        wasmRequests++;
        response
          .writeHead(200, {
            "Content-Type": "application/wasm",
            "Cache-Control": wasmCache,
            ...isolation,
          })
          .end(wasm);
      } else response.writeHead(404).end();
    } catch {
      response.writeHead(500).end();
    }
  });
  server.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  return {
    origin: `http://127.0.0.1:${server.address().port}`,
    wasmRequests: () => wasmRequests,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}
