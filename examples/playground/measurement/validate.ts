import phase5e from "../artifact.json" with { type: "json" };
import published from "../published-artifact.json" with { type: "json" };
import { callbackIntervals, recomputeStatistics, type MeasurementRecord } from "./evidence.ts";
import { equalJson, evidenceSchemaIssue } from "./schema.ts";
import { parameterIssues } from "./workload.ts";

export type ArtifactSource = "historical Phase 5E" | "published v0.1.0";

export type EvidenceValidation =
  | { valid: false; errors: string[] }
  | { valid: true; record: MeasurementRecord; artifactSource: ArtifactSource;
      completeness: "complete" | "partial"; unavailable: string[] };

function matchesArtifact(record: MeasurementRecord, { baseline, tree, version, sha256 }: MeasurementRecord["artifact"]) {
  return equalJson(record.artifact, { baseline, tree, version, sha256 });
}

export function validateEvidence(input: unknown): EvidenceValidation {
  const schemaIssue = evidenceSchemaIssue(input);
  if (schemaIssue) return { valid: false, errors: [schemaIssue] };

  const record = input as MeasurementRecord;
  const { raw, timing, parameters, outcome, environment } = record;
  const errors = parameterIssues(parameters);
  const artifactSource = matchesArtifact(record, published) ? "published v0.1.0"
    : matchesArtifact(record, phase5e) ? "historical Phase 5E" : null;
  if (!artifactSource) errors.push("artifact does not exactly match either recorded manifest");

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

  const intervals = callbackIntervals(raw.callbackTimestampsMs);
  if (intervals.some((interval) => interval < 0) || !equalJson(raw.intervalsMs, intervals) ||
      (measurementStart === null ? raw.callbackTimestampsMs.length !== 0 : raw.callbackTimestampsMs.length === 0) ||
      (measurementEnd !== null && !intervals.length)) {
    errors.push("callback timestamps or intervals are inconsistent with the measurement window");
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
  if (!intervals.length) unavailable.push("callback intervals");
  if (latestSubmission === null) unavailable.push("observed submission latency");
  if (measurementStart === null) unavailable.push("actual warm-up and measurement duration");
  if (raw.longTasks === null) unavailable.push("Long Tasks");
  if (!raw.packageResources.length) unavailable.push("package Resource Timing");
  const cleanupIssues = raw.teardown.some((item) =>
    item.diagnostics.droppedCleanupCount > 0 || item.diagnostics.cleanup.length > 0);
  return { valid: true, record, artifactSource, unavailable,
    completeness: outcome.status === "Complete" && !cleanupIssues ? "complete" : "partial" };
}
