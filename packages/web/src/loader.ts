import { browserPlatform } from "./browser.js";
import { type Enrollment, enrolled, type PageHooks } from "./browser-native.js";
import {
  type EvaluateCatalog,
  ownCatalogFrame,
  prepareCatalog,
} from "./catalog.js";
import { catalogSurface } from "./catalog-surface.js";
import {
  type AdmittedOptions,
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
  type Context,
  type DiagnosticSummary,
  type Platform,
  type Surface,
} from "./host.js";
import { freeze, uncurry } from "./intrinsics.js";
import {
  type EvaluateOrbit,
  orbitPreparation,
  ownOrbitFrame,
} from "./orbit.js";
import { orbitSurface } from "./orbit-surface.js";
import type { Acquisitions } from "./resources.js";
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

export interface LoaderOptions {
  readonly container: HTMLElement;
  readonly config: MotionConfig;
  readonly delayMs?: number | undefined;
}

interface RuntimeEvaluation<Evaluate> {
  evaluate: Evaluate;
  advance: AdvanceTrack;
}

export interface LoaderBackends {
  initializeBlock(
    resources: Acquisitions,
    signal: AbortSignal,
  ): Promise<RuntimeEvaluation<EvaluateBlock>>;
  initializeOrbit(
    resources: Acquisitions,
    signal: AbortSignal,
  ): Promise<RuntimeEvaluation<EvaluateOrbit>>;
  initializeCatalog(
    resources: Acquisitions,
    signal: AbortSignal,
  ): Promise<RuntimeEvaluation<EvaluateCatalog>>;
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
  | ({ preset: "orbit" } & RuntimeEvaluation<EvaluateOrbit>)
  | ({ preset: "catalog" } & RuntimeEvaluation<EvaluateCatalog>);

type StageFrame = (context: Context) => string;
type Evaluated = { status: "success"; admit(): StageFrame };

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
): Loader {
  let config = initial;
  let object = new TrackCursor(config.object, config.playback);
  let camera = cameraTrack(config);
  const restart = (ticks = 0) => {
    object = new TrackCursor(config.object, config.playback, ticks);
    camera = cameraTrack(config, ticks);
  };

  const host = new ActivationHost<Backend, StageFrame, Evaluated>(
    { ...platform, surface: () => platform.surface(config) },
    {
      // D2 adapters supply their own durations from cursor anchors.
      duration: 1,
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
              const result = backend.evaluate(motion, selected);
              if (result.status === "failure") return result;
              return {
                status: "success",
                admit() {
                  const pose = ownPose(result.pose, motion, selected);
                  return (context) => prepare(pose, context, sample);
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
            evaluate(sample) {
              const current = config;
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
              const result = backend.evaluate(current, selected, {
                ...view,
                raw,
              });
              if (result.status === "failure") return result;
              return {
                status: "success",
                admit() {
                  const frame = ownCatalogFrame(result.frame, current);
                  return (context) => prepareCatalog(frame, view.zoom, context);
                },
              };
            },
            admit: (result) => result.admit(),
            prepare: (stage, context) => stage(context),
          };
        }

        let prepare: ReturnType<typeof orbitPreparation>;
        let cachedConfig: NormalizedConfig | undefined;
        return {
          advance: backend.advance,
          evaluate(sample) {
            const current = config;
            if (current.preset !== "orbit")
              throw new NativeError("Obsolete Orbit evaluator");
            const { object: geometry, camera: view } = current;
            if (cachedConfig !== current) {
              cachedConfig = current;
              prepare = orbitPreparation(geometry, view.zoom);
            }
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
            const result = backend.evaluate(
              geometry,
              selected,
              spatial ? { ...view, raw } : undefined,
            );
            if (result.status === "failure") return result;
            return {
              status: "success",
              admit() {
                const frame = ownOrbitFrame(result.frame, geometry);
                return (context) => prepare(frame, context);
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
  return freeze({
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
          if (fresh)
            return () => {
              config = next;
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
            config = next;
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
  });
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
