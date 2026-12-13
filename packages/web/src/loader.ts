import { type RoleTable, roleTable, stageRoles } from "./appearance.js";
import { browserPlatform } from "./browser.js";
import { type Enrollment, enrolled, type PageHooks } from "./browser-native.js";
import { configuredQuaternion } from "./camera-pose.js";
import {
  type EvaluateCatalog,
  ownCatalogFrame,
  prepareCatalog,
} from "./catalog.js";
import { catalogSurface } from "./catalog-surface.js";
import {
  type AdmittedOptions,
  admitCommand,
  admitOptions,
  type LoaderConfigError,
  type MotionConfig,
  type NormalizedConfig,
  normalizeConfig,
  snapshotConfig,
} from "./config.js";
import { type EvaluateBlock, type Motion, ownPose } from "./evaluator.js";
import {
  ActivationHost,
  type ActivationStatus,
  type Cancel,
  type CleanupDiagnostics,
  type Commit,
  type Context,
  type DiagnosticSummary,
  type Platform,
  type Surface,
  type Transaction,
} from "./host.js";
import { freeze, uncurry } from "./intrinsics.js";
import {
  type EvaluateOrbit,
  orbitPreparation,
  ownOrbitFrame,
} from "./orbit.js";
import { orbitSurface } from "./orbit-surface.js";
import type { Acquisitions } from "./resources.js";
import type {
  BaseSample,
  CameraPoseSnapshot,
  EvaluateCatalogCommand,
  EvaluateOrbitCommand,
  SampleTransitionPose,
  TransitionSegment,
} from "./runtime-wasm-camera.js";
import { svgPreparation } from "./svg-geometry.js";
import { svgSurface } from "./svg-surface.js";
import { type AdvanceTrack, TrackCursor } from "./track.js";

export type LoaderErrorCode =
  | LoaderConfigError["code"]
  | "invalid-container"
  | "initialization"
  | "evaluation"
  | "presentation"
  | "clock"
  | "destroyed";

export interface LoaderFailure {
  readonly code: LoaderErrorCode;
  readonly message: string;
}

export interface LoaderState {
  readonly status: ActivationStatus;
  readonly paused: boolean;
  readonly error?: LoaderFailure;
}

export interface Loader {
  show(): void;
  hide(): void;
  pause(): void;
  resume(): void;
  configure(config: MotionConfig): void;
  reset(): void;
  getConfig(): NormalizedConfig;
  getState(): LoaderState;
  getDiagnostics(): CleanupDiagnostics;
  destroy(): void;
}

/** Detached camera pose data (ADR-0011). */
export interface CameraPose {
  readonly orientation: readonly [number, number, number, number];
  readonly zoom: number;
}

/** The opt-in command handle; the legacy Loader method set is unchanged. */
export interface CameraLoader extends Loader {
  transitionCamera(command: unknown): boolean;
  holdCamera(): CameraPose | null;
  getCameraPose(): CameraPose;
}

export interface LoaderOptions {
  readonly container: HTMLElement;
  readonly config: MotionConfig;
  readonly delayMs?: number | undefined;
}

interface RuntimeEvaluation<Evaluate, Command = unknown> {
  evaluate: Evaluate;
  advance: AdvanceTrack;
  /** Bound only for camera loaders, on the same instance (ADR-0011). */
  command?: Command | undefined;
  pose?: SampleTransitionPose | undefined;
}

export interface LoaderBackends {
  initializeBlock(
    resources: Acquisitions,
    signal: AbortSignal,
  ): Promise<RuntimeEvaluation<EvaluateBlock>>;
  initializeOrbit(
    resources: Acquisitions,
    signal: AbortSignal,
  ): Promise<RuntimeEvaluation<EvaluateOrbit, EvaluateOrbitCommand>>;
  initializeCatalog(
    resources: Acquisitions,
    signal: AbortSignal,
  ): Promise<RuntimeEvaluation<EvaluateCatalog, EvaluateCatalogCommand>>;
}

