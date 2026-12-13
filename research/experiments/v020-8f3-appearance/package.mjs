// Extracts the built publication tarball (target/package) into a private
// temporary directory, so these studies never disturb the acceptance
// runners' shared extraction.
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { out } from "../../../packages/loadometry/test/package.mjs";

export async function privatePackage() {
  const manifest = JSON.parse(await readFile(`${out}manifest.json`, "utf8"));
  const dir = await mkdtemp(join(tmpdir(), "loadometry-8f3-"));
  execFileSync("tar", ["-xzf", `${out}${manifest.tarball.file}`, "-C", dir]);
  return { manifest, dir: `${dir}/package/` };
}
