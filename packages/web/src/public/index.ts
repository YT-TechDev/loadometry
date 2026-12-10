// Public entry of the `loadometry` package (ADR-0008 Profile B, ADR-0009).
//
// Importing this module defines functions and frozen tables only. It performs
// no DOM access, resource acquisition, network request, timer, Wasm work,
// enrollment, or global or prototype mutation. The first createLoader() call
// that passes option and configuration admission enrolls the realm in which
// this module was evaluated (P-1). That capture happens after application code
// has run: Profile B makes no claim of resistance to earlier substitution of
// browser built-ins (ADR-0008 trust boundary).
import {
  type Enrollment,
  enrollmentLive,
  enrollRealm,
} from "../browser-native.js";
import {
  type AdmittedOptions,
  admitOptions,
  LoaderConfigError,
  normalizeConfig as normalizePrivate,
  snapshotConfig,
} from "../config.js";
import { descriptor, freeze, uncurry } from "../intrinsics.js";
import {
  admittedLoaderFactory,
  type LoaderBackends,
  type Loader as PrivateLoader,
  LoaderError as PrivateLoaderError,
} from "../loader.js";
import type { Acquisitions } from "../resources.js";
import {
  bindBlock,
  bindCatalog,
  bindOrbit,
  bindTrack,
  type WasmReaders,
  wasmReaders,
} from "../runtime-wasm.js";
import type { AdvanceTrack } from "../track.js";
import type * as Api from "./declarations.js";
import { probe } from "./probe.js";
import { wasm } from "./wasm.js";

export type * from "./declarations.js";

const NativeError = Error;
const NativeTypeError = TypeError;
const apply = Reflect.apply;
const define = Object.defineProperty;
const charCode = uncurry(String.prototype.charCodeAt);

/** One error class with a stable `code`; detect it by `name` and `code` (P-6). */
export class LoaderError extends NativeError {
  declare readonly name: "LoaderError";
  declare readonly code: Api.LoaderErrorCode;

  constructor(code: Api.LoaderErrorCode, message: string) {
    switch (code) {
      case "invalid-config":
      case "unsupported-config":
      case "invalid-container":
      case "unsupported-environment":
      case "initialization":
      case "evaluation":
      case "presentation":
      case "clock":
      case "destroyed":
        break;
      default:
        throw new NativeTypeError("Invalid LoaderError code");
    }
    if (typeof message !== "string")
      throw new NativeTypeError("LoaderError message must be a string");
    super(message);
    define(this, "code", {
      __proto__: null,
      value: code,
      writable: false,
      enumerable: true,
      configurable: false,
    } as PropertyDescriptor);
  }
}
define(LoaderError.prototype, "name", {
  __proto__: null,
  value: "LoaderError",
  writable: true,
  enumerable: false,
  configurable: true,
} as PropertyDescriptor);

function fail(code: Api.LoaderErrorCode, message: string): LoaderError {
  return new LoaderError(code, message);
}

/** Translates private admission and handle errors; nothing private escapes. */
function translate(cause: unknown): unknown {
  if (cause instanceof LoaderConfigError || cause instanceof PrivateLoaderError)
    return fail(cause.code as Api.LoaderErrorCode, cause.message);
  return cause;
}

function guard<T>(call: () => T): T {
  try {
    return call();
  } catch (cause) {
    throw translate(cause);
  }
}

type View = Window & typeof globalThis;

/**
 * Captured at enrollment, before any listener is installed: Wasm compilation
 * and instantiation, base64 decoding, byte storage and abort observation.
 * Each activation decodes, compiles and instantiates its own module; no
 * compiled module is shared (ADR-0009).
 */
