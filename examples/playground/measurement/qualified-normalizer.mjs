import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import published from "../published-artifact.json" with { type: "json" };

const entry = new URL("../../../target/playground/vendor/loadometry.js", import.meta.url);

export async function loadQualifiedNormalizer() {
  const bytes = await readFile(entry).catch((error) => {
    if (error.code === "ENOENT") {
      throw new Error("Verified Playground entry unavailable. Build it with node examples/playground/build.mjs first.", { cause: error });
    }
    throw error;
  });
  if (createHash("sha256").update(bytes).digest("hex") !== published.sha256.entry) {
    throw new Error("Playground entry differs from the qualified ESM SHA-256. Rebuild the Playground.");
  }
  // Evaluate the same self-contained ESM bytes that were hashed above.
  const { normalizeConfig } = await import(`data:text/javascript;base64,${bytes.toString("base64")}`);
  return normalizeConfig;
}
