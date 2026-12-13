import { ClockError, MonotonicClock, Timeline } from "./clock.js";
import type {
  Evaluate,
  MathFailure,
  Motion,
  Pose,
  Sample,
} from "./evaluator.js";
import { ownPose, validMotion } from "./evaluator.js";
import {
  add,
  clear,
  descriptor,
  forEach,
  freeze,
  push,
  slice,
  uncurry,
} from "./intrinsics.js";
import { type Acquisitions, type Lease, Ledger } from "./resources.js";
import type { SampleTransitionPose } from "./runtime-wasm-camera.js";
import type { AdvanceTrack } from "./track.js";

export type Cancel = () => void;

export interface Signals {
  readonly width: number;
  readonly height: number;
  readonly visible: boolean;
  readonly preference: "full" | "reduce" | "unknown";
}

export interface Context {
  readonly width: number;
  readonly height: number;
  readonly theme: string;
}

export interface Session {
  readonly evaluate: Evaluate;
  prepare(pose: Pose, context: Context, sample: Sample): string;
}

export type Initialize = (
  resources: Acquisitions,
  signal: AbortSignal,
) => Promise<Session>;

type FrameSuccess<Frame> = {
  readonly status: "success";
  readonly frame: Frame;
};
type FrameFailure = {
  readonly status: "failure";
  readonly category: MathFailure;
};
export type FrameResult<Frame> = FrameSuccess<Frame> | FrameFailure;

interface FrameSession<Frame, Success> {
  readonly advance?: AdvanceTrack;
  /** Pose-only camera sampler on the established instance (ADR-0011). */
  readonly pose?: SampleTransitionPose | undefined;
  /** `ticks` is the logical time of this frame, also for a direct sample. */
  evaluate(sample: Sample, ticks: number): Success | FrameFailure;
  admit(result: Success, sample: Sample): Frame;
  prepare(frame: Frame, context: Context, sample: Sample): string;
}

interface Adapter<Init, Frame, Success> {
  readonly duration: number;
  readonly still: boolean;
  valid?(): boolean;
  /** M2: settle camera intent when observed preference becomes reduced or unknown. */
  reduce?(): void;
  /** L1: drop activation-local state; called once per retirement, before cleanup. */
  retire?(): void;
  initialize(resources: Acquisitions, signal: AbortSignal): Promise<Init>;
  session(value: Init): FrameSession<Frame, Success>;
}

/** Trusted slot operations. Decode primitive staging before the final commit guard. */
export interface Surface {
  intact(): boolean;
  /** The returned cleanup only discards private staging. */
  stage?(staging: string): Cancel | undefined;
  publish(staging: string): void;
  detach(): void;
  release?(): void;
}

/** One native abort pair. The signal is read once, when the pair is made. */
export interface Abortable {
  readonly signal: AbortSignal;
  abort(): void;
}

export interface Platform {
  now(): number;
  frame(deliver: () => void): Cancel;
  timeout(ms: number, deliver: () => void): Cancel;
  watch(
    notify: (signals: Signals) => void,
    acquire: (subscribe: () => Cancel) => void,
  ): void;
  connected(): boolean;
  /** Acquire a detached surface. */
  surface(): Surface;
  /** A fresh abort pair from constructors captured at enrollment, not import. */
  abortable(): Abortable;
}

export type Diagnostic =
  | {
      category:
        | "host"
        | "binding"
        | "initialization"
        | "presentation"
        | "cleanup";
      stage: string;
      cause: unknown;
    }
  | { category: "math"; stage: MathFailure; cause?: undefined };

export interface Request {
  withdraw(): void;
  pause(paused: boolean): void;
  diagnostics(): readonly Diagnostic[];
}

export type ActivationStatus =
  | "hidden"
  | "pending"
  | "submitted"
  | "suspended"
  | "failed"
  | "destroyed";

