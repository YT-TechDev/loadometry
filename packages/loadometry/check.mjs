// Checks a packed `loadometry` tarball against the private package artifact
// allowlist (acceptance item 11). Reads the archive only; publishes nothing.
// Usage: node packages/loadometry/check.mjs <tarball>
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

export const allowlist = [
  "package/LICENSE",
  "package/LOADOMETRY-AGENTS.md",
  "package/README.md",
  "package/dist/index.d.ts",
  "package/dist/index.js",
  "package/docs/api-reference.md",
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
const installScripts = [
  "preinstall",
  "install",
  "postinstall",
  "prepare",
  "preprepare",
  "postprepare",
  "prepublish",
];
const dependencyFields = [
  "dependencies",
  "devDependencies",
  "peerDependencies",
  "optionalDependencies",
  "bundleDependencies",
  "bundledDependencies",
];
const expected = {
  name: "loadometry",
  type: "module",
  main: "./dist/index.js",
  types: "./dist/index.d.ts",
  sideEffects: false,
  private: true,
  exports: {
    ".": { types: "./dist/index.d.ts", default: "./dist/index.js" },
    "./package.json": "./package.json",
  },
  files: ["dist", "LOADOMETRY-AGENTS.md", "docs", "schema"],
};

export async function checkTarball(tarball) {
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
  if (JSON.stringify(files) !== JSON.stringify(allowlist))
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
  for (const [key, value] of Object.entries(expected))
    if (JSON.stringify(pkg[key]) !== JSON.stringify(value))
      problems.push(`package.json ${key} is ${JSON.stringify(pkg[key])}`);
  for (const field of dependencyFields)
    if (field in pkg) problems.push(`package.json declares ${field}`);
  for (const script of installScripts)
    if (pkg.scripts && script in pkg.scripts)
      problems.push(`package.json declares the ${script} script`);
  if ("publishConfig" in pkg)
    problems.push("package.json declares publishConfig");
  if (typeof pkg.version !== "string" || pkg.version === "")
    problems.push("package.json has no version");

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
  const tarball = process.argv[2];
  if (!tarball) throw new Error("usage: node check.mjs <tarball>");
  console.log(JSON.stringify(await checkTarball(tarball), null, 2));
}
