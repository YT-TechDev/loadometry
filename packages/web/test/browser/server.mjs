import { readFile } from "node:fs/promises";
import http from "node:http";
import { resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const web = fileURLToPath(new URL("../../", import.meta.url));
export const dist = resolve(web, "dist");
const wasmFile =
  "wasm32-unknown-unknown/release/loadometry_web_experiment.wasm";
export const ordinaryWasm = resolve(web, "../../target/web-wasm", wasmFile);
export const conformanceWasm = resolve(
  web,
  "../../target/web-wasm-conformance",
  wasmFile,
);
const benchmark =
  '<script type="module" src="/dist/test/browser/benchmark.js"></script>';

export async function startServer(port = 0, host = "127.0.0.1") {
  const server = http.createServer(async (request, response) => {
    const { pathname } = new URL(request.url, "http://localhost");
    try {
      const file = resolve(dist, `.${pathname.slice("/dist".length)}`);
      let body;
      let type;
      if (pathname === "/svg") {
        body = await readFile(new URL("./svg-demo.html", import.meta.url));
        type = "text/html; charset=utf-8";
      } else if (
        pathname === "/" ||
        pathname === "/host" ||
        pathname === "/conformance" ||
        pathname === "/measure"
      ) {
        body = `<!doctype html><meta charset="utf-8"><title>Loadometry Phase 4A fixture</title>${
          pathname === "/" ? benchmark : ""
        }`;
        type = "text/html; charset=utf-8";
      } else if (
        pathname.startsWith("/dist/") &&
        file.startsWith(dist + sep) &&
        file.endsWith(".js")
      ) {
        body = await readFile(file);
        type = "text/javascript";
      } else if (
        pathname === "/wasm/ordinary.wasm" ||
        pathname === "/wasm/conformance.wasm"
      ) {
        body = await readFile(
          pathname.includes("ordinary") ? ordinaryWasm : conformanceWasm,
        );
        type = "application/wasm";
      } else {
        response.writeHead(404).end();
        return;
      }
      response
        .writeHead(200, { "Content-Type": type, "Cache-Control": "no-store" })
        .end(body);
    } catch {
      response.writeHead(404).end();
    }
  });
  server.listen(port, host);
  await new Promise((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  return {
    origin: `http://${host}:${server.address().port}`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}
