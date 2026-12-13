// Static acceptance server. Two listeners give two origins on 127.0.0.1.
// Routes:
//   /pkg/...            extracted packed tarball (production package bytes)
//   /test-build/...     acceptance build with the test probe (never packaged)
//   /baseline/index.js  optional pre-S-1 reference bundle (--baseline)
//   /pages/...          harness scripts and styles
//   /example/...        examples/camera-interaction (application-owned input)
//   /page?script=&pkg=&csp=&cache=   generated HTML page
import { readFile } from "node:fs/promises";
import http from "node:http";
import { extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const pages = fileURLToPath(new URL("./pages/", import.meta.url));
const example = fileURLToPath(
  new URL("../../../examples/camera-interaction/", import.meta.url),
);
const types = {
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".html": "text/html; charset=utf-8",
};

/** Content Security Policies applied to generated pages. */
export function policy(name, origins) {
  const frames = origins.join(" ");
  switch (name) {
    case "none":
      return undefined;
    case "strict":
      return `default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; img-src 'self'; connect-src 'self'; frame-src ${frames}; base-uri 'none'; form-action 'none'`;
    case "no-wasm":
      return `default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-src ${frames}; base-uri 'none'`;
    default:
      throw new Error(`unknown policy ${name}`);
  }
}

function within(root, path) {
  const base = resolve(root);
  const file = resolve(base, `.${path}`);
  if (file !== base && !file.startsWith(base + sep))
    throw new Error("path escapes its root");
  return file;
}

export async function startServer({ packageDir, testBuildDir, baseline }) {
  const origins = [];
  const handler = async (request, response) => {
    const url = new URL(request.url, "http://127.0.0.1");
    const path = url.pathname;
    try {
      let body;
      let type;
      const headers = {};
      if (path === "/page") {
        const script = url.searchParams.get("script") ?? "harness";
        if (!/^[a-z-]+$/.test(script)) throw new Error("bad script");
        const csp = policy(url.searchParams.get("csp") ?? "none", origins);
        if (csp) headers["content-security-policy"] = csp;
        if (url.searchParams.get("cache") === "no-store")
          headers["cache-control"] = "no-store";
        const query = url.searchParams.toString();
        body = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${script}</title><link rel="stylesheet" href="/pages/page.css"></head><body><script type="module" src="/pages/${script}.js?${query.replaceAll("&", "&amp;")}"></script></body></html>`;
        type = types[".html"];
      } else if (path === "/blank") {
        body = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>blank</title></head><body>blank</body></html>`;
        type = types[".html"];
      } else {
        let file;
        if (path.startsWith("/pkg/")) file = within(packageDir, path.slice(4));
        else if (path.startsWith("/test-build/"))
          file = within(testBuildDir, path.slice(11));
        else if (path === "/baseline/index.js" && baseline) file = baseline;
        else if (path.startsWith("/pages/"))
          file = within(pages, path.slice(6));
        else if (path.startsWith("/example/"))
          file = within(example, path.slice(8));
        else throw new Error("not found");
        body = await readFile(file);
        type = types[extname(file)] ?? "application/octet-stream";
      }
      response.writeHead(200, { "content-type": type, ...headers });
      response.end(body);
    } catch {
      response.writeHead(404, { "content-type": "text/plain" });
      response.end("not found");
    }
  };
  const listen = () =>
    new Promise((resolveListen) => {
      const server = http.createServer(handler);
      server.listen(0, "127.0.0.1", () => resolveListen(server));
    });
  const servers = [await listen(), await listen()];
  for (const server of servers)
    origins.push(`http://127.0.0.1:${server.address().port}`);
  return {
    origins,
    close: () =>
      Promise.all(
        servers.map((server) => new Promise((done) => server.close(done))),
      ),
  };
}
