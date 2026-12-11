import { recomputeStatistics, type EnvironmentSnapshot, type MeasurementRecord } from "./evidence.ts";
import { equalJson } from "./schema.ts";
import { statistics, type SampleStatistics } from "./statistics.ts";
import type { EvidenceValidation } from "./validate.ts";

type ValidEvidence = Extract<EvidenceValidation, { valid: true }>;

export function trialStatistics(record: MeasurementRecord) {
  return {
    ...recomputeStatistics(record),
    createCallMs: statistics(record.raw.instances.map((item) => item.createCallMs)),
    destroyCallMs: statistics(record.raw.teardown.map((item) => item.destroyCallMs)),
  };
}

function conditions({ timestamp: _timestamp, timeOrigin: _timeOrigin, ...snapshot }: EnvironmentSnapshot) {
  return snapshot;
}

function summarizeTrials(samples: readonly SampleStatistics[]) {
  const available = (key: "median" | "p95" | "p99") =>
    statistics(samples.flatMap((sample) => sample[key] === null ? [] : [sample[key]])).median;
  return {
    trialsWithSamples: samples.filter(({ sampleCount }) => sampleCount > 0).length,
    medianOfTrialMedians: available("median"),
    medianOfTrialP95s: available("p95"),
    medianOfTrialP99s: available("p99"),
  };
}

export function compareTrials(trials: readonly ValidEvidence[]) {
  if (trials.length < 2) return { compatible: false as const, issues: ["Comparison requires at least two trials."] };
  const first = trials[0].record;
  const reference = conditions(first.environment.start);
  const captures = new Set<string>();
  const issues: string[] = [];
  for (const [index, { record, completeness }] of trials.entries()) {
    const trial = `Trial ${index + 1}`;
    if (completeness !== "complete") issues.push(`${trial} is partial or has cleanup diagnostics.`);
    const { callbackClock } = record.raw;
    if (!callbackClock) {
      issues.push(`${trial} is missing raw.callbackClock for callback-window corroboration.`);
    } else if (callbackClock.timelineEndMs === null) {
      issues.push(`${trial} cannot be compared because the document timeline boundary (raw.callbackClock.timelineEndMs) is unavailable.`);
    }
    if (!equalJson(record.artifact, first.artifact)) issues.push(`${trial} has a different artifact identity.`);
    if (!equalJson(record.parameters, first.parameters)) issues.push(`${trial} has different workload parameters.`);
    const snapshots = [record.environment.start, ...record.raw.events.map((event) => event.environment),
      record.environment.end];
    if (snapshots.some((snapshot) => snapshot.visibility !== "visible" || !snapshot.focused ||
        !equalJson(conditions(snapshot), reference))) issues.push(`${trial} has different or non-foreground environment conditions.`);
    if ((record.raw.longTasks === null) !== (first.raw.longTasks === null) ||
        Boolean(record.raw.packageResources.length) !== Boolean(first.raw.packageResources.length)) {
      issues.push(`${trial} has different observed API availability.`);
    }
    const capture = JSON.stringify([record.environment.start.timeOrigin, record.timing.start, record.timing.end]);
    if (captures.has(capture)) issues.push(`${trial} duplicates a trial's clock origin and timing boundaries.`);
    captures.add(capture);
  }
  if (issues.length) return { compatible: false as const, issues };

  const perTrial = trials.map(({ record }) => trialStatistics(record));
  return {
    compatible: true as const,
    trialCount: trials.length,
    summary: {
      callbackIntervalsMs: summarizeTrials(perTrial.map((item) => item.callbackIntervalsMs)),
      observedSubmissionMs: summarizeTrials(perTrial.map((item) => item.observedSubmissionMs)),
      createCallMs: summarizeTrials(perTrial.map((item) => item.createCallMs)),
      destroyCallMs: summarizeTrials(perTrial.map((item) => item.destroyCallMs)),
    },
    limitations: [
      "Compatibility covers recorded fields. Confirm exact browser build, device, power, cache preparation and other unrecorded conditions independently.",
    ],
  };
}
