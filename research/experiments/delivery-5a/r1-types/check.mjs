// Phase 5A-R1 declaration consistency check. Extracts the normative
// declaration block from docs/specifications/public-api-5a.md and type-checks
// the P-8 cases with exactOptionalPropertyTypes on and off.
//   node research/experiments/delivery-5a/r1-types/check.mjs
// Writes research/evidence/phase-5a-r1/raw/declaration-check.json.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL("./", import.meta.url));
const root = fileURLToPath(new URL("../../../../", import.meta.url));
const work = `${root}target/delivery-5a-r1-types/`;
const spec = await readFile(`${root}docs/specifications/public-api-5a.md`, "utf8");
const section = spec.slice(spec.indexOf("## Declarations"));
const match = section.match(/```ts\n([\s\S]*?)```/);
if (!match) throw new Error("Declaration block not found");
const declaration = match[1];

await rm(work, { recursive: true, force: true });
await mkdir(work, { recursive: true });
await writeFile(`${work}loadometry.d.ts`, declaration);
for (const file of ["common.ts", "exact.ts", "loose.ts", "tsconfig.exact.json", "tsconfig.loose.json"])
  await cp(`${here}${file}`, `${work}${file}`);

const tsc = `${root}packages/web/node_modules/.bin/tsc`;
const result = {
  declarationSha256: createHash("sha256").update(declaration).digest("hex"),
  typescript: execFileSync(tsc, ["--version"], { encoding: "utf8" }).trim(),
};
for (const mode of ["exact", "loose"]) {
  try {
    execFileSync(tsc, ["-p", `tsconfig.${mode}.json`], { cwd: work, encoding: "utf8" });
    result[mode] = "pass";
  } catch (error) {
    result[mode] = `fail: ${error.stdout}`;
  }
}
await mkdir(`${root}research/evidence/phase-5a-r1/raw/`, { recursive: true });
await writeFile(`${root}research/evidence/phase-5a-r1/raw/declaration-check.json`, `${JSON.stringify(result, null, 2)}\n`);
console.log(JSON.stringify(result, null, 2));
