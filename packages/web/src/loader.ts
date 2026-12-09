import { browserPlatform } from "./browser.js";
import { type Enrollment, enrolled } from "./browser-native.js";
import {
  LoaderConfigError,
  type MotionConfig,
  type NormalizedConfig,
  normalizeConfig,
  snapshotConfig,
} from "./config.js";
import type { Evaluate, Motion } from "./evaluator.js";
import {
  ActivationHost,
  type ActivationStatus,
  type Cancel,
  type CleanupDiagnostics,
  type DiagnosticSummary,
  Host,
  type Platform,
} from "./host.js";
import { freeze, uncurry } from "./intrinsics.js";
import {
  type EvaluateOrbit,
  type OrbitFrame,
  type OrbitGeometry,
  orbitPreparation,
  ownOrbitFrame,
} from "./orbit.js";
import { orbitSurface } from "./orbit-surface.js";
import type { Acquisitions } from "./resources.js";
import { svgPreparation } from "./svg-geometry.js";
import { svgSurface } from "./svg-surface.js";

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

export interface LoaderBackends {
  initializeBlock(
    resources: Acquisitions,
    signal: AbortSignal,
  ): Promise<Evaluate>;
  initializeOrbit(
    resources: Acquisitions,
    signal: AbortSignal,
  ): Promise<EvaluateOrbit>;
}

const NativeError = Error;
const isInteger = Number.isInteger;
const owners = new WeakMap<HTMLElement, object>();
const getOwner = uncurry(WeakMap.prototype.get);
const setOwner = uncurry(WeakMap.prototype.set);
const deleteOwner = uncurry(WeakMap.prototype.delete);
const cleanupDiagnostics = uncurry(ActivationHost.prototype.cleanupDiagnostics);
const inspect = uncurry(ActivationHost.prototype.inspect);
const request = uncurry(ActivationHost.prototype.request);
const show = uncurry(ActivationHost.prototype.show);
const destroy = uncurry(ActivationHost.prototype.destroy);

export class LoaderError extends NativeError {
  constructor(
    readonly code: LoaderErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "LoaderError";
  }
}

type RuntimeHost = Host | ActivationHost<EvaluateOrbit, OrbitFrame>;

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
): Loader {
  const assertLive = (status: ActivationStatus) => {
    if (status === "destroyed")
      throw new LoaderError("destroyed", "Loader has been destroyed");
  };
  const setPaused = (paused: boolean) => {
    assertLive(inspect(host).status);
    request(host)?.pause(paused);
  };
  return freeze({
    show() {
      const { status } = inspect(host);
      assertLive(status);
      if (status === "failed") request(host)?.withdraw();
      show(host);
    },
    hide: () => request(host)?.withdraw(),
    pause: () => setPaused(true),
    resume: () => setPaused(false),
    getConfig: () => snapshotConfig(config),
    getDiagnostics: () => cleanupDiagnostics(host),
    getState() {
      const { status, paused, diagnostic } = inspect(host);
      return diagnostic
        ? { status, paused, error: failure(diagnostic) }
        : { status, paused };
    },
    destroy: () => destroy(host),
  });
}

function blockHost(
  settings: Extract<NormalizedConfig, { preset: "block" }>["object"],
  platform: Platform,
  initialize: LoaderBackends["initializeBlock"],
  delay: number,
  retire: Cancel,
): Host {
  const motion: Motion = freeze({
    h: settings.halfEdge,
    g: settings.gap,
    duration: settings.durationMs * 1_000,
    curve: settings.easing === "linear" ? "Linear" : "EaseInOutSine",
  });
  return new Host(
    platform,
    async (resources, signal) => ({
      evaluate: await initialize(resources, signal),
      prepare: svgPreparation(motion),
    }),
    motion,
    delay,
    { onTerminal: retire },
  );
}

function orbitHost(
  geometry: OrbitGeometry,
  duration: number,
  platform: Platform,
  initialize: LoaderBackends["initializeOrbit"],
  delay: number,
  retire: Cancel,
): ActivationHost<EvaluateOrbit, OrbitFrame> {
  return new ActivationHost(
    platform,
    {
      duration,
      still: false,
      initialize,
      session(evaluate) {
        if (typeof evaluate !== "function")
          throw new NativeError(
            "Initialization did not supply an Orbit evaluator",
          );
        return {
          evaluate: (sample) => evaluate(geometry, sample),
          admit: (result) => ownOrbitFrame(result.frame, geometry),
          prepare: orbitPreparation(geometry),
        };
      },
    },
    delay,
    { onTerminal: retire },
  );
}

/** Linked into the trusted early bundle. Only createLoader crosses into the app. */
export function loaderFactory(
  enrollment: Enrollment,
  backends: LoaderBackends,
) {
  return function createLoader(options: LoaderOptions): Loader {
    const config = normalizeConfig(options.config);
    const { delayMs: delay = 0 } = options;
    if (!isInteger(delay) || delay < 0 || delay > 60_000)
      throw new LoaderConfigError(
        "invalid-config",
        "delayMs must be an integer in [0, 60000]",
      );
    const slot = options.container;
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
    let host: RuntimeHost | undefined;
    try {
      if (config.preset === "block") {
        host = blockHost(
          config.object,
          browserPlatform(enrollment, slot, () => svgSurface(enrollment, slot)),
          backends.initializeBlock,
          delay,
          retire,
        );
      } else {
        const { count, radius, size, durationMs } = config.object;
        const geometry = freeze({ count, radius, size });
        host = orbitHost(
          geometry,
          durationMs * 1_000,
          browserPlatform(enrollment, slot, () =>
            orbitSurface(enrollment, slot, geometry),
          ),
          backends.initializeOrbit,
          delay,
          retire,
        );
      }
      const ownedHost = host;
      untrack = realm.track(() => destroy(ownedHost));
      return loaderHandle(config, ownedHost);
    } catch (cause) {
      if (host) destroy(host);
      else retire();
      throw cause;
    }
  };
}