function captureBackends(view: View): LoaderBackends {
  const webAssembly = view.WebAssembly;
  const compile = webAssembly?.compile;
  const Instance = webAssembly?.Instance;
  const decode = view.atob;
  const Bytes = view.Uint8Array;
  const NativeSignal = view.AbortSignal;
  const abortedGetter =
    typeof NativeSignal === "function"
      ? descriptor(NativeSignal.prototype, "aborted")?.get
      : undefined;
  if (
    typeof compile !== "function" ||
    typeof Instance !== "function" ||
    typeof decode !== "function" ||
    typeof Bytes !== "function" ||
    typeof abortedGetter !== "function"
  )
    throw new NativeError("Missing WebAssembly, base64 or abort capability");
  const aborted = uncurry(abortedGetter) as (signal: AbortSignal) => boolean;
  // F02: the Wasm accessors are captured here, at enrollment, never at import.
  const readers = wasmReaders(webAssembly);
  if (!readers.exports || !readers.buffer)
    throw new NativeError("Missing WebAssembly instance or memory accessor");

  const initialize =
    <Args extends unknown[], Result>(
      bind: (
        instance: WebAssembly.Instance,
        readers: WasmReaders,
      ) => (...args: Args) => Result,
    ) =>
    async (resources: Acquisitions, signal: AbortSignal) => {
      const sample = probe?.track();
      const binding = await resources.acquireAsync(
        "wasm",
        async () => {
          const text = apply(decode, view, [wasm]) as string;
          const bytes = new Bytes(text.length);
          for (let index = 0; index < text.length; index++)
            bytes[index] = charCode(text, index);
          const module = await compile(bytes);
          probe?.compiled();
          const gate = probe?.gate();
          if (gate) await gate;
          if (aborted(signal))
            throw new NativeError("Wasm initialization is inactive");
          // Instance, linear memory and evaluator state stay per activation.
          const instance = new Instance(module);
          return {
            evaluate: bind(instance, readers),
            advance: bindTrack(instance, readers),
          };
        },
        () => {
          // No native disposal API: retirement drops the managed binding.
        },
      );
      return {
        evaluate: (...args: Args): Result => {
          probe?.evaluated();
          return binding.use((value) => apply(value.evaluate, undefined, args));
        },
        advance: ((raw, elapsed, cycleUs, velocity) => {
          sample?.(elapsed);
          return binding.use((value) =>
            value.advance(raw, elapsed, cycleUs, velocity),
          );
        }) satisfies AdvanceTrack,
      };
    };

  return {
    initializeBlock: initialize(bindBlock),
    initializeOrbit: initialize(bindOrbit),
    initializeCatalog: initialize(bindCatalog),
  };
}

/** P-1 enrollment state of this package instance. */
type Enrolled = {
  readonly enrollment: Enrollment;
  readonly create: (options: AdmittedOptions) => PrivateLoader;
};
let enrollment: "unattempted" | "failed" | "revoked" | Enrolled = "unattempted";

function browserView(): View | undefined {
  // The only dynamic global lookup; servers and workers have no window.
  const view: unknown =
    typeof window === "object" && window !== null ? window : undefined;
  if (!view) return undefined;
  const document: unknown = (view as View).document;
  return typeof document === "object" && document !== null
    ? (view as View)
    : undefined;
}

function enroll(view: View): Enrolled {
  if (enrollment === "unattempted") {
    try {
      // Every capability is checked before the realm installs its listeners.
      const backends = captureBackends(view);
      const identity = enrollRealm(view);
      enrollment = freeze({
        enrollment: identity,
        create: admittedLoaderFactory(
          identity,
          backends,
          probe && (() => probe?.construct()),
        ),
      });
    } catch {
      enrollment = "failed";
    }
  }
  if (enrollment === "failed")
    throw fail(
      "unsupported-environment",
      "This browser realm cannot host Loadometry",
    );
  if (enrollment === "revoked" || !enrollmentLive(enrollment.enrollment)) {
    enrollment = "revoked";
    throw fail(
      "unsupported-environment",
      "The enrolled document is no longer active",
    );
  }
  return enrollment;
}

function publicHandle(loader: PrivateLoader): Api.Loader {
  return freeze({
    show: () => guard(() => loader.show()),
    hide: () => guard(() => loader.hide()),
    pause: () => guard(() => loader.pause()),
    resume: () => guard(() => loader.resume()),
    reset: () => guard(() => loader.reset()),
    configure: (config: Api.MotionConfig) =>
      guard(() => loader.configure(config as never)),
    getConfig: () => loader.getConfig() as Api.NormalizedMotionConfig,
    // Activation failures only report the LoaderFailureCode subset.
    getState: () => loader.getState() as Api.LoaderState,
    getDiagnostics: () => loader.getDiagnostics(),
    destroy: () => guard(() => loader.destroy()),
  });
}

/**
 * Creates one loader for one container. Checks run in the specified order:
 * options and configuration, browser document, enrollment (first call only),
 * live enrollment, container, ownership, then construction.
 */
export function createLoader(options: Api.LoaderOptions): Api.Loader {
  const admitted = guard(() => admitOptions(options));
  const view = browserView();
  if (!view)
    throw fail(
      "unsupported-environment",
      "createLoader requires a browser document",
    );
  const { create } = enroll(view);
  let loader: PrivateLoader;
  try {
    loader = create(admitted);
  } catch (cause) {
    if (cause instanceof PrivateLoaderError) throw translate(cause);
    throw fail("initialization", "Loader construction failed");
  }
  return publicHandle(loader);
}

/** Validates and normalizes without a document. Throws LoaderError. */
export function normalizeConfig(config: unknown): Api.NormalizedMotionConfig {
  return guard(() =>
    snapshotConfig(normalizePrivate(config)),
  ) as Api.NormalizedMotionConfig;
}
