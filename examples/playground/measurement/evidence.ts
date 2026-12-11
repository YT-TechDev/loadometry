import type { LoaderDiagnostics, LoaderState } from "loadometry";
import { statistics, type SampleStatistics } from "./statistics.ts";
import type { WorkloadParameters } from "./workload.ts";

export interface ArtifactIdentity {
  baseline: string;
  tree: string;
  version: string;
  sha256: Record<"entry" | "declarations" | "wasm" | "tarball", string>;
}

interface Dimensions {
  width: number;
  height: number;
}

export interface EnvironmentSnapshot {
  timestamp: string;
  timeOrigin: number;
  userAgent: string;
  userAgentData: {
    brands?: { brand: string; version: string }[];
    mobile?: boolean;
    platform?: string;
  } | null;
  language: string;
  viewportCssPx: Dimensions;
  visualViewport: (Dimensions & { scale: number }) | null;
  devicePixelRatio: number;
  reducedMotion: boolean;
  forcedColors: boolean;
  visibility: string;
  focused: boolean;
  hardwareConcurrencyHint: number | null;
  deviceMemoryGiBHint: number | null;
}

export interface InstanceObservation {
  index: number;
  createCallMs: number;
  showRequestedAt: number;
  showCallMs?: number;
  observedSubmittedAt: number | null;
  states: (LoaderState & { observedAt: number })[];
}

export interface TeardownObservation {
  before: LoaderState;
  destroyCallMs: number;
  after: LoaderState;
  slotEmptyAfterDestroy: boolean;
  diagnostics: LoaderDiagnostics;
}

interface PerformanceObservation {
  name: string;
  startTime: number;
  duration: number;
}

export interface LongTaskObservation extends PerformanceObservation {
  entryType: "longtask";
  attribution?: (PerformanceObservation & {
    entryType: "taskattribution";
    containerType: string;
    containerSrc: string;
    containerId: string;
    containerName: string;
  })[];
}

export interface ResourceObservation extends PerformanceObservation {
  entryType: "resource";
  initiatorType?: string;
  transferSize?: number;
  encodedBodySize?: number;
  decodedBodySize?: number;
  responseStart?: number;
  responseEnd?: number;
}

export interface Timing {
  start: number;
  allSubmitted: number | null;
  measurementStart: number | null;
  measurementEnd: number | null;
  /** End of observation, before synchronous teardown. */
  end: number;
}

export interface RawObservations {
  callbackTimestampsMs: number[];
  /** Optional in historical v1 records. */
  callbackClock?: {
    /** performance.now() readings taken inside the sampled callbacks. */
    observedAtMs: number[];
    /** Document timeline reading when observation stopped, if available. */
    timelineEndMs: number | null;
  };
  intervalsMs: number[];
  instances: InstanceObservation[];
  events: { type: string; at: number; environment: EnvironmentSnapshot }[];
  longTasks: LongTaskObservation[] | null;
  teardown: TeardownObservation[];
  packageResources: ResourceObservation[];
}

export interface DerivedStatistics {
  callbackIntervalsMs: SampleStatistics;
  observedSubmissionMs: SampleStatistics;
  longTaskCount: number | null;
  actualWarmupMs: number | null;
  actualMeasurementMs: number | null;
  destroyedCount: number;
}

export type Outcome = "Complete" | "Interrupted" | "Stopped" | "Failed" | "Timed out";

export interface MeasurementRecord {
  recordVersion: 1;
  artifact: ArtifactIdentity;
  parameters: WorkloadParameters;
  environment: { start: EnvironmentSnapshot; end: EnvironmentSnapshot };
  timing: Timing;
  raw: RawObservations;
  derived: DerivedStatistics;
  outcome: { status: Outcome; detail: string };
  skipped: string[];
  limitations: string[];
}

export function callbackIntervals(timestamps: readonly number[]): number[] {
  return timestamps.slice(1).map((stamp, index) => stamp - timestamps[index]);
}

export function recomputeStatistics({ raw, timing }: Pick<MeasurementRecord, "raw" | "timing">): DerivedStatistics {
  const { allSubmitted, measurementStart, measurementEnd, end } = timing;
  return {
    callbackIntervalsMs: statistics(callbackIntervals(raw.callbackTimestampsMs)),
    observedSubmissionMs: statistics(raw.instances.flatMap((item) =>
      item.observedSubmittedAt === null ? [] : [item.observedSubmittedAt - item.showRequestedAt])),
    longTaskCount: raw.longTasks?.length ?? null,
    actualWarmupMs: measurementStart === null || allSubmitted === null ? null : measurementStart - allSubmitted,
    actualMeasurementMs: measurementStart === null ? null : (measurementEnd ?? end) - measurementStart,
    destroyedCount: raw.teardown.filter((item) => item.after.status === "destroyed" && item.slotEmptyAfterDestroy).length,
  };
}
