import { type Enrollment, enrolled } from "./browser-native.js";
import type { Sample } from "./evaluator.js";
import { descriptor, uncurry } from "./intrinsics.js";
import { loaderFactory } from "./loader.js";
import type { Acquisitions } from "./resources.js";
import { bindBlock, bindOrbit } from "./runtime-wasm.js";

const NativeError = Error;
const fetchResource = uncurry(globalThis.fetch);
const compileWasm = WebAssembly.compileStreaming;
const Instance = WebAssembly.Instance;
const abortedGetter = descriptor(AbortSignal.prototype, "aborted")?.get;
const readAborted = abortedGetter && uncurry(abortedGetter);

/** Linked only into the trusted early entry. The application receives the factory. */
export function browserLoaderFactory(enrollment: Enrollment, wasmUrl: string) {
  enrolled(enrollment);
  const initialize =
    <Geometry, Result>(
      bind: (
        wasm: WebAssembly.Instance,
      ) => (geometry: Geometry, sample: Sample) => Result,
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
          return bind(new Instance(module));
        },
        () => {
          // No native disposal API: retirement drops the managed binding.
        },
      );
      return (geometry: Geometry, sample: Sample) =>
        binding.use((evaluate) => evaluate(geometry, sample));
    };

  return loaderFactory(enrollment, {
    initializeBlock: initialize(bindBlock),
    initializeOrbit: initialize(bindOrbit),
  });
}
