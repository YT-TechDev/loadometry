// Loopback server for the Phase 5A delivery harness and CSP probe.
// Every response is no-store. Measurement pages are cross-origin isolated
// for timer resolution. CSP pages receive the named policy header.
import { readFile } from "node:fs/promises";
import http from "node:http";
import { extname, normalize } from "node:path";
import { here, out } from "./build.mjs";

export const policies = {
  none: undefined,
  "default-self": "default-src 'self'",
  "wasm-strict-style": "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'",
  "wasm-style-attr":
    "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src-attr 'unsafe-inline'",
  "wasm-style-inline":
    "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'",
  "no-connect":
    "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; connect-src 'none'",
  "trusted-types":
    "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; require-trusted-types-for 'script'; trusted-types 'none'",
};

const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".wasm": "application/wasm",
  ".json": "application/json",
  ".css": "text/css",
};

const isolation = {
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Embedder-Policy": "require-corp",
  "Cross-Origin-Resource-Policy": "same-origin",
};

export async function startServer() {
  const requests = [];
  const server = http.createServer(async (request, response) => {
    const url = new URL(request.url, "http://localhost");
    requests.push(url.pathname);
    let file;
    if (url.pathname === "/app") file = `${here}pages/app.html`;
    else if (url.pathname === "/csp") file = `${here}pages/csp.html`;
    else if (url.pathname.startsWith("/pages/"))
      file = `${here}${normalize(url.pathname).slice(1)}`;
    else if (url.pathname.startsWith("/harness/"))
      file = `${out}${normalize(url.pathname).slice(1)}`;
    else if (url.pathname.startsWith("/pkg/"))
      file = `${out}pkg-${normalize(url.pathname).slice(5)}`;
    if (!file || file.includes("..")) return response.writeHead(404).end();
    const policy = policies[url.searchParams.get("csp") ?? ""];
    try {
      const body = await readFile(file);
      const headers = {
        "Content-Type": types[extname(file)] ?? "application/octet-stream",
        "Cache-Control": "no-store",
        ...isolation,
      };
      // CSP governs the document; subresources inherit it from the page.
      if (url.pathname === "/csp" && policy)
        headers["Content-Security-Policy"] = policy;
      response.writeHead(200, headers).end(body);
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  return { origin: `http://127.0.0.1:${port}`, server, requests };
}

if (process.argv[1]?.endsWith("server.mjs")) {
  const { origin } = await startServer();
  console.log(`Serving ${origin}/app and ${origin}/csp?csp=<policy>`);
}