const NativeError = Error;
const owners = new WeakMap<HTMLElement, object>();
const getOwner = uncurry(WeakMap.prototype.get);
const setOwner = uncurry(WeakMap.prototype.set);
const deleteOwner = uncurry(WeakMap.prototype.delete);
const cleanupDiagnostics = uncurry(ActivationHost.prototype.cleanupDiagnostics);
const inspect = uncurry(ActivationHost.prototype.inspect);
const request = uncurry(ActivationHost.prototype.request);
const show = uncurry(ActivationHost.prototype.show);
const destroy = uncurry(ActivationHost.prototype.destroy);
const revise = uncurry(ActivationHost.prototype.revise);
const freezeHost = uncurry(ActivationHost.prototype.freeze);
const thawHost = uncurry(ActivationHost.prototype.thaw);
const transact = uncurry(ActivationHost.prototype.transact) as <T>(
  host: ActivationHost<Backend, StageFrame, Evaluated>,
  run: (
    ticks: number,
    preference: string | undefined,
    pose: SampleTransitionPose | undefined,
    presented: Intent | undefined,
  ) => readonly [T, (Commit | undefined)?],
) => Transaction<T>;
const min = Math.min;
const maxSafeInteger = Number.MAX_SAFE_INTEGER;

export class LoaderError extends NativeError {
  constructor(
    readonly code: LoaderErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "LoaderError";
  }
}

type RuntimeHost = Pick<
  ActivationHost<unknown, unknown>,
  "inspect" | "request" | "show" | "cleanupDiagnostics" | "destroy"
>;
type BaseLoader = Omit<Loader, "configure" | "reset">;

function failure(diagnostic: DiagnosticSummary): LoaderFailure {
  const { category, stage } = diagnostic;
  switch (category) {
    case "host":
      if (stage === "clock")
        return { code: "clock", message: "Loader clock failed" };
      if (stage === "ownership")
        return {
          code: "invalid-container",
          message: "Loader lost its container or surface",
        };
      return {
        code: "presentation",
        message: "Invalid loader presentation context",
      };
    case "binding":
    case "math":
      return { code: "evaluation", message: "Loader evaluation failed" };
    case "initialization":
      return {
        code: "initialization",
        message: "Loader initialization failed",
      };
    case "presentation":
      return { code: "presentation", message: "Loader presentation failed" };
  }
}

/** The handle has no reference to a raw surface, capability, or request receipt. */
export function loaderHandle(
  config: NormalizedConfig,
  host: RuntimeHost,
): BaseLoader {
  return freeze(handleOperations(() => config, host));
}

function handleOperations(
  config: () => NormalizedConfig,
  host: RuntimeHost,
  beforeShow?: Cancel,
): BaseLoader {
  const assertLive = (status: ActivationStatus) => {
    if (status === "destroyed")
      throw new LoaderError("destroyed", "Loader has been destroyed");
  };
  const setPaused = (paused: boolean) => {
    assertLive(inspect(host).status);
    request(host)?.pause(paused);
  };
  return {
    show() {
      const { status } = inspect(host);
      assertLive(status);
      if (status === "hidden" || status === "failed") beforeShow?.();
      if (status === "failed") request(host)?.withdraw();
      show(host);
    },
    hide: () => request(host)?.withdraw(),
    pause: () => setPaused(true),
    resume: () => setPaused(false),
    getConfig: () => snapshotConfig(config()),
    getDiagnostics: () => cleanupDiagnostics(host),
    getState() {
      const { status, paused, diagnostic } = inspect(host);
      return diagnostic
        ? { status, paused, error: failure(diagnostic) }
        : { status, paused };
    },
    destroy: () => destroy(host),
  };
}

type RuntimePlatform = Omit<Platform, "surface"> & {
  surface(config: NormalizedConfig): Surface;
};

