import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import http from "node:http";
import { resolve } from "node:path";
import { brotliCompressSync, constants, gzipSync } from "node:zlib";
import { dist, ordinaryWasm } from "../server.mjs";
import { buildMeasurement } from "./instrument.mjs";

export const sha256 = (body) => createHash("sha256").update(body).digest("hex");
const paths = [
  "/dist/test/browser/svg-demo.js",
  "/dist/experiments/wasm.js",
  "/dist/experiments/pose-input.js",
];
export const wasmPath = "/wasm/ordinary.wasm";
const read = (path) => readFile(new URL(path, import.meta.url));
const pageBody = (html, script) => {
  if (/<\/script/i.test(script)) throw new Error("Unsafe inline bundle");
  return Buffer.from(
    html.replace(
      "<!-- loadometry-bootstrap -->",
      () => `<script>${script}</script>`,
    ),
  );
};
const compress = (body) => ({
  identity: body,
  gzip: gzipSync(body, { level: 9 }),
  br: brotliCompressSync(body, {
    params: { [constants.BROTLI_PARAM_QUALITY]: 11 },
  }),
});
const sizes = ({ identity, gzip, br }) => ({
  raw: identity.length,
  gzip: gzip.length,
  brotli: br.length,
  sha256: sha256(identity),
});

export async function startPerformanceServer(port = 0, encoding = "identity") {
  const [demoHtml, demo, wasm, fixture, app, modules] = await Promise.all([
    read("../svg-demo.html"),
    readFile(resolve(dist, "private/demo.js")),
    readFile(ordinaryWasm),
    read("./fixture.html"),
    read("./app.mjs"),
    Promise.all(paths.map((path) => readFile(resolve(dist, path.slice(6))))),
  ]);
  const html = "text/html; charset=utf-8";
  const js = "text/javascript; charset=utf-8";
  const production = new Map([
    ["/svg", [html, compress(pageBody(demoHtml.toString(), demo.toString()))]],
    ...paths.map((path, index) => [path, [js, compress(modules[index])]]),
    [wasmPath, ["application/wasm", compress(wasm)]],
  ]);
  const graph = Object.fromEntries(
    [...production].map(([path, [, data]]) => [path, sizes(data)]),
  );
  graph["inline demo.js (part of /svg)"] = sizes(compress(demo));
  const fixtures = new Map([
    ["/performance-app.js", [js, app]],
    [
      "/performance-wasm.js",
      [js, Buffer.from(await buildMeasurement("cost", true))],
    ],
  ]);
  for (const mode of ["minimal", "cost", "ownership"]) {
    fixtures.set(`/performance/${mode}`, [
      html,
      pageBody(fixture.toString(), await buildMeasurement(mode)),
    ]);
  }
  const requests = [];
  const server = http.createServer((request, response) => {
    const url = new URL(request.url, "http://localhost");
    const path = url.pathname;
    const productionEntry = production.get(path);
    const fixtureEntry = fixtures.get(path);
    if (request.method !== "GET" || (!productionEntry && !fixtureEntry)) {
      response.writeHead(404).end();
      return;
    }
    const coding =
      productionEntry &&
      encoding !== "identity" &&
      request.headers["accept-encoding"]?.split(/,\s*/).includes(encoding)
        ? encoding
        : "identity";
    const [type, data] = productionEntry ?? fixtureEntry;
    const body = productionEntry ? data[coding] : data;
    const headers = {
      "Content-Type": type,
      "Cache-Control": "no-store",
      "Content-Length": body.length,
    };
    if (productionEntry) headers.Vary = "Accept-Encoding";
    if (coding !== "identity") headers["Content-Encoding"] = coding;
    requests.push({
      path,
      coding,
      headers,
      acceptedEncoding: request.headers["accept-encoding"] ?? null,
    });
    response.writeHead(200, headers).end(body);
  });
  await new Promise((done, fail) => {
    server.once("error", fail);
    server.listen(port, "127.0.0.1", done);
  });
  return {
    origin: `http://127.0.0.1:${server.address().port}`,
    graph,
    requests,
    close: () => new Promise((done) => server.close(done)),
  };
}