interface ActivationState {
  readonly status: ActivationStatus;
  readonly paused: boolean;
  readonly diagnostic: DiagnosticSummary | undefined;
}

export interface DiagnosticSummary {
  readonly category: Exclude<Diagnostic["category"], "cleanup">;
  readonly stage: Diagnostic["stage"];
}

export interface CleanupDiagnostic {
  readonly activationId: string;
  readonly code: "cleanup";
  readonly stage: string | null;
  readonly residualResourceStatus: "unknown";
}

export interface CleanupDiagnostics {
  readonly cleanup: readonly CleanupDiagnostic[];
  readonly droppedCleanupCount: number;
}

interface CleanupHistory {
  readonly entries: CleanupDiagnostic[];
  oldest: number;
  dropped: number;
  ordinal: bigint;
}

interface DiagnosticSlot {
  value: DiagnosticSummary | undefined;
}

/** Declarative loaders retain summaries instead of legacy raw receipts. */
interface LoaderIntegration {
  readonly onTerminal: Cancel;
}

type HostDiagnostic = Exclude<Diagnostic, { category: "math" }>;
type Report = (diagnostic: Diagnostic) => void;
type Token = { cancel: Cancel | undefined };
type WakeKind = "frame" | "timer";

/**
 * F03 outcome of a guarded camera transaction: the computed value, an
 * inactive (hidden or failed) or superseded activation, or the code of a
 * current-generation fault after its retirement.
 */
export type Transaction<T> =
  | { readonly value: T }
  | "inactive"
  | "stale"
  | "clock"
  | "evaluation";

/**
 * A camera intent change. `false` reports that the published frame already
 * shows its result, so pending work is neither invalidated nor added.
 */
export type Commit = () => unknown;

interface Generation<Frame, Success> {
  readonly id: symbol;
  readonly receipt: Request;
  readonly report: Report;
  readonly timeline: Timeline;
  readonly ledger: Ledger;
  readonly listeners: Set<Token>;
  signals: Signals;
  revision: object;
  dirty: boolean;
  starting: boolean;
  submitted: boolean;
  /** M2: the first observer receipt, recorded before equal-signal suppression. */
  received: boolean;
  /** An unfinished camera transition at the last published frame. */
  running: boolean;
  /**
   * The `settled` metadata of the last published frame, never the frame or
   * its geometry; current while not dirty, dropped at retirement.
   */
  presented: unknown;
  requestedAt: number | undefined;
  frame: Token | undefined;
  timer: Token | undefined;
  controller: Abortable | undefined;
  session: FrameSession<Frame, Success> | undefined;
  surface:
    | { readonly value: Surface; readonly lease: Lease<Surface> }
    | undefined;
}

const initialSignals: Signals = {
  width: 0,
  height: 0,
  visible: false,
  preference: "unknown",
};
const createId = Symbol;
const NativeError = Error;
const NativeSet = Set;
const commitTimeline = uncurry(Timeline.prototype.commit);
const maxTimerDelay = 2_147_483_647;
const maxCleanupEntries = 32;
const maxSafeInteger = Number.MAX_SAFE_INTEGER;
const cleanupStageLabel = /^[A-Za-z0-9][A-Za-z0-9 ._-]{0,63}$/u;
const exec = uncurry(RegExp.prototype.exec);

function recordCleanup(
  history: CleanupHistory,
  activationId: string,
  stage: string,
): void {
  const label =
    typeof stage === "string" &&
    stage.length <= 64 &&
    exec(cleanupStageLabel, stage)?.[0] === stage
      ? stage
      : null;
  const entry: CleanupDiagnostic = freeze({
    activationId,
    code: "cleanup",
    stage: label,
    residualResourceStatus: "unknown",
  });
  const { entries, oldest } = history;
  if (entries.length < maxCleanupEntries) {
    push(entries, entry);
    return;
  }
  entries[oldest] = entry;
  history.oldest = (oldest + 1) % maxCleanupEntries;
  if (history.dropped < maxSafeInteger) history.dropped++;
}