type Backend =
  | ({ preset: "block" } & RuntimeEvaluation<EvaluateBlock>)
  | ({ preset: "orbit" } & RuntimeEvaluation<
      EvaluateOrbit,
      EvaluateOrbitCommand
    >)
  | ({ preset: "catalog" } & RuntimeEvaluation<
      EvaluateCatalog,
      EvaluateCatalogCommand
    >);

type StageFrame = (context: Context) => string;
type Evaluated = {
  status: "success";
  running?: boolean;
  /** The camera intent this frame shows at its final pose, if any. */
  settled?: Intent | undefined;
  admit(): StageFrame;
};

/**
 * Activation-local camera intent (M2): an exact held pose, or a finite
 * segment whose origin tick is t0. Absent means the configured baseline,
 * drawn by the unchanged legacy path.
 */
type Intent =
  | Extract<BaseSample, { kind: "held" }>
  | (Omit<TransitionSegment, "elapsedUs"> & { readonly t0: number });

/** Exact equality of admitted components and zoom; no signed zeros occur. */
const same = (a: CameraPoseSnapshot, b: CameraPoseSnapshot) =>
  a.zoom === b.zoom &&
  a.orientation[0] === b.orientation[0] &&
  a.orientation[1] === b.orientation[1] &&
  a.orientation[2] === b.orientation[2] &&
  a.orientation[3] === b.orientation[3];

const detach = ({ orientation: q, zoom }: CameraPoseSnapshot): CameraPose => ({
  orientation: [q[0], q[1], q[2], q[3]],
  zoom,
});

function settle<T, U>(result: Transaction<T>, inactive: U): T | U {
  if (result === "clock") throw new LoaderError("clock", "Loader clock failed");
  if (result === "evaluation")
    throw new LoaderError("evaluation", "Loader evaluation failed");
  return typeof result === "object" ? result.value : inactive;
}

function blockMotion(
  settings: Extract<NormalizedConfig, { preset: "block" }>["object"],
): Motion {
  return freeze({
    h: settings.halfEdge,
    g: settings.gap,
    duration: settings.durationMs * 1_000,
    curve: settings.easing === "easeInOutSine" ? "EaseInOutSine" : "Linear",
  });
}

function cameraTrack(
  config: NormalizedConfig,
  ticks = 0,
): TrackCursor | undefined {
  if (config.preset !== "block" && config.camera.motion.type !== "fixed")
    return new TrackCursor(config.camera.motion, config.playback, ticks);
  return undefined;
}

function surfaceCount(config: NormalizedConfig): number | undefined {
  if (config.preset === "block" || config.preset === "crystal")
    return undefined;
  return config.object.count;
}

