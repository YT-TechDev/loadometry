import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { arch, cpus, platform, release } from "node:os";
import { resolve } from "node:path";
import { brotliCompressSync, constants, gzipSync } from "node:zlib";
import { conformanceWasm, dist, ordinaryWasm } from "./server.mjs";

export async function measure(launch, origin) {
  const trials = [];
  const used = new Set([
    "/dist/test/browser/benchmark.js",
    "/wasm/conformance.wasm",
  ]);
  for (let pair = 1; pair <= 5; pair++) {
    const order = pair % 2 ? ["wasm", "typescript"] : ["typescript", "wasm"];
    for (const backend of order) {
      const browser = await launch();
      try {
        const page = await browser.newPage({
          viewport: { width: 1200, height: 900 },
          deviceScaleFactor: 1,
          reducedMotion: "no-preference",
        });
        await page.goto(`${origin}/measure`);
        const counts = pair % 2 ? [1, 8, 32] : [32, 8, 1];
        const result = await page.evaluate(
          async ({ backend, counts }) => {
            const { run } = await import("/dist/test/browser/benchmark.js");
            return run(backend, counts);
          },
          { backend, counts },
        );
        for (const resource of result.resources) used.add(resource.path);
        trials.push({ pair, browser: browser.version(), ...result });
      } finally {
        await browser.close();
      }
    }
  }
  const artifacts = {};
  for (const path of [...used].sort()) {
    const file =
      path === "/wasm/ordinary.wasm"
        ? ordinaryWasm
        : path === "/wasm/conformance.wasm"
          ? conformanceWasm
          : resolve(dist, `.${path.slice(5)}`);
    const bytes = await readFile(file);
    artifacts[path] = {
      sha256: createHash("sha256").update(bytes).digest("hex"),
      raw: bytes.length,
      gzip9: gzipSync(bytes, { level: 9 }).length,
      brotli11: brotliCompressSync(bytes, {
        params: { [constants.BROTLI_PARAM_QUALITY]: 11 },
      }).length,
    };
  }
  for (const trial of trials) {
    if (
      trial.backend === "wasm" &&
      trial.stages.sha256 !== artifacts["/wasm/ordinary.wasm"].sha256
    ) {
      throw new Error(
        "The compiled browser bytes differ from the measured file",
      );
    }
    for (const resource of trial.resources) {
      const file = artifacts[resource.path];
      if (file && file.raw !== resource.encodedBodySize)
        throw new Error("Encoded HTTP body differs from fixture file");
    }
  }
  return {
    host: {
      platform: platform(),
      release: release(),
      arch: arch(),
      cpu: cpus()[0]?.model,
      logicalCpus: cpus().length,
    },
    method:
      "5 alternating pairs, fresh Chromium process per arm, loopback no-store, 8 frame gaps per warm remount, 256 microbatch calls per instance",
    artifacts,
    trials,
  };
}
