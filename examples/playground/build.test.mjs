import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import artifact from "./published-artifact.json" with { type: "json" };

const buildScript = fileURLToPath(new URL("./build.mjs", import.meta.url));
const target = fileURLToPath(new URL("../../target/playground", import.meta.url));
const cachedArchive = fileURLToPath(
  new URL(`../../target/playground-package/${artifact.name}-${artifact.version}.tgz`, import.meta.url),
);
const denyFetch = "--import=data:text/javascript,globalThis.fetch=()=>{throw Error('Unexpected archive download')}";

function build({ archive, offline = false, typecheck = false } = {}) {
  const env = { ...process.env };
  if (archive === undefined) delete env.PLAYGROUND_ARCHIVE;
  else env.PLAYGROUND_ARCHIVE = archive;
  return spawnSync(process.execPath, [
    ...(offline ? [denyFetch] : []), buildScript, ...(typecheck ? ["--typecheck"] : []),
  ], { encoding: "utf8", env });
}

function expectSuccess(result) {
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stdout + result.stderr);
}

async function snapshot() {
  const files = (await readdir(target, { recursive: true, withFileTypes: true }))
    .filter((entry) => entry.isFile()).map(({ parentPath, name }) => join(parentPath, name)).sort();
  return Promise.all(files.map(async (path) => [path, await readFile(path)]));
}

test("verified published archive builds deterministically and supports offline reuse", async () => {
  expectSuccess(build());
  const original = await snapshot();
  assert.ok(original.length > 0);
  expectSuccess(build({ offline: true }));
  assert.deepEqual(await snapshot(), original);
  expectSuccess(build({ archive: cachedArchive, offline: true, typecheck: true }));
});

test("missing and modified explicit archives fail closed", async () => {
  const scratch = await mkdtemp(join(tmpdir(), "loadometry-playground-"));
  try {
    const before = await snapshot();
    const missing = build({ archive: join(scratch, "missing.tgz"), offline: true });
    assert.equal(missing.status, 1, missing.stderr);
    assert.match(missing.stderr, /ENOENT.*missing\.tgz/);

    const badPath = join(scratch, "modified.tgz");
    const bytes = await readFile(cachedArchive);
    await writeFile(badPath, bytes.subarray(1));
    const truncated = build({ archive: badPath, offline: true });
    assert.equal(truncated.status, 1, truncated.stderr);
    assert.match(truncated.stderr, /Published archive size/);

    bytes[0] ^= 1;
    await writeFile(badPath, bytes);
    const mismatched = build({ archive: badPath, offline: true });
    assert.equal(mismatched.status, 1, mismatched.stderr);
    assert.match(mismatched.stderr, /Published archive SHA-256/);
    assert.deepEqual(await snapshot(), before);
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
});