function generationReporter(
  legacy: Diagnostic[] | undefined,
  summary: DiagnosticSlot,
  history: CleanupHistory | undefined,
): Report {
  const activationId = history ? `${++history.ordinal}` : "";
  return (diagnostic) => {
    if (legacy) push(legacy, diagnostic);
    const { category, stage } = diagnostic;
    if (category === "cleanup") {
      if (history) recordCleanup(history, activationId, stage);
    } else {
      summary.value ??= freeze({ category, stage });
    }
  };
}

/** Owns one presentation generation independently of the preset's frame shape. */
export class ActivationHost<
  Init,
  Frame,
  Success extends {
    readonly status: "success";
    readonly running?: boolean;
    /** Bounded metadata naming what the frame shows at rest. */
    readonly settled?: unknown;
  } = FrameSuccess<Frame>,
> {
  #platform: Platform | undefined;
  readonly #adapter: Adapter<Init, Frame, Success>;
  readonly #delay: number;
  readonly #cleanupHistory: CleanupHistory | undefined;
  #onTerminal: Cancel | undefined;
  #clock = new MonotonicClock();
  #active: Generation<Frame, Success> | undefined;
  #failed: Pick<Generation<Frame, Success>, "id" | "receipt"> | undefined;
  #lastDiagnostic: DiagnosticSlot = { value: undefined };
  #attempt: object | undefined;
  #suppressed = false;
  #frozen = false;
  #theme = "";

  constructor(
    platform: Platform,
    adapter: Adapter<Init, Frame, Success>,
    delay = 0,
    integration?: LoaderIntegration,
  ) {
    this.#platform = platform;
    this.#adapter = adapter;
    this.#delay = delay;
    this.#onTerminal = integration?.onTerminal;
    this.#cleanupHistory = integration
      ? { entries: [], oldest: 0, dropped: 0, ordinal: 0n }
      : undefined;
  }

  inspect(): ActivationState {
    const g = this.#active;
    let status: ActivationStatus;
    if (!this.#platform) status = "destroyed";
    else if (this.#failed) status = "failed";
    else if (!g) status = "hidden";
    else if (!this.#drawable(g)) status = "suspended";
    else status = g.submitted ? "submitted" : "pending";
    return {
      status,
      paused: g?.timeline.paused ?? false,
      diagnostic: this.#lastDiagnostic.value,
    };
  }

  request(): Request | undefined {
    return this.#active?.receipt ?? this.#failed?.receipt;
  }

  cleanupDiagnostics(): CleanupDiagnostics {
    const history = this.#cleanupHistory;
    const cleanup: CleanupDiagnostic[] = [];
    if (history) {
      const { entries, oldest } = history;
      for (let index = 0; index < entries.length; index++) {
        const entry = entries[(oldest + index) % maxCleanupEntries];
        push(cleanup, freeze({ ...entry }));
      }
    }
    return freeze({
      cleanup: freeze(cleanup),
      droppedCleanupCount: history?.dropped ?? 0,
    });
  }

  show(): Request | undefined {
    if (this.#active) {
      const current = this.#active;
      this.#checkOwnership(current);
      return current.receipt;
    }
    return this.#failed?.receipt ?? this.replace();
  }

  replace(paused = false): Request | undefined {
    if (!this.#platform) return undefined;
    const id = createId("activation");
    const diagnostics: Diagnostic[] | undefined = this.#cleanupHistory
      ? undefined
      : [];
    const summary: DiagnosticSlot = { value: undefined };
    const report = generationReporter(
      diagnostics,
      summary,
      this.#cleanupHistory,
    );
    const receipt: Request = {
      withdraw: () => {
        if (this.#failed?.id === id) this.#failed = undefined;
        const current = this.#active;
        if (current?.id !== id) return;
        this.#active = undefined;
        this.#retire(current);
      },
      pause: (paused) => this.#setPaused(id, paused),
      diagnostics: () =>
        diagnostics ? (slice(diagnostics) as Diagnostic[]) : [],
    };
    const generation: Generation<Frame, Success> = {
      id,
      receipt,
      report,
      timeline: new Timeline(),
      ledger: new Ledger((stage, cause) =>
        report({ category: "cleanup", stage, cause }),
      ),
      listeners: new NativeSet(),
      signals: initialSignals,
      revision: {},
      dirty: true,
      starting: true,
      submitted: false,
      received: false,
      running: false,
      presented: undefined,
      requestedAt: undefined,
      frame: undefined,
      timer: undefined,
      controller: undefined,
      session: undefined,
      surface: undefined,
    };

    generation.timeline.setPaused(paused, () => 0);

    // Reserve the replacement first. Cleanup may synchronously issue newer intent.
    const previous = this.#active;
    this.#failed = undefined;
    this.#active = generation;
    this.#lastDiagnostic = summary;
    if (previous) this.#retire(previous);
    if (this.#active === generation) this.#start(generation);
    return receipt;
  }

  /** Apply private, validated runtime inputs at one logical time. */
  revise(
    prepare: (ticks: number, advance?: AdvanceTrack) => Cancel,
    replace = false,
  ): void {
    const platform = this.#platform;
    if (!platform) return;
    const g = this.#active;
    if (!g) {
      prepare(0)();
      return;
    }
    const revision = g.revision;
    const current = () => this.#active === g && g.revision === revision;
    let ticks = 0;
    try {
      if (g.timeline.established) ticks = g.timeline.tick(this.#now(platform));
    } catch (cause) {
      if (current()) this.#fail(g, { category: "host", stage: "clock", cause });
      return;
    }
    if (!current()) return;
    let apply: Cancel;
    try {
      apply = prepare(ticks, g.session?.advance);
    } catch (cause) {
      if (current())
        this.#fail(g, { category: "binding", stage: "track", cause });
      return;
    }
    if (!current()) return;
    apply();
    if (replace) this.replace(g.timeline.paused);
    else this.#invalidate(g);
  }

  /**
   * F03: one bounded synchronous camera transaction or read. `run` computes
   * from one guarded tick (zero before the first submission, without a clock
   * read), the observed preference, the established pose sampler and the
   * presentation receipt: the `settled` metadata of the last published frame
   * while the surface still shows it, with no invalidation since. It returns
   * its value with an optional commit and never acts itself. Currency is
   * rechecked after the clock and evaluator calls; ownership is validated
   * before any commit or failure, and currency again after it. A detected
   * loss retires the activation, which supersedes the operation. A read or
   * no-op keeps loss detection lazy. Only a commit that changes presentation
   * invalidates pending work.
   */
  transact<T>(
    run: (
      ticks: number,
      preference: Signals["preference"] | undefined,
      pose: SampleTransitionPose | undefined,
      presented: unknown,
    ) => readonly [T, (Commit | undefined)?],
  ): Transaction<T> {
    const platform = this.#platform;
    const g = this.#active;
    if (!platform || !g) return "inactive";
    const revision = g.revision;
    const current = () => this.#active === g && g.revision === revision;
    const owned = () => this.#checkOwnership(g) && current();
    let clock = true;
    let result: readonly [T, (Commit | undefined)?];
    try {
      const ticks = g.timeline.established
        ? g.timeline.tick(this.#now(platform))
        : 0;
      if (!current()) return "stale";
      clock = false;
      result = run(
        ticks,
        g.received ? g.signals.preference : undefined,
        g.session?.pose,
        g.submitted && !g.dirty ? g.presented : undefined,
      );
    } catch (cause) {
      if (!current() || !owned()) return "stale";
      this.#fail(
        g,
        clock
          ? { category: "host", stage: "clock", cause }
          : { category: "binding", stage: "evaluate", cause },
      );
      return clock ? "clock" : "evaluation";
    }
    if (!current()) return "stale";
    const commit = result[1];
    if (commit) {
      if (!owned()) return "stale";
      if (commit() !== false) this.#invalidate(g);
    }
    return { value: result[0] };
  }

  suppress(suppressed: boolean): void {
    if (this.#suppressed === suppressed) return;
    this.#suppressed = suppressed;
    if (this.#active) this.#invalidate(this.#active);
  }

  theme(theme: string): void {
    if (this.#theme === theme) return;
    this.#theme = theme;
    if (this.#active) this.#invalidate(this.#active);
  }

  destroy(): void {
    this.#destroy();
  }

  /**
   * P-4/BF-1: a persisted pagehide retains the generation and its resources,
   * makes prepared submissions stale, cancels wakes and holds logical time.
   */
  freeze(): void {
    const platform = this.#platform;
    if (!platform || this.#frozen) return;
    this.#frozen = true;
    const g = this.#active;
    if (!g) return;
    try {
      g.timeline.freeze(this.#now(platform));
    } catch (cause) {
      this.#fail(g, { category: "host", stage: "clock", cause });
      return;
    }
    g.revision = {};
    g.dirty = true;
    this.#disarm(g, "frame");
    this.#disarm(g, "timer");
  }

  /** P-4/BF-1: a persisted pageshow re-anchors time and requests one wake. */
  thaw(): void {
    const platform = this.#platform;
    if (!platform || !this.#frozen) return;
    this.#frozen = false;
    const g = this.#active;
    if (!g) return;
    try {
      g.timeline.thaw(this.#now(platform));
    } catch (cause) {
      this.#fail(g, { category: "host", stage: "clock", cause });
      return;
    }
    this.#invalidate(g);
  }

  #destroy(diagnostic?: Diagnostic): void {
    const current = this.#active;
    this.#active = undefined;
    this.#platform = undefined;
    this.#failed = undefined;
    const onTerminal = this.#onTerminal;
    this.#onTerminal = undefined;
    try {
      if (current) this.#retire(current, diagnostic);
    } finally {
      onTerminal?.();
    }
  }

  #start(g: Generation<Frame, Success>): void {
    const platform = this.#platform;
    if (!platform || !this.#checkOwnership(g)) return;
    if (!Number.isFinite(this.#delay) || this.#delay < 0) {
      this.#fail(g, {
        category: "host",
        stage: "delay",
        cause: new Error("Invalid display delay"),
      });
      return;
    }
    if (
      descriptor(this.#adapter, "valid") &&
      this.#adapter.valid?.() === false
    ) {
      this.#fail(g, { category: "math", stage: "invalid-input" });
      return;
    }
    if (this.#delay > 0) {
      try {
        const start = this.#now(platform);
        const end = start + this.#delay;
        if (!Number.isFinite(end) || end <= start)
          throw new ClockError("Unsupported display deadline");
        g.requestedAt = start;
      } catch (cause) {
        this.#fail(g, { category: "host", stage: "clock", cause });
        return;
      }
    }

    try {
      platform.watch(
        (signals) => this.#observe(g, signals),
        (subscribe) => {
          if (g !== this.#active) return;
          const entry: Token = { cancel: undefined };
          add(g.listeners, entry);
          const cancel = subscribe();
          if (g === this.#active) entry.cancel = cancel;
          else this.#cleanup(g.report, "unsubscribe", cancel);
        },
      );
    } catch (cause) {
      this.#fail(g, { category: "initialization", stage: "subscribe", cause });
      return;
    }
    g.starting = false;
    this.#drive(g);
  }

  #observe(g: Generation<Frame, Success>, signals: Signals): void {
    if (!this.#checkOwnership(g)) return;
    const { width, height, visible, preference } = signals;
    if (
      ![width, height].every((extent) => Number.isFinite(extent) && extent >= 0)
    ) {
      this.#fail(g, {
        category: "host",
        stage: "dimensions",
        cause: new Error("Invalid CSS content size"),
      });
      return;
    }
    const old = g.signals;
    const first = !g.received;
    g.received = true;
    // M2: an authoritative reduction settles camera intent, also while paused.
    if (preference !== "full" && (first || old.preference === "full")) {
      this.#adapter.reduce?.();
    }
    if (
      old.width === width &&
      old.height === height &&
      old.visible === visible &&
      old.preference === preference
    )
      return;
    g.signals = { width, height, visible, preference };
    // A queued full-motion wake loses authority when preference is reduced.
    if (old.preference === "full" && preference !== "full")
      this.#disarm(g, "frame");
    this.#invalidate(g);
  }

  #setPaused(id: symbol, paused: boolean): void {
    const g = this.#active;
    const platform = this.#platform;
    if (
      !platform ||
      g?.id !== id ||
      !this.#checkOwnership(g) ||
      g.timeline.paused === paused
    )
      return;
    try {
      g.timeline.setPaused(paused, () => this.#now(platform));
    } catch (cause) {
      this.#fail(g, { category: "host", stage: "clock", cause });
      return;
    }
    this.#invalidate(g);
  }

  #now(platform: Platform): number {
    return this.#clock.read(() => platform.now());
  }

  #invalidate(g: Generation<Frame, Success>): void {
    g.revision = {};
    g.dirty = true;
    this.#drive(g);
  }

  #drawable(g: Generation<Frame, Success>): boolean {
    const { width, height, visible } = g.signals;
    return visible && !this.#suppressed && width > 0 && height > 0;
  }

  #static(g: Generation<Frame, Success>): boolean {
    return g.signals.preference !== "full" || this.#adapter.still;
  }

  #checkOwnership(g: Generation<Frame, Success>): boolean {
    const platform = this.#platform;
    if (g !== this.#active || !platform) return false;
    let owned = false;
    let cause: unknown;
    try {
      owned = platform.connected() && (!g.surface || g.surface.value.intact());
    } catch (error) {
      cause = error;
    }
    if (g !== this.#active) return false;
    if (owned) return true;
    this.#destroy({
      category: "host",
      stage: "ownership",
      cause: cause ?? new NativeError("Slot or surface lost"),
    });
    return false;
  }

  #drive(g: Generation<Frame, Success>): void {
    const platform = this.#platform;
    if (!platform || !this.#checkOwnership(g)) return;
    // Nothing is scheduled while frozen; thaw() drives again (P-4).
    if (this.#frozen) return;
    if (!this.#drawable(g)) {
      this.#disarm(g, "frame");
      this.#disarm(g, "timer");
      if (g.submitted && g.surface) {
        g.submitted = false;
        g.dirty = true;
        try {
          g.surface.value.detach();
        } catch (cause) {
          this.#fail(g, { category: "presentation", stage: "suppress", cause });
        }
      }
      return;
    }
    if (g.starting) return;
    if (!g.session) {
      if (!g.controller && !g.timer) this.#startWhenDue(g, platform);
      return;
    }
    // A camera transition wakes only while unfinished, full-motion and
    // unpaused; a static track keeps its direct sample meanwhile (M2).
    if (
      !this.#attempt &&
      !g.frame &&
      (g.dirty ||
        (!g.timeline.paused &&
          (!this.#static(g) || (g.running && g.signals.preference === "full"))))
    ) {
      this.#arm(g, "frame", (callback) => platform.frame(callback));
    }
  }

  #startWhenDue(g: Generation<Frame, Success>, platform: Platform): void {
    if (g.requestedAt !== undefined) {
      let remaining: number;
      try {
        const elapsed = this.#now(platform) - g.requestedAt;
        if (!Number.isFinite(elapsed) || elapsed < 0)
          throw new ClockError("Invalid delay elapsed time");
        remaining = this.#delay - elapsed;
      } catch (cause) {
        this.#fail(g, { category: "host", stage: "clock", cause });
        return;
      }
      if (remaining > 0) {
        this.#arm(g, "timer", (callback) =>
          platform.timeout(
            Math.min(maxTimerDelay, Math.ceil(remaining)),
            callback,
          ),
        );
        return;
      }
    }
    void this.#acquire(g, platform);
  }

  async #acquire(
    g: Generation<Frame, Success>,
    origin: Platform,
  ): Promise<void> {
    try {
      // Set before the first await, so a reentrant drive does not restart.
      const controller = origin.abortable();
      g.controller = controller;
      const value = await this.#adapter.initialize(g.ledger, controller.signal);
      if (g !== this.#active) return;
      const session = this.#adapter.session(value);
      const platform = this.#platform;
      if (!platform || !this.#checkOwnership(g)) return;
      const lease = g.ledger.acquire(
        "surface",
        () => platform.surface(),
        (surface) => {
          if (descriptor(surface, "release")) surface.release?.();
        },
      );
      if (!this.#checkOwnership(g)) return;
      g.surface = lease.use((value) => ({ value, lease }));
      g.controller = undefined;
      g.session = session;
      this.#drive(g);
    } catch (cause) {
      this.#fail(g, { category: "initialization", stage: "acquire", cause });
    }
  }

  #arm(
    g: Generation<Frame, Success>,
    kind: WakeKind,
    register: (deliver: () => void) => Cancel,
  ): void {
    const token: Token = { cancel: undefined };
    g[kind] = token;
    try {
      const cancel = register(() => {
        if (g !== this.#active || g[kind] !== token) return;
        g[kind] = undefined;
        if (kind === "frame") this.#update(g);
        else this.#drive(g);
      });
      if (g[kind] === token) token.cancel = cancel;
      else this.#cleanup(g.report, kind, cancel);
    } catch (cause) {
      this.#fail(g, { category: "initialization", stage: kind, cause });
    }
  }

  #takeWake(g: Generation<Frame, Success>, kind: WakeKind): Cancel | undefined {
    const token = g[kind];
    g[kind] = undefined;
    return token?.cancel;
  }

  #disarm(g: Generation<Frame, Success>, kind: WakeKind): void {
    const cancel = this.#takeWake(g, kind);
    if (cancel) this.#cleanup(g.report, kind, cancel);
  }

  #update(g: Generation<Frame, Success>): void {
    const platform = this.#platform;
    const { session, surface } = g;
    if (
      !platform ||
      !session ||
      !surface ||
      !this.#checkOwnership(g) ||
      this.#attempt ||
      this.#frozen ||
      !this.#drawable(g)
    )
      return;
    const attempt = {};
    const revision = g.revision;
    const context = freeze({
      width: g.signals.width,
      height: g.signals.height,
      theme: this.#theme,
    });
    const fresh = () =>
      this.#active === g &&
      !this.#frozen &&
      g.revision === revision &&
      this.#drawable(g) &&
      g.session === session &&
      g.surface === surface &&
      this.#attempt === attempt;
    this.#attempt = attempt;
    let category: HostDiagnostic["category"] = "host";
    let stage = "clock";
    try {
      const now = this.#now(platform);
      const ticks = g.timeline.tick(now);
      const sample: Sample = this.#static(g)
        ? freeze({ kind: "direct", phase: 0 })
        : freeze({
            kind: "timed",
            ticks,
            duration: this.#adapter.duration,
          });
      category = "binding";
      stage = "evaluate";
      const result = session.evaluate(sample, ticks);
      if (!fresh()) return;
      if (result.status === "failure") {
        this.#fail(g, { category: "math", stage: result.category });
        return;
      }
      stage = "admit";
      const frame = session.admit(result, sample);
      if (!fresh()) return;
      category = "presentation";
      stage = "prepare";
      const staging = session.prepare(frame, context, sample);
      if (typeof staging !== "string")
        throw new Error("Publication requires primitive staging");
      if (!fresh()) return;
      surface.lease.use((owned) => {
        stage = "stage";
        const discard = descriptor(owned, "stage")
          ? owned.stage?.(staging)
          : undefined;
        try {
          if (!this.#checkOwnership(g) || !fresh()) return;
          stage = "publish";
          owned.publish(staging);
          g.submitted = true;
          g.running = result.running === true;
          g.presented = result.settled;
          commitTimeline(g.timeline, now);
          g.dirty = false;
        } finally {
          discard?.();
        }
      });
    } catch (cause) {
      if (fresh()) this.#fail(g, { category, stage, cause });
    } finally {
      this.#attempt = undefined;
      // The coordinator reconciles the current activation after the open call unwinds.
      const current = this.#active;
      if (current) this.#drive(current);
    }
  }

  #fail(g: Generation<Frame, Success>, diagnostic: Diagnostic): void {
    if (g !== this.#active) return;
    this.#active = undefined;
    this.#failed = { id: g.id, receipt: g.receipt };
    this.#retire(g, diagnostic);
  }

  #retire(g: Generation<Frame, Success>, diagnostic?: Diagnostic): void {
    g.ledger.retire();
    const timer = this.#takeWake(g, "timer");
    const frame = this.#takeWake(g, "frame");
    const { surface, controller } = g;
    g.surface = undefined;
    g.session = undefined;
    g.controller = undefined;
    // L1: drop the receipt and activation-local state before any cleanup
    // runs, so intent issued by reentrant cleanup belongs to a newer generation.
    g.presented = undefined;
    this.#adapter.retire?.();

    // Invalidate both wake identities before native cancellation. Publish
    // diagnostics only after withdrawing the original visual.
    const failures: Diagnostic[] = [];
    const collect: Report = (failure) => push(failures, failure);
    if (timer) this.#cleanup(collect, "timer", timer);
    if (frame) this.#cleanup(collect, "frame", frame);
    if (surface) this.#cleanup(collect, "detach", () => surface.value.detach());
    if (diagnostic) g.report(diagnostic);
    for (let index = 0; index < failures.length; index++)
      g.report(failures[index]);

    forEach(g.listeners, (entry: Token) => {
      if (entry.cancel) this.#cleanup(g.report, "unsubscribe", entry.cancel);
    });
    clear(g.listeners);
    if (controller) this.#cleanup(g.report, "abort", () => controller.abort());
    g.ledger.drain();
  }

  #cleanup(report: Report, stage: string, release: Cancel): void {
    try {
      release();
    } catch (cause) {
      report({ category: "cleanup", stage, cause });
    }
  }
}

/** The existing Block contract supplies a strict adapter to the shared Host. */
export class Host extends ActivationHost<
  Session,
  Pose,
  { readonly status: "success"; readonly pose: Pose }
> {
  constructor(
    platform: Platform,
    initialize: Initialize,
    motion: Motion,
    delay = 0,
    integration?: LoaderIntegration,
  ) {
    const configuration = freeze({ ...motion });
    super(
      platform,
      {
        duration: configuration.duration,
        still: configuration.g === 0,
        valid: () => validMotion(configuration),
        initialize,
        session(session) {
          if (
            typeof session?.evaluate !== "function" ||
            typeof session.prepare !== "function"
          ) {
            throw new NativeError(
              "Initialization did not supply an evaluation and preparation session",
            );
          }
          return {
            evaluate: (sample) => session.evaluate(configuration, sample),
            admit: (result, sample) =>
              ownPose(result.pose, configuration, sample),
            prepare: (pose, context, sample) =>
              session.prepare(pose, context, sample),
          };
        },
      },
      delay,
      integration,
    );
  }
}
