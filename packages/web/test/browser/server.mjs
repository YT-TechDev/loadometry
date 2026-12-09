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
export const runtimeWasm = resolve(
  web,
  "../../target/web-wasm-orbit",
  wasmFile,
);
const benchmark =
  '<script type="module" src="/dist/test/browser/benchmark.js"></script>';

const privilegedSources = new Set([
  "/dist/src/browser-native.js",
  "/dist/src/browser.js",
  "/dist/src/svg-surface.js",
  "/dist/src/svg-prototype.js",
  "/dist/test/browser/svg-bootstrap.js",
  "/dist/test/browser/fixture-bootstrap.js",
  "/dist/test/browser/svg-control.js",
  "/dist/test/browser/runtime-bootstrap.js",
  "/dist/src/loader.js",
  "/dist/src/browser-loader.js",
  "/dist/src/orbit-surface.js",
  "/dist/src/catalog.js",
  "/dist/src/catalog-surface.js",
  "/dist/src/runtime-wasm.js",
]);

async function bootstrapScript(name) {
  const source = await readFile(resolve(dist, "private", name + ".js"), "utf8");
  if (source.toLowerCase().includes("</script"))
    throw new Error("Bootstrap cannot be inlined");
  return "<script>" + source + "</script>";
}

export async function startServer(port = 0, host = "127.0.0.1") {
  const server = http.createServer(async (request, response) => {
    const { pathname } = new URL(request.url, "http://localhost");
    try {
      const file = resolve(dist, `.${pathname.slice("/dist".length)}`);
      let body;
      let type;
      if (pathname === "/runtime") {
        const html = await readFile(
          new URL("./runtime-demo.html", import.meta.url),
          "utf8",
        );
        const script = await bootstrapScript("runtime");
        body = html.replace("<!-- loadometry-bootstrap -->", () => script);
        type = "text/html; charset=utf-8";
      } else if (pathname === "/svg" || pathname === "/svg-fixture") {
        const html = await readFile(
          new URL("./svg-demo.html", import.meta.url),
          "utf8",
        );
        const script = await bootstrapScript(
          pathname === "/svg" ? "demo" : "fixture",
        );
        body = html.replace("<!-- loadometry-bootstrap -->", () => script);
        type = "text/html; charset=utf-8";
      } else if (
        pathname === "/" ||
        pathname === "/host" ||
        pathname === "/conformance" ||
        pathname === "/measure"
      ) {
        const script =
          pathname === "/conformance" ? "" : await bootstrapScript("fixture");
        body = `<!doctype html><meta charset="utf-8"><title>Loadometry Phase 4A fixture</title>${script}${
          pathname === "/" ? benchmark : ""
        }`;
        type = "text/html; charset=utf-8";
      } else if (
        pathname.startsWith("/dist/") &&
        file.startsWith(dist + sep) &&
        file.endsWith(".js") &&
        !file.startsWith(resolve(dist, "private") + sep) &&
        !privilegedSources.has("/dist/" + file.slice(dist.length + 1))
      ) {
        body = await readFile(file);
        type = "text/javascript";
      } else if (pathname === "/wasm/runtime.wasm") {
        body = await readFile(runtimeWasm);
        type = "application/wasm";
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
