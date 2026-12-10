// Phase 5A disposable package entry (research only, not a production entry).
//
// It prototypes the proposed ordinary-ESM integration ("Profile B": the
// application realm is trusted) on top of the unmodified private runtime:
// the realm is enrolled at the first createLoader() call instead of by an
// early parser-blocking script. This is late capture. It does not carry the
// R3 claim of resistance to substitutions made before enrollment.
//
// Build-time constants select the Wasm delivery and module-sharing variant:
//   __DELIVERY__ "embedded" (base64 in the module) or "external" (asset URL)
//   __SHARED__   one compiled module per package instance, or per activation
//   __PROBE__    research timestamps exposed on globalThis.__loadometryProbe
import { base64, wasmUrl } from "loadometry:wasm";
import { bootstrap } from "../../../packages/web/src/browser-native.js";
import {
  LoaderConfigError,
  normalizeConfig as normalizePrivate,
  snapshotConfig,
} from "../../../packages/web/src/config.js";
import { descriptor, freeze, uncurry } from "../../../packages/web/src/intrinsics.js";
import {
  type LoaderBackends,
  type Loader as PrivateLoader,
  LoaderError as PrivateLoaderError,
  type LoaderOptions as PrivateOptions,
  loaderFactory,
} from "../../../packages/web/src/loader.js";
import type { Acquisitions } from "../../../packages/web/src/resources.js";
import {
  bindBlock,
  bindCatalog,
  bindOrbit,
  bindTrack,
} from "../../../packages/web/src/runtime-wasm.js";
import type { AdvanceTrack } from "../../../packages/web/src/track.js";
import type {
  LoaderErrorCode,
  Loader as PublicLoader,
  LoaderOptions as PublicOptions,
  NormalizedMotionConfig,
} from "./package/index.js";

declare const __DELIVERY__: "embedded" | "external";
declare const __SHARED__: boolean;
declare const __PROBE__: boolean;

const NativeError = Error;
const apply = Reflect.apply;

export class LoaderError extends NativeError {
  override readonly name = "LoaderError";
  constructor(
    readonly code: LoaderErrorCode,
    message: string,
  ) {
    super(message);
  }
}

function publicError(cause: unknown): unknown {
  if (cause instanceof LoaderConfigError || cause instanceof PrivateLoaderError)
    return new LoaderError(cause.code, cause.message);
  return cause;
}

function guard<T>(call: () => T): T {
  try {
    return call();
  } catch (cause) {
    throw publicError(cause);
  }
}

interface Probe {
  decode: number[];
  compile: number[];
  instantiate: number[];
  compiles: number;
  waiting: number;
  failNextCompile: boolean;
  /** Test-only gate that holds a compilation pending until released. */
  gate: Promise<void> | undefined;
}

type View = Window & typeof globalThis;

