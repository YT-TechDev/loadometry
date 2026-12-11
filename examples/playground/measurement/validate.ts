import type { normalizeConfig } from "loadometry";
import phase5e from "../artifact.json" with { type: "json" };
import published from "../published-artifact.json" with { type: "json" };
import { callbackIntervals, recomputeStatistics, type MeasurementRecord } from "./evidence.ts";
import { equalJson, evidenceSchemaIssue } from "./schema.ts";
import { parameterIssues } from "./workload.ts";

export type ArtifactSource = "historical Phase 5E" | "published v0.1.0";

export type EvidenceValidation =
  | { valid: false; errors: string[] }
  | { valid: true; record: MeasurementRecord; artifactSource: ArtifactSource;
      completeness: "complete" | "partial"; unavailable: string[]; warnings: string[] };

function matchesArtifact(record: MeasurementRecord, { baseline, tree, version, sha256 }: MeasurementRecord["artifact"]) {
  return equalJson(record.artifact, { baseline, tree, version, sha256 });
}

export function validateEvidence(input: unknown, normalize: typeof normalizeConfig): EvidenceValidation {
  const schemaIssue = evidenceSchemaIssue(input);
  if (schemaIssue) return { valid: false, errors: [schemaIssue] };

  const record = input as MeasurementRecord;
  const { raw, timing, parameters, outcome, environment } = record;
  const errors = parameterIssues(parameters);
  const artifactSource = matchesArtifact(record, published) ? "published v0.1.0"
    : matchesArtifact(record, phase5e) ? "historical Phase 5E" : null;
  if (!artifactSource) errors.push("artifact does not exactly match either recorded manifest");
  else if (record.artifact.sha256.entry !== published.sha256.entry) {
    errors.push("no qualified normalizer is available for this artifact entry");
  } else {
    try {
      if (!equalJson(parameters.config, normalize(parameters.config))) {
        errors.push("parameters.config differs from the qualified normalized configuration");
      }
    } catch (error) {
      errors.push(`parameters.config rejected by qualified normalizeConfig: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  const { start, allSubmitted, measurementStart, measurementEnd, end } = timing;
  const inRun = (time: number) => time >= start && time <= end;
  if (end < start || (allSubmitted !== null && !inRun(allSubmitted)) ||
      (measurementStart !== null && (allSubmitted === null || !inRun(measurementStart) ||
       measurementStart - allSubmitted < parameters.warmupMs)) ||
      (measurementEnd !== null && (measurementStart === null || !inRun(measurementEnd) ||
       measurementEnd - measurementStart < parameters.durationMs))) {
    errors.push("timing boundaries are out of order or shorter than the configured window");
  }
  let previousEvent = start;
  for (const [index, event] of raw.events.entries()) {
    if (!inRun(event.at) || event.at < previousEvent) errors.push(`raw.events[${index}].at is out of order`);
    previousEvent = event.at;
  }
  for (const snapshot of [environment.start, ...raw.events.map((event) => event.environment), environment.end]) {
    if (snapshot.timeOrigin !== environment.start.timeOrigin || !Number.isFinite(Date.parse(snapshot.timestamp))) {
      errors.push("environment snapshot has an inconsistent time origin or invalid timestamp");
    }
  }

  if (raw.instances.length > parameters.count || raw.teardown.length !== raw.instances.length) {
    errors.push("instance and teardown counts do not match the recorded workload");
  }
  let latestSubmission: number | null = null;
  let previousShow = start;
  for (const [index, instance] of raw.instances.entries()) {
    const { showRequestedAt, observedSubmittedAt, showCallMs, createCallMs, states } = instance;
    if (instance.index !== index || !inRun(showRequestedAt) || showRequestedAt < previousShow ||
        createCallMs > showRequestedAt - previousShow ||
        (showCallMs === undefined ? outcome.status !== "Failed" : showCallMs > end - showRequestedAt)) {
      errors.push(`raw.instances[${index}] has an invalid index or call timing`);
    }
    previousShow = showRequestedAt + (showCallMs ?? 0);
    let previousState = showRequestedAt;
    for (const state of states) {
      if (!inRun(state.observedAt) || state.observedAt < previousState) {
        errors.push(`raw.instances[${index}] state observation is out of order`);
      }
      previousState = state.observedAt;
    }
    if ((states.find((state) => state.status === "submitted")?.observedAt ?? null) !== observedSubmittedAt) {
      errors.push(`raw.instances[${index}] submission timestamp disagrees with its state observations`);
    }
    if (observedSubmittedAt !== null) latestSubmission = Math.max(latestSubmission ?? 0, observedSubmittedAt);
  }
  const submitted = latestSubmission !== null && raw.instances.length === parameters.count &&
    raw.instances.every((instance) => instance.observedSubmittedAt !== null);
  if (allSubmitted !== (submitted ? latestSubmission : null)) {
    errors.push("timing.allSubmitted disagrees with observed instance submissions");
  }

  const { callbackTimestampsMs, callbackClock } = raw;
  const intervals = callbackIntervals(callbackTimestampsMs);
  const lastStamp = callbackTimestampsMs.at(-1);
  if (intervals.some((interval) => interval < 0) || !equalJson(raw.intervalsMs, intervals) ||
      (measurementStart === null ? callbackTimestampsMs.length !== 0 : callbackTimestampsMs.length === 0) ||
      (measurementEnd !== null && !intervals.length)) {
    errors.push("callback timestamps or intervals are inconsistent with the measurement window");
  }
  if (callbackClock) {
    const { observedAtMs, timelineEndMs } = callbackClock;
    const followsWindow = measurementStart === null ? observedAtMs.length === 0 :
      observedAtMs[0] === measurementStart && observedAtMs.every((observed, index) => {
        const previous = observedAtMs[index - 1] ?? measurementStart;
        const final = measurementEnd !== null && index === observedAtMs.length - 1;
        return observed >= previous && observed <= (measurementEnd ?? end) &&
          (final ? observed === measurementEnd : observed - measurementStart < parameters.durationMs);
      });
    if (observedAtMs.length !== callbackTimestampsMs.length || !followsWindow) {
      errors.push("callback observation times are inconsistent with the performance.now() measurement boundaries");
    }
    if (timelineEndMs !== null && (lastStamp === undefined || lastStamp > timelineEndMs)) {
      errors.push("callback timestamp exceeds the document timeline at observation end or has no matching sample");
    }
  }
  if (raw.longTasks?.some(({ startTime, duration }) =>
    measurementStart === null || startTime >= end || startTime + duration <= measurementStart)) {
    errors.push("long task does not overlap the recorded observation window");
  }
  if (raw.packageResources.some(({ name, startTime, responseEnd, responseStart }) =>
    !/^https?:\/\/[^/]+\/vendor\/loadometry\.js$/.test(name) || startTime > end ||
    (responseEnd !== undefined && responseEnd !== 0 &&
      (responseEnd < startTime || responseEnd > end || (responseStart ?? 0) > responseEnd)))) {
    errors.push("package Resource Timing has an unexpected URL or timing");
  }
  if ((outcome.status === "Complete" && (measurementEnd === null ||
      raw.teardown.some((item) => item.before.status !== "submitted" ||
        item.after.status !== "destroyed" || !item.slotEmptyAfterDestroy))) ||
      (outcome.status === "Timed out" && allSubmitted !== null) ||
      (measurementEnd !== null && outcome.status !== "Complete" && outcome.status !== "Interrupted") ||
      (raw.instances.length !== parameters.count && outcome.status !== "Failed")) {
    errors.push("outcome disagrees with workload progress or teardown");
  }

  if (!errors.length && !equalJson(record.derived, recomputeStatistics(record))) {
    errors.push("derived statistics disagree with recomputation from raw observations");
  }
  if (errors.length || !artifactSource) return { valid: false, errors };

  const unavailable = [];
  const warnings = [];
  if (lastStamp !== undefined && !callbackClock) {
    unavailable.push("callback window corroboration for legacy v1");
    if (lastStamp > end) warnings.push("Legacy rAF timestamp exceeds timing.end. The record lacks a document timeline reading to verify the boundary.");
  } else if (lastStamp !== undefined && callbackClock?.timelineEndMs === null) {
    unavailable.push("document timeline at observation end");
  }
  if (!intervals.length) unavailable.push("callback intervals");
  if (latestSubmission === null) unavailable.push("observed submission latency");
  if (measurementStart === null) unavailable.push("actual warm-up and measurement duration");
  if (raw.longTasks === null) unavailable.push("Long Tasks");
  if (!raw.packageResources.length) unavailable.push("package Resource Timing");
  const cleanupIssues = raw.teardown.some((item) =>
    item.diagnostics.droppedCleanupCount > 0 || item.diagnostics.cleanup.length > 0);
  return { valid: true, record, artifactSource, unavailable, warnings,
    completeness: outcome.status === "Complete" && !cleanupIssues ? "complete" : "partial" };
}
