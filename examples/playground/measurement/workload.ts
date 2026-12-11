import type { NormalizedMotionConfig } from "loadometry";

export const presets = ["block", "orbit", "helix", "crystal", "wave", "particle"] as const;
export const instanceCounts = [1, 2, 4, 8, 16, 32] as const;
export const slotSizesCssPx = [24, 32, 48, 64, 128, 256] as const;

export interface WorkloadParameters {
  config: NormalizedMotionConfig;
  count: number;
  /** Width and height of each square container, in CSS pixels. */
  slotSizeCssPx: number;
  delayMs: number;
  warmupMs: number;
  durationMs: number;
  submissionTimeoutMs: number;
}

export interface WorkloadDescriptor extends WorkloadParameters {
  repetitions: number;
}

type WorkloadInput = Omit<WorkloadDescriptor, "config" | "submissionTimeoutMs"> & {
  config: unknown;
};

export function defineWorkload(
  input: WorkloadInput,
  normalize: (config: unknown) => NormalizedMotionConfig,
): WorkloadDescriptor {
  const { config, count, slotSizeCssPx, delayMs, warmupMs, durationMs, repetitions } = input;
  const problems = parameterIssues({ count, slotSizeCssPx, delayMs, warmupMs, durationMs,
    submissionTimeoutMs: delayMs + 10000 });
  if (!Number.isSafeInteger(repetitions) || repetitions < 1) {
    problems.push("repetitions must be a positive safe integer");
  }
  if (problems.length) throw new RangeError(problems.join(", "));
  return { config: normalize(config), count, slotSizeCssPx, delayMs, warmupMs, durationMs,
    submissionTimeoutMs: delayMs + 10000, repetitions };
}

export function parameterIssues(parameters: Omit<WorkloadParameters, "config">): string[] {
  const { count, slotSizeCssPx, delayMs, warmupMs, durationMs, submissionTimeoutMs } = parameters;
  const issues = [];
  if (!instanceCounts.some((value) => value === count)) issues.push("count is outside the instance matrix");
  if (!slotSizesCssPx.some((value) => value === slotSizeCssPx)) issues.push("slotSizeCssPx is outside the container matrix");
  const limits = { delayMs: [delayMs, 0, 60000], warmupMs: [warmupMs, 0, 30000],
    durationMs: [durationMs, 100, 60000] };
  for (const [name, [value, min, max]] of Object.entries(limits)) {
    if (!Number.isInteger(value) || value < min || value > max) {
      issues.push(`${name} must be an integer in [${min}, ${max}]`);
    }
  }
  if (submissionTimeoutMs !== delayMs + 10000) issues.push("submissionTimeoutMs must equal delayMs + 10000");
  return issues;
}

export const regressionWorkloads = [
  { config: { preset: "block" }, count: 1, slotSizeCssPx: 64, delayMs: 80,
    warmupMs: 0, durationMs: 100, repetitions: 2 },
  { config: { preset: "helix" }, count: 32, slotSizeCssPx: 64, delayMs: 0,
    warmupMs: 100, durationMs: 400, repetitions: 1 },
] as const satisfies readonly WorkloadInput[];
