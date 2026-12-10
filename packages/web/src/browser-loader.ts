import { type Enrollment, enrolled } from "./browser-native.js";
import { descriptor, uncurry } from "./intrinsics.js";
import { loaderFactory } from "./loader.js";
import type { Acquisitions } from "./resources.js";
import {
  bindBlock,
  bindCatalog,
  bindOrbit,
  bindTrack,
  type WasmReaders,
  wasmReaders,
} from "./runtime-wasm.js";
import type { AdvanceTrack } from "./track.js";

const NativeError = Error;
const apply = Reflect.apply;
const fetchResource = uncurry(globalThis.fetch);
const compileWasm = WebAssembly.compileStreaming;
const Instance = WebAssembly.Instance;
const abortedGetter = descriptor(AbortSignal.prototype, "aborted")?.get;
const readAborted = abortedGetter && uncurry(abortedGetter);
// The private R3 bundle keeps its early, import-time capture.
const readers = wasmReaders(WebAssembly);

/** Linked only into the trusted early entry. The application receives the factory. */
export function browserLoaderFactory(enrollment: Enrollment, wasmUrl: string) {
  enrolled(enrollment);
  const initialize =
    <Args extends unknown[], Result>(
      bind: (
        wasm: WebAssembly.Instance,
        readers: WasmReaders,
      ) => (...args: Args) => Result,
    ) =>
    async (resources: Acquisitions, signal: AbortSignal) => {
      const binding = await resources.acquireAsync(
        "wasm",
        async () => {
          const module = await compileWasm(
            fetchResource(globalThis, wasmUrl, {
              __proto__: null,
              signal,
            } as RequestInit),
          );
          if (!readAborted || readAborted(signal))
            throw new NativeError("Private Wasm initialization is inactive");
          // Instance and linear memory stay inside the synchronous binding.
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
        evaluate: (...args: Args): Result =>
          binding.use((value) => apply(value.evaluate, undefined, args)),
        advance: ((raw, elapsed, cycleUs, velocity) =>
          binding.use((value) =>
            value.advance(raw, elapsed, cycleUs, velocity),
          )) satisfies AdvanceTrack,
      };
    };

  return loaderFactory(enrollment, {
    initializeBlock: initialize(bindBlock),
    initializeOrbit: initialize(bindOrbit),
    initializeCatalog: initialize(bindCatalog),
  });
}