/** Captured at enrollment, after the application has already run. */
function createBackends(view: View): LoaderBackends {
  const wasm = view.WebAssembly;
  const Instance = wasm.Instance;
  const compile = wasm.compile;
  const compileStreaming = wasm.compileStreaming;
  const fetchResource = uncurry(view.fetch);
  const decodeBase64 = view.atob;
  const charCode = uncurry(String.prototype.charCodeAt);
  const abortedGetter = descriptor(view.AbortSignal.prototype, "aborted")?.get;
  const readAborted = abortedGetter && uncurry(abortedGetter);
  const performance = view.performance;
  const now = uncurry(view.Performance.prototype.now);
  const probe: Probe = {
    decode: [],
    compile: [],
    instantiate: [],
    compiles: 0,
    waiting: 0,
    failNextCompile: false,
    gate: undefined,
  };
  if (__PROBE__)
    (globalThis as { __loadometryProbe?: Probe }).__loadometryProbe = probe;

  const compileEmbedded = async (): Promise<WebAssembly.Module> => {
    const start = now(performance);
    const text = decodeBase64(base64);
    let bytes = new Uint8Array(text.length);
    for (let index = 0; index < text.length; index++)
      bytes[index] = charCode(text, index);
    const decoded = now(performance);
    if (__PROBE__) {
      probe.decode.push(decoded - start);
      probe.compiles++;
      if (probe.failNextCompile) {
        probe.failNextCompile = false;
        bytes = new Uint8Array([0, 97, 115, 109, 0]);
      }
    }
    const module = await compile(bytes);
    if (__PROBE__) {
      probe.compile.push(now(performance) - decoded);
      if (probe.gate) await probe.gate;
    }
    return module;
  };

  const compileExternal = async (
    signal: AbortSignal | undefined,
  ): Promise<WebAssembly.Module> => {
    const start = now(performance);
    if (__PROBE__) probe.compiles++;
    const module = await compileStreaming(
      fetchResource(view, wasmUrl(), {
        __proto__: null,
        cache: "no-store",
        ...(signal ? { signal } : {}),
      } as RequestInit),
    );
    if (__PROBE__) probe.compile.push(now(performance) - start);
    return module;
  };

  let shared: Promise<WebAssembly.Module> | undefined;
  const obtain = (signal: AbortSignal): Promise<WebAssembly.Module> => {
    if (__PROBE__) probe.waiting++;
    if (!__SHARED__)
      return __DELIVERY__ === "embedded"
        ? compileEmbedded()
        : compileExternal(signal);
    if (!shared) {
      // Owned by the package instance, not by an activation: a superseded
      // activation cannot abort it. A rejected attempt is never retained.
      const pending =
        __DELIVERY__ === "embedded"
          ? compileEmbedded()
          : compileExternal(undefined);
      shared = pending;
      pending.catch(() => {
        if (shared === pending) shared = undefined;
      });
    }
    return shared;
  };

  const initialize =
    <Args extends unknown[], Result>(
      bind: (wasm: WebAssembly.Instance) => (...args: Args) => Result,
    ) =>
    async (resources: Acquisitions, signal: AbortSignal) => {
      const binding = await resources.acquireAsync(
        "wasm",
        async () => {
          const module = await obtain(signal);
          if (!readAborted || readAborted(signal))
            throw new NativeError("Wasm initialization is inactive");
          const start = now(performance);
          // Instance, linear memory and evaluator state stay per activation.
          const instance = new Instance(module);
          if (__PROBE__) probe.instantiate.push(now(performance) - start);
          return { evaluate: bind(instance), advance: bindTrack(instance) };
        },
        () => {},
      );
      return {
        evaluate: (...args: Args): Result =>
          binding.use((value) => apply(value.evaluate, undefined, args)),
        advance: ((raw, elapsed, cycleUs, velocity) =>
          binding.use((value) =>
            value.advance(raw, elapsed, cycleUs, velocity),
          )) satisfies AdvanceTrack,
      };
    };

  return {
    initializeBlock: initialize(bindBlock),
    initializeOrbit: initialize(bindOrbit),
    initializeCatalog: initialize(bindCatalog),
  };
}

let factory: ((options: PrivateOptions) => PrivateLoader) | undefined;

function enroll(): (options: PrivateOptions) => PrivateLoader {
  if (factory) return factory;
  const view =
    typeof window === "object" && window !== null
      ? (window as View)
      : undefined;
  if (!view || typeof view.document !== "object")
    throw new LoaderError(
      "unsupported-environment",
      "createLoader requires a browser document",
    );
  try {
    const enrollment = bootstrap(view);
    factory = loaderFactory(enrollment, createBackends(view));
    return factory;
  } catch {
    throw new LoaderError(
      "unsupported-environment",
      "This browser realm cannot host Loadometry",
    );
  }
}

function wrap(loader: PrivateLoader): PublicLoader {
  return freeze({
    show: () => guard(() => loader.show()),
    hide: () => guard(() => loader.hide()),
    pause: () => guard(() => loader.pause()),
    resume: () => guard(() => loader.resume()),
    reset: () => guard(() => loader.reset()),
    configure: (config: PublicOptions["config"]) =>
      guard(() => loader.configure(config as PrivateOptions["config"])),
    getConfig: () => loader.getConfig() as NormalizedMotionConfig,
    // Runtime failures only use the LoaderFailureCode subset (loader.ts failure()).
    getState: () => loader.getState() as ReturnType<PublicLoader["getState"]>,
    getDiagnostics: () => loader.getDiagnostics(),
    destroy: () => guard(() => loader.destroy()),
  });
}

export function createLoader(options: PublicOptions): PublicLoader {
  // Environment-independent validation comes first, so invalid input reports
  // the same code on the server and in the browser.
  guard(() => normalizePrivate(options.config));
  const create = enroll();
  return wrap(guard(() => create(options as PrivateOptions)));
}

export function normalizeConfig(config: unknown): NormalizedMotionConfig {
  return guard(() =>
    snapshotConfig(normalizePrivate(config)),
  ) as NormalizedMotionConfig;
}
