// Locates the built package artifacts and extracts the packed tarball, so
// acceptance tests load the actual packed bytes rather than repository sources.
import { execFileSync } from "node:child_process";
import { mkdir, readFile, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

export const root = fileURLToPath(new URL("../../../", import.meta.url));
export const out = `${root}target/package/`;
export const requireWeb = createRequire(`${root}packages/web/package.json`);

/** Extracts the packed tarball once; returns the extracted package directory. */
export async function extracted() {
  const manifest = JSON.parse(await readFile(`${out}manifest.json`, "utf8"));
  const dir = `${out}extracted/`;
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
  execFileSync("tar", ["-xzf", `${out}${manifest.tarball.file}`, "-C", dir]);
  return { manifest, dir: `${dir}package/`, testEntry: `${out}test/index.js` };
}
