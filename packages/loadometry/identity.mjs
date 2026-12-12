// Compares two clean package builds made at different checkout paths
// (ADR-0009 artifact identity, Phase 5B acceptance item 12).
// Usage: node packages/loadometry/identity.mjs <checkoutA> <checkoutB>
// Each checkout must have run the package builder in the same mode.
//
// Reproducibility failures (bytes, manifest, embedded Wasm, npm integrity,
// file lists, toolchain) always fail. Whether the runtime equals the fixed
// qualified record is reported separately as `qualifiedRuntime`; a candidate
// runtime that differs is reported UNQUALIFIED, and release verification
// (tools/release/release.sh verify-build) refuses any identity that is not
// qualified. The historical record itself is never rewritten here.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import development from "../../examples/playground/artifact.json" with { type: "json" };

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

async function artifacts(checkout) {
  const root = `${resolve(checkout)}/`;
  const out = `${root}target/package/`;
  const manifest = JSON.parse(await readFile(`${out}manifest.json`, "utf8"));
  const tarball = `${out}${manifest.tarball.file}`;
  const packed = (file) => execFileSync("tar", ["-xOzf", tarball, file]);
  return {
    root,
    manifest,
    bytes: {
      wasm: await readFile(
        `${root}target/wasm32-unknown-unknown/wasm-release/loadometry_wasm.wasm`,
      ),
      entry: packed("package/dist/index.js"),
      declarations: packed("package/dist/index.d.ts"),
      tarball: await readFile(tarball),
    },
  };
}

/** The base64 literal embedded in the entry, decoded. */
export function embeddedWasm(entry) {
  const literals =
    entry.toString("latin1").match(/"AGFzbQ[A-Za-z0-9+/=]+"/g) ?? [];
  if (literals.length !== 1)
    throw new Error("expected one embedded Wasm literal");
  return Buffer.from(literals[0].slice(1, -1), "base64");
}

export async function compare(checkoutA, checkoutB) {
  const a = await artifacts(checkoutA);
  const b = await artifacts(checkoutB);
  if (a.root === b.root)
    throw new Error("the two checkouts must be at different paths");
  const problems = [];
  const unqualified = new Set();
  const result = { paths: [a.root, b.root], artifacts: {} };
  for (const name of Object.keys(a.bytes)) {
    const hashes = [sha256(a.bytes[name]), sha256(b.bytes[name])];
    const identical = a.bytes[name].equals(b.bytes[name]);
    result.artifacts[name] = {
      sha256: hashes[0],
      bytes: a.bytes[name].length,
      identical,
    };
    if (!identical) problems.push(`${name} differs: ${hashes.join(" != ")}`);
  }
  for (const side of [a, b]) {
    const decoded = sha256(embeddedWasm(side.bytes.entry));
    if (decoded !== sha256(side.bytes.wasm))
      problems.push(
        `${side.root}: embedded Wasm differs from the release Wasm`,
      );
    for (const name of ["wasm", "entry", "declarations"]) {
      const hash = sha256(side.bytes[name]);
      if (hash !== side.manifest[name].sha256)
        problems.push(`${side.root}: ${name} differs from its manifest`);
      if (hash !== development.sha256[name])
        unqualified.add(name);
    }
    if (sha256(side.bytes.tarball) !== side.manifest.tarball.sha256)
      problems.push(`${side.root}: tarball differs from its manifest`);
    const integrity = `sha512-${createHash("sha512").update(side.bytes.tarball).digest("base64")}`;
    if (integrity !== side.manifest.tarball.integrity)
      problems.push(`${side.root}: tarball differs from its npm integrity`);
  }
  result.artifacts.tarball.integrity = a.manifest.tarball.integrity;
  const files = [a, b].map((side) =>
    JSON.stringify(side.manifest.tarball.files),
  );
  result.tarballFiles = a.manifest.tarball.files;
  if (files[0] !== files[1]) problems.push("tarball file lists differ");
  const toolchains = [a, b].map((side) =>
    JSON.stringify(side.manifest.toolchain),
  );
  result.toolchain = a.manifest.toolchain;
  if (toolchains[0] !== toolchains[1]) problems.push("toolchains differ");
  result.embeddedWasmMatches = !problems.some((problem) =>
    problem.includes("embedded"),
  );
  result.qualifiedRuntime = unqualified.size === 0;
  result.qualification = {
    record: "examples/playground/artifact.json",
    baseline: development.baseline,
    tree: development.tree,
    version: development.version,
    differs: [...unqualified].sort(),
  };
  if (problems.length > 0)
    throw new Error(`identity check failed:\n- ${problems.join("\n- ")}`);
  return result;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [checkoutA, checkoutB] = process.argv.slice(2);
  if (!checkoutA || !checkoutB)
    throw new Error("usage: node identity.mjs <checkoutA> <checkoutB>");
  const result = await compare(checkoutA, checkoutB);
  if (!result.qualifiedRuntime)
    console.error(
      `UNQUALIFIED candidate runtime: ${result.qualification.differs.join(", ")} ` +
        `differ from the qualified record (${result.qualification.record}). ` +
        "Reproducible across both checkouts; not releasable without independent " +
        "qualification and Owner approval.",
    );
  console.log(JSON.stringify(result, null, 2));
}
