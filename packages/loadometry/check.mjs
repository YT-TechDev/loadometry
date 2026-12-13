// Checks a packed development or publication tarball (acceptance item 11).
// Usage: node packages/loadometry/check.mjs [--publication] <tarball>
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual, parseArgs } from "node:util";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import published from "../../examples/playground/published-artifact.json" with { type: "json" };
import { checkDocuments } from "./capabilities.mjs";
import sourcePackage from "./package.json" with { type: "json" };

export const allowlist = [
  "package/LICENSE",
  "package/LOADOMETRY-AGENTS.md",
  "package/README.md",
  "package/dist/index.d.ts",
  "package/dist/index.js",
  "package/docs/api-reference.md",
  "package/docs/capabilities.json",
  "package/docs/integration.md",
  "package/docs/presets.md",
  "package/package.json",
  "package/schema/config.schema.json",
];

const denied = [
  /(^|\/)research\//,
  /(^|\/)tests?\//,
  /(^|\/)fixtures?\//,
  /(^|\/)src\//,
  /(^|\/)node_modules\//,
  /\.ts$/,
  /\.rs$/,
  /(^|\/)Cargo\./,
  /\.map$/,
  /(^|\/)\.env/,
  /(^|\/)\.npmrc$/,
  /\.pem$/,
  /\.key$/,
  /credential/i,
  /token/i,
  /\.wasm$/,
];
const expected = {
  name: "loadometry",
  description: "Geometry in Motion: lightweight, framework-independent 3D loading motion for the Web.",
  license: "MIT",
  type: "module",
  main: "./dist/index.js",
  types: "./dist/index.d.ts",
  sideEffects: false,
  exports: {
    ".": { types: "./dist/index.d.ts", default: "./dist/index.js" },
    "./package.json": "./package.json",
  },
  files: ["dist", "LOADOMETRY-AGENTS.md", "docs", "schema"],
};

export async function checkTarball(tarball, { publication = false, version = sourcePackage.version } = {}) {
  if (publication && !/^0\.1\.(0|[1-9][0-9]*)$/.test(version))
    throw new Error("publication version is outside the 0.1.x release series");
  const problems = [];
  const listing = execFileSync("tar", ["-tvzf", tarball], { encoding: "utf8" })
    .trim()
    .split("\n");
  const files = [];
  for (const line of listing) {
    const kind = line[0];
    const path = line.split(/\s+/).at(-1);
    if (kind !== "-") problems.push(`not a regular file: ${line}`);
    files.push(path);
  }
  files.sort();
  // Only the exact, immutable Playground archive predates the index.
  const historical = publication && version === published.version &&
    createHash("sha256").update(await readFile(tarball)).digest("hex") === published.sha256.tarball;
  const expectedFiles = historical
    ? allowlist.filter((file) => file !== "package/docs/capabilities.json")
    : allowlist;
  if (JSON.stringify(files) !== JSON.stringify(expectedFiles))
    problems.push(
      `file list ${JSON.stringify(files)} differs from the allowlist`,
    );
  for (const file of files) {
    if (file === "package/dist/index.d.ts") continue;
    for (const pattern of denied)
      if (pattern.test(file)) problems.push(`denied path ${file} (${pattern})`);
  }

  const pkg = JSON.parse(
    execFileSync("tar", ["-xOzf", tarball, "package/package.json"], {
      encoding: "utf8",
    }),
  );
  const metadata = {
    ...expected,
    ...(publication && {
      repository: {
        type: "git",
        url: "https://github.com/YT-TechDev/loadometry",
        directory: "packages/loadometry",
      },
    }),
    version: publication ? version : "0.1.0-dev.0",
    private: !publication,
  };
  for (const [key, value] of Object.entries(metadata))
    if (!isDeepStrictEqual(pkg[key], value))
      problems.push(`package.json ${key} is ${JSON.stringify(pkg[key])}`);
  // The complete metadata allowlist excludes scripts, dependencies and registry overrides.
  for (const key of Object.keys(pkg))
    if (!Object.hasOwn(metadata, key))
      problems.push(`package.json declares unexpected field ${key}`);

  if (!historical && problems.length === 0) {
    const read = (file) => execFileSync("tar", ["-xOzf", tarball, `package/${file}`], { encoding: "utf8" });
    checkDocuments(pkg.version, read("LOADOMETRY-AGENTS.md"), read("docs/capabilities.json"));
  }

  const entry = execFileSync("tar", [
    "-xOzf",
    tarball,
    "package/dist/index.js",
  ]);
  const text = entry.toString("latin1");
  if (text.includes("sourceMappingURL"))
    problems.push("entry references a source map");
  if (text.includes("__loadometryTest"))
    problems.push("entry contains the test probe");
  if (
    /\brequire\(|\bmodule\.exports\b|\bexports\./.test(text) ||
    !/\bexport\s*\{/.test(text)
  )
    problems.push("entry is not ESM-only");

  if (problems.length > 0)
    throw new Error(`package check failed:\n- ${problems.join("\n- ")}`);
  return { files, version: pkg.version };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { values, positionals } = parseArgs({
    options: { publication: { type: "boolean" } },
    allowPositionals: true,
  });
  if (positionals.length !== 1)
    throw new Error("usage: node check.mjs [--publication] <tarball>");
  console.log(JSON.stringify(await checkTarball(positionals[0], values), null, 2));
}