/** Presets share the Host and cleanup history across configuration changes. */
export function runtimeLoader(
  initial: NormalizedConfig,
  platform: RuntimePlatform,
  backends: LoaderBackends,
  delay = 0,
  retire: Cancel = () => {},
  lifecycle?: (hooks: PageHooks) => void,
  commands = false,
): Loader {
  let config = initial;
  let object = new TrackCursor(config.object, config.playback);
  let camera = cameraTrack(config);
  let intent: Intent | undefined;
  // ADR-0011: at most one bounded role table per effective color revision,
  // reused across frames and equal-value replacements; none when omitted.
  let roles: RoleTable | undefined;
  const paint = (next: NormalizedConfig): RoleTable | undefined => {
    const color = next.appearance?.baseColor;
    if (color === undefined) return undefined;
    if (roles?.baseColor !== color || roles.preset !== next.preset)
      return roleTable(next.preset, color);
    return roles;
  };
  roles = paint(config);
  const restart = (ticks = 0) => {
    object = new TrackCursor(config.object, config.playback, ticks);
    camera = cameraTrack(config, ticks);
    intent = undefined;
  };
  // The command-path base of one frame, with a clamped integer elapsed time.
  const base = (ticks: number): BaseSample | undefined =>
    intent?.kind === "segment"
      ? { ...intent, elapsedUs: min(ticks - intent.t0, intent.durationUs) }
      : intent;
  const unfinished = (ticks: number) =>
    intent?.kind === "segment" && ticks - intent.t0 < intent.durationUs;
  // A frame either runs the segment or shows the intent's final pose.
  const progress = (ticks: number) => {
    const running = unfinished(ticks);
    return { running, settled: running ? undefined : intent };
  };

  const host = new ActivationHost<Backend, StageFrame, Evaluated>(
    { ...platform, surface: () => platform.surface(config) },
    {
      // D2 adapters supply their own durations from cursor anchors.
      duration: 1,
      // M2: a reduced or unknown preference settles a segment at its target.
      reduce() {
        if (intent?.kind === "segment")
          intent = freeze({ kind: "held", pose: intent.target });
      },
      // L1: hide, failure, replacement, revocation and destruction drop the
      // activation's segment and hold; configuration and cursors survive.
      retire() {
        intent = undefined;
      },
      get still() {
        if (config.preset === "block") return config.object.gap === 0;
        if (config.preset !== "wave" || config.object.amplitude !== 0)
          return false;
        const { motion } = config.camera;
        return (
          motion.type === "fixed" ||
          (motion.type === "orbit" && motion.angleDeg === 0)
        );
      },
      async initialize(resources, signal) {
        if (config.preset === "block")
          return {
            preset: "block",
            ...(await backends.initializeBlock(resources, signal)),
          };
        if (config.preset === "orbit")
          return {
            preset: "orbit",
            ...(await backends.initializeOrbit(resources, signal)),
          };
        return {
          preset: "catalog",
          ...(await backends.initializeCatalog(resources, signal)),
        };
      },
      session(backend) {
        if (
          typeof backend.evaluate !== "function" ||
          typeof backend.advance !== "function"
        )
          throw new NativeError(
            "Initialization did not supply a runtime evaluator",
          );

        // Evaluation collects owned drawing data. Prepare uses the configuration
        // belonging to this attempt, after the Host has checked its revision.
        if (backend.preset === "block") {
          let cachedSettings: NormalizedConfig["object"] | undefined;
          let motion: Motion;
          let prepare: ReturnType<typeof svgPreparation>;
          return {
            advance: backend.advance,
            evaluate(sample) {
              if (config.preset !== "block")
                throw new NativeError("Obsolete Block evaluator");
              const settings = config.object;
              if (cachedSettings !== settings) {
                cachedSettings = settings;
                motion = blockMotion(settings);
                prepare = svgPreparation(motion);
              }
              const selected =
                sample.kind === "direct"
                  ? sample
                  : object.sample(
                      sample.ticks,
                      settings.easing !== "easeInOutCubic",
                      "pingPong",
                      backend.advance,
                    );
              const table = roles;
              const result = backend.evaluate(motion, selected);
              if (result.status === "failure") return result;
              return {
                status: "success",
                admit() {
                  const pose = ownPose(result.pose, motion, selected);
                  return (context) =>
                    stageRoles(prepare(pose, context, sample), table);
                },
              };
            },
            admit: (result) => result.admit(),
            prepare: (stage, context) => stage(context),
          };
        }

        if (backend.preset === "catalog") {
          return {
            advance: backend.advance,
            pose: backend.pose,
            evaluate(sample, ticks) {
              const current = config;
              const table = roles;
              if (current.preset === "block" || current.preset === "orbit")
                throw new NativeError("Obsolete catalog evaluator");
              const { camera: view, object: settings } = current;
              const selected =
                sample.kind === "direct"
                  ? sample
                  : {
                      kind: "composed" as const,
                      raw: object.position(sample.ticks, backend.advance),
                      loop: settings.loop,
                      easing: settings.easing,
                    };
              const raw =
                sample.kind === "timed" && camera
                  ? camera.position(sample.ticks, backend.advance)
                  : 0n;
              const pose = base(ticks);
              const result =
                pose && backend.command
                  ? backend.command(current, selected, {
                      base: pose,
                      motion: view.motion,
                      raw,
                    })
                  : backend.evaluate(current, selected, { ...view, raw });
              if (result.status === "failure") return result;
              // The sampled zoom is applied once, in preparation.
              const zoom =
                (result as { pose?: CameraPoseSnapshot }).pose?.zoom ??
                view.zoom;
              return {
                status: "success",
                ...progress(ticks),
                admit() {
                  const frame = ownCatalogFrame(result.frame, current);
                  return (context) =>
                    stageRoles(prepareCatalog(frame, zoom, context), table);
                },
              };
            },
            admit: (result) => result.admit(),
            prepare: (stage, context) => stage(context),
          };
        }

        let prepare: ReturnType<typeof orbitPreparation>;
        let cachedConfig: NormalizedConfig | undefined;
        let cachedZoom: number | undefined;
        return {
          advance: backend.advance,
          pose: backend.pose,
          evaluate(sample, ticks) {
            const current = config;
            const table = roles;
            if (current.preset !== "orbit")
              throw new NativeError("Obsolete Orbit evaluator");
            const { object: geometry, camera: view } = current;
            const selected =
              sample.kind === "direct"
                ? sample
                : object.sample(
                    sample.ticks,
                    geometry.easing === "linear",
                    "repeat",
                    backend.advance,
                  );
            const spatial =
              view.motion.type !== "fixed" ||
              view.yawDeg !== 20 ||
              view.pitchDeg !== 25 ||
              view.rollDeg !== 0;
            const raw =
              sample.kind === "timed" && camera
                ? camera.position(sample.ticks, backend.advance)
                : 0n;
            const pose = base(ticks);
            const result =
              pose && backend.command
                ? backend.command(geometry, selected, {
                    base: pose,
                    motion: view.motion,
                    raw,
                  })
                : backend.evaluate(
                    geometry,
                    selected,
                    spatial ? { ...view, raw } : undefined,
                  );
            if (result.status === "failure") return result;
            // The sampled zoom is applied once, in preparation.
            const zoom =
              (result as { pose?: CameraPoseSnapshot }).pose?.zoom ?? view.zoom;
            if (cachedConfig !== current || cachedZoom !== zoom) {
              cachedConfig = current;
              cachedZoom = zoom;
              prepare = orbitPreparation(geometry, zoom);
            }
            return {
              status: "success",
              ...progress(ticks),
              admit() {
                const frame = ownOrbitFrame(result.frame, geometry);
                return (context) => stageRoles(prepare(frame, context), table);
              },
            };
          },
          admit: (result) => result.admit(),
          prepare: (stage, context) => stage(context),
        };
      },
    },
    delay,
    { onTerminal: retire },
  );
  lifecycle?.(
    freeze({ freeze: () => freezeHost(host), thaw: () => thawHost(host) }),
  );

  const assertLive = () => {
    if (inspect(host).status === "destroyed")
      throw new LoaderError("destroyed", "Loader has been destroyed");
  };
  const handle: Loader = {
    ...handleOperations(
      () => config,
      host,
      () => restart(),
    ),
    configure(proposal: MotionConfig) {
      assertLive();
      const next = normalizeConfig(proposal);
      const { status } = inspect(host);
      const fresh =
        status === "hidden" ||
        status === "failed" ||
        config.preset !== next.preset;
      const structural =
        config.preset !== next.preset ||
        surfaceCount(config) !== surfaceCount(next);
      revise(
        host,
        (ticks, advance) => {
          const nextRoles = paint(next);
          if (fresh)
            return () => {
              config = next;
              roles = nextRoles;
              restart();
            };

          const nextObject = object.update(
            next.object,
            next.playback,
            ticks,
            structural,
            advance,
          );
          const nextCamera =
            config.preset !== "block" &&
            next.preset !== "block" &&
            camera &&
            next.camera.motion.type !== "fixed" &&
            config.camera.motion.type === next.camera.motion.type
              ? camera.update(
                  next.camera.motion,
                  next.playback,
                  ticks,
                  structural,
                  advance,
                )
              : cameraTrack(next, structural ? 0 : ticks);
          return () => {
            // A changed configured base or a replacement clears camera
            // intent; an equal base keeps its hold, origin and deadline.
            if (structural || !sameBase(config, next)) intent = undefined;
            config = next;
            roles = nextRoles;
            object = nextObject;
            camera = nextCamera;
          };
        },
        structural,
      );
    },
    reset() {
      assertLive();
      const { status } = inspect(host);
      if (status !== "hidden" && status !== "failed")
        revise(host, (ticks) => () => restart(ticks));
    },
  };
  if (!commands) return freeze(handle);

  // F03 entry checks: terminal, then Block, then (for commands) admission.
  const spatial = () => {
    assertLive();
    if (config.preset === "block")
      throw new LoaderError(
        "unsupported-config",
        "Block does not accept camera commands",
      );
  };
  // The configured-origin adapter (M1); no clock, evaluator or Wasm.
  const configured = (): CameraPoseSnapshot => {
    const { yawDeg, pitchDeg, rollDeg, zoom } = (
      config as Exclude<NormalizedConfig, { preset: "block" }>
    ).camera;
    return {
      orientation: configuredQuaternion(yawDeg, pitchDeg, rollDeg),
      zoom,
    };
  };
  // The complete base pose at `ticks`: an exact stored copy, else one
  // pose-only sample of the running segment on the established instance.
  const sampleBase = (
    ticks: number,
    pose: SampleTransitionPose | undefined,
  ): CameraPoseSnapshot => {
    if (!intent) return configured();
    if (intent.kind === "held") return intent.pose;
    const elapsedUs = ticks - intent.t0;
    if (elapsedUs >= intent.durationUs) return intent.target;
    if (!elapsedUs) return intent.start;
    const result = (pose as SampleTransitionPose)({ ...intent, elapsedUs });
    if (result.status === "failure")
      throw new NativeError("Camera pose evaluation failed");
    return result.pose;
  };
  // Commits a hold unless the same exact pose is already held. Holding the
  // target of a finished segment whose final pose is presented clears the
  // segment without a redraw; any other hold invalidates pending work.
  const hold = (
    pose: CameraPoseSnapshot,
    presented: Intent | undefined,
  ): Commit | undefined => {
    if (intent?.kind === "held" && same(intent.pose, pose)) return undefined;
    const shown =
      intent?.kind === "segment" &&
      presented === intent &&
      same(intent.target, pose);
    return () => {
      intent = freeze({ kind: "held", pose });
      return !shown;
    };
  };
  const commandHandle: CameraLoader = {
    ...handle,
    transitionCamera(input: unknown) {
      spatial();
      const { target, durationUs, easing } = admitCommand(input);
      const accepted = settle(
        transact(host, (ticks, preference, pose, presented) => {
          // M3 rows 2 and 3: the target applies now; no sample or deadline.
          if (!durationUs || (preference && preference !== "full"))
            return [true, hold(target, presented)];
          // Row 4: an exact scheduled duplicate keeps origin and deadline.
          if (
            intent?.kind === "segment" &&
            unfinished(ticks) &&
            intent.durationUs === durationUs &&
            intent.easing === easing &&
            same(intent.target, target)
          )
            return [true];
          const origin = sampleBase(ticks, pose);
          // Row 5: the target equals the complete current sample.
          if (same(origin, target)) return [true, hold(origin, presented)];
          // Row 6: a new segment needs a representable deadline.
          if (durationUs > maxSafeInteger - ticks) return [undefined];
          return [
            true,
            () => {
              intent = freeze({
                kind: "segment",
                start: origin,
                target,
                durationUs,
                easing,
                t0: ticks,
              });
            },
          ];
        }),
        false,
      );
      if (accepted === undefined)
        throw new LoaderError("clock", "Camera deadline is unrepresentable");
      return accepted;
    },
    holdCamera() {
      spatial();
      const value = settle(
        transact(host, (ticks, _, pose, presented) => {
          const sample = sampleBase(ticks, pose);
          return [
            sample,
            intent?.kind === "segment" ? hold(sample, presented) : undefined,
          ];
        }),
        null,
      );
      return value && detach(value);
    },
    getCameraPose() {
      spatial();
      const result = transact(host, (ticks, _, pose) => [
        sampleBase(ticks, pose),
      ]);
      if (result === "stale")
        throw new LoaderError("evaluation", "Loader camera read is stale");
      return detach(settle(result, undefined) ?? configured());
    },
  };
  return freeze(commandHandle);
}

