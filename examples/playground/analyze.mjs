import { readFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { compareTrials, trialStatistics } from "./measurement/compare.ts";
import { loadQualifiedNormalizer } from "./measurement/qualified-normalizer.mjs";
import { validateEvidence } from "./measurement/validate.ts";

async function main() {
  const { positionals: [mode, ...paths] } = parseArgs({ allowPositionals: true });
  if (!["validate", "compare"].includes(mode) || paths.length < (mode === "compare" ? 2 : 1)) {
    throw new Error("Usage: node examples/playground/analyze.mjs validate <record.json> [...]\n" +
      "       node examples/playground/analyze.mjs compare <trial-a.json> <trial-b.json> [...]");
  }
  const normalizeConfig = await loadQualifiedNormalizer();
  const results = [];
  for (const path of paths) {
    try {
      const validation = validateEvidence(JSON.parse(await readFile(path, "utf8")), normalizeConfig);
      results.push({ path, ...validation });
    } catch (error) {
      results.push({ path, valid: false, errors: [error.message] });
    }
  }
  const report = {
    trials: results.map(({ record, ...result }) => record ? {
      ...result,
      artifact: record.artifact, parameters: record.parameters, outcome: record.outcome,
      statistics: trialStatistics(record), skipped: record.skipped, limitations: record.limitations,
      teardown: {
        observations: record.raw.teardown.length,
        cleanupDiagnosticCount: record.raw.teardown.reduce((sum, item) => sum + item.diagnostics.cleanup.length, 0),
        droppedCleanupCount: record.raw.teardown.reduce((sum, item) => sum + item.diagnostics.droppedCleanupCount, 0),
      },
    } : result),
  };
  const malformed = results.some(({ valid }) => !valid);
  if (mode === "compare") {
    report.comparison = malformed
      ? { compatible: false, issues: ["Comparison requires valid evidence for every trial."] }
      : compareTrials(results);
  }
  console.log(JSON.stringify(report, null, 2));
  if (malformed || report.comparison?.compatible === false) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
