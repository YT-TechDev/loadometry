// Shared helpers for the packed-package consumer fixtures. Each fixture is
// copied into a disposable project outside the repository, which installs the
// actual packed tarball and the pinned consumer tools from the registry.
// Nothing is added to the repository's package manifests or lockfiles.
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import http from "node:http";
import { tmpdir } from "node:os";
import { extname, join, normalize, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { out, root } from "../package.mjs";

export { out, root };
export const here = fileURLToPath(new URL("./", import.meta.url));

/** Pinned consumer tool versions, installed only into scratch projects. */
export const pinned = {
  vite: "8.4.2",
  ajv: "8.20.0",
  react: "19.3.1",
  "react-dom": "19.3.1",
  next: "16.5.1",
  typescript: "5.9.3",
  "@types/react": "19.3.3",
  "@types/react-dom": "19.3.0",
  "@types/node": "24.19.4",
};

/** Repository-pinned tools used without installing them into the scratch. */
export const tsc = `${root}packages/web/node_modules/.bin/tsc`;
export const esbuild = `${root}packages/web/node_modules/.bin/esbuild`;

export function args() {
  const argv = process.argv.slice(2);
  const value = (name) => {
    const index = argv.indexOf(name);
    return index >= 0 ? argv[index + 1] : undefined;
  };
  return {
    engines: value("--engines")?.split(",") ?? [
      "chromium",
      "firefox",
      "webkit",
    ],
    out: value("--out"),
  };
}

/** A scratch directory that is guaranteed to lie outside the repository. */
export function scratch(name) {
  const base = resolve(
    process.env.LOADOMETRY_5B_SCRATCH ??
      join(tmpdir(), "loadometry-5b-consumers"),
  );
  const dir = join(base, name);
  const rel = relative(resolve(root), dir);
  if (!rel.startsWith("..") && !rel.startsWith("/"))
    throw new Error(`Scratch ${dir} lies inside the repository`);
  return dir;
}

export const sha256 = (bytes) =>
  createHash("sha256").update(bytes).digest("hex");

/**
 * Creates a fresh project, copies fixture files and installs the packed
 * tarball with the given tools. Returns the installed package identity.
 */
export async function project(
  dir,
  files,
  tools,
  packageJson = { type: "module", private: true },
) {
  const manifest = JSON.parse(await readFile(`${out}manifest.json`, "utf8"));
  const tarball = `${out}${manifest.tarball.file}`;
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
  for (const [from, to] of files)
    await cp(join(here, from), join(dir, to), { recursive: true });
  await writeFile(
    join(dir, "package.json"),
    `${JSON.stringify(packageJson, null, 2)}\n`,
  );
  const specs = Object.entries(tools).map(
    ([name, version]) => `${name}@${version}`,
  );
  execFileSync(
    "npm",
    [
      "install",
      "--no-audit",
      "--no-fund",
      "--ignore-scripts",
      "--save-exact",
      tarball,
      ...specs,
    ],
    {
      cwd: dir,
      stdio: "pipe",
      env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1" },
    },
  );
  const installed = join(dir, "node_modules/loadometry/");
  const entry = await readFile(`${installed}dist/index.js`);
  const declarations = await readFile(`${installed}dist/index.d.ts`);
  const identity = {
    tarball: manifest.tarball.file,
    tarballSha256: sha256(await readFile(tarball)),
    entrySha256: sha256(entry),
    declarationsSha256: sha256(declarations),
  };
  if (identity.tarballSha256 !== manifest.tarball.sha256)
    throw new Error("Tarball differs from the manifest");
  if (identity.entrySha256 !== manifest.entry.sha256)
    throw new Error("Installed entry differs from the packed entry");
  if (identity.declarationsSha256 !== manifest.declarations.sha256)
    throw new Error("Installed declarations differ");
  const versions = {};
  for (const name of Object.keys(tools)) {
    versions[name] = JSON.parse(
      await readFile(join(dir, "node_modules", name, "package.json"), "utf8"),
    ).version;
  }
  return { dir, identity, versions };
}

const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
};

export function serveStatic(base) {
  const server = http.createServer(async (request, response) => {
    let path = normalize(
      decodeURIComponent(new URL(request.url, "http://x").pathname),
    );
    if (path.endsWith("/")) path += "index.html";
    const file = join(base, path);
    if (relative(base, file).startsWith(".."))
      return response.writeHead(404).end();
    try {
      const body = await readFile(file);
      response
        .writeHead(200, {
          "Content-Type": types[extname(path)] ?? "application/octet-stream",
        })
        .end(body);
    } catch {
      response.writeHead(404).end();
    }
  });
  return new Promise((done) =>
    server.listen(0, "127.0.0.1", () =>
      done({
        origin: `http://127.0.0.1:${server.address().port}`,
        close: () => server.close(),
      }),
    ),
  );
}

/**
 * Starts a long-running command in its own process group and waits until
 * `origin` answers. `close()` stops the whole group.
 */
export async function serve(
  command,
  argv,
  { cwd, port, env = {}, timeout = 60_000 },
) {
  const child = spawn(command, argv, {
    cwd,
    stdio: ["ignore", "pipe", "pipe"],
    detached: true,
    env: { ...process.env, ...env },
  });
  let output = "";
  child.stdout.on("data", (chunk) => (output += chunk));
  child.stderr.on("data", (chunk) => (output += chunk));
  const close = () => {
    try {
      process.kill(-child.pid);
    } catch {}
  };
  const origin = `http://127.0.0.1:${port}`;
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (child.exitCode !== null) break;
    try {
      await fetch(origin, { signal: AbortSignal.timeout(2000) });
      return { origin, close, output: () => output };
    } catch {
      await new Promise((done) => setTimeout(done, 100));
    }
  }
  close();
  throw new Error(
    `${command} ${argv.join(" ")} did not start: ${output.slice(-2000)}`,
  );
}

export const freePort = () =>
  new Promise((done) => {
    const server = http.createServer();
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => done(port));
    });
  });

export async function save(dir, file, report) {
  if (!dir) return;
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, file), `${JSON.stringify(report, null, 2)}\n`);
}