function sameBase(a: NormalizedConfig, b: NormalizedConfig): boolean {
  if (a.preset === "block" || b.preset === "block") return true;
  const p = a.camera;
  const q = b.camera;
  return (
    p.yawDeg === q.yawDeg &&
    p.pitchDeg === q.pitchDeg &&
    p.rollDeg === q.rollDeg &&
    p.zoom === q.zoom
  );
}

/**
 * Test-only construction seam. Called after slot ownership is taken, inside
 * the construction that releases it on failure. Production entries omit it.
 */
export type ConstructionProbe = () => void;

/** Linked into the trusted early bundle. Only createLoader crosses into the app. */
export function loaderFactory(
  enrollment: Enrollment,
  backends: LoaderBackends,
) {
  const create = admittedLoaderFactory(enrollment, backends);
  return function createLoader(options: LoaderOptions): Loader {
    return create(admitOptions(options));
  };
}

/**
 * Creates loaders from options that already passed admission (P-8). Container
 * and ownership checks follow; construction failures release ownership.
 */
export function admittedLoaderFactory(
  enrollment: Enrollment,
  backends: LoaderBackends,
  probe?: ConstructionProbe,
  commands = false,
) {
  return function createAdmitted(options: AdmittedOptions): Loader {
    const { config, delayMs: delay } = options;
    const slot = options.container as HTMLElement;
    let realm: ReturnType<typeof enrolled>;
    try {
      realm = enrolled(enrollment);
      realm.assertSlot(slot);
    } catch {
      throw new LoaderError(
        "invalid-container",
        "Loader requires a connected container in its enrolled document",
      );
    }
    if (getOwner(owners, slot))
      throw new LoaderError(
        "invalid-container",
        "Loader container already has an owner",
      );

    const owner = freeze({});
    setOwner(owners, slot, owner);
    let untrack: Cancel | undefined;
    const retire = () => {
      if (getOwner(owners, slot) === owner) deleteOwner(owners, slot);
      untrack?.();
      untrack = undefined;
    };
    let loader: Loader | undefined;
    try {
      probe?.();
      const platform = browserPlatform(
        enrollment,
        slot,
        (current: NormalizedConfig) =>
          current.preset === "block"
            ? svgSurface(enrollment, slot)
            : current.preset === "orbit"
              ? orbitSurface(enrollment, slot, current.object)
              : catalogSurface(enrollment, slot, current),
      );
      let hooks: PageHooks | undefined;
      const ownedLoader = runtimeLoader(
        config,
        platform,
        backends,
        delay,
        retire,
        (value) => {
          hooks = value;
        },
        commands,
      );
      loader = ownedLoader;
      untrack = realm.track(ownedLoader.destroy, hooks);
      return ownedLoader;
    } catch (cause) {
      if (loader) loader.destroy();
      else retire();
      throw cause;
    }
  };
}
