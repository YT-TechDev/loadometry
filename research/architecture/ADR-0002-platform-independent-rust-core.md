# ADR-0002 — Platform-Independent Rust Core

Status: Accepted

YT-TechDev accepted this design for v0.1.0. [R2-qualified source](evidence/README.md#accepted-design-digests) SHA-256 `dde346f0bdf6a2b3f5bfd3222b164815730c2ea952b75b012dce587a3b947d65`.

Decision owner: YT-TechDev · Target milestone: v0.1.0

## Context

ADR-0001 defines a Web-first geometric loading library. A cube separating and reassembling has a meaningful pose before any pixels are drawn. That computation is a plausible unit of reuse in a browser, a future native Rust application or a managed application. The application still knows whether the request behind the loader has finished.

**HUMAN OWNER DIRECTION.** Prefer Rust for reusable computation and TypeScript for the Web host and consumer-facing API. At the pinned baseline, the repository README described a Rust- and WebAssembly-powered engine. That tree contained no implementation or adopted distribution decision. The README expressed intent. The role of Wasm in a shipped Web package remains **DEFERRED**.

## Decision

**DECISION.** Give one platform-independent Rust Core ownership of computational semantics and their Rust implementation. Limit the kernel to computations used by the initial loading motifs. Qualify it with numerical inputs and outputs without creating a browser, graphics context or window. This decision establishes a reusable unit of engineering even if the initial Web package takes a different execution path.

| Boundary | Owns | Inputs and outputs at this level |
| --- | --- | --- |
| Core | Logical geometry of the motif, supported spatial transforms, playback phase, easing, interpolation, evaluated pose, necessary computational state and numerical validation | Receives motion parameters, explicit time and any required prior computational state. Produces evaluated values or an identifiable validation failure. |
| Platform binding, where needed | Translation of values and errors across a language/runtime boundary, including the lifetime of any transferred or borrowed data | Adapts the Core contract. Exposes only the capabilities its host needs. Representation and ABI remain private design questions. |
| Host integration | Time acquisition, application commands, scheduling, container observation, motion preferences, presentation policy and instance lifetime | Supplies Core inputs or calls an equivalently qualified evaluation path. Gives evaluated geometry and display parameters to the renderer. |
| Renderer | Mapping evaluated geometry to a surface, view-dependent presentation, drawing and release of its platform resources | Receives pose and presentation context from the host. Geometry may be projected or uploaded as needed. |
| Consumer-facing Web API | A TypeScript entry point for choosing a motif, supplying a container and applying presentation intent | Delegates to the Web host. Consumers need no knowledge of Wasm memory, graphics handles or Rust data structures. The application retains control of its own work. |

**Dependency direction.** Read each arrow as “uses”. These are conceptual boundaries, not packages.

```mermaid
flowchart TD
    A["Application"] --> B["Consumer API"]
    B --> H["Web host"]
    H --> R["Renderer"]
    H --> X["Binding when required"]
    X --> C["Rust Core"]
```

The diagram shows the Rust execution path. The host may call a native Rust library directly in a future Rust application. If TypeScript evaluation ships on the Web, it must conform to the same mathematical contract. The renderer receives values through the host. A renderer may choose tessellation, projection or drawing order compatible with the specified pose. It must not recompute playback using its own clock.

**Contract surface now.** Share the meanings of motion input, supplied time, evaluable pose, failure, and who owns each resource. For a given explicit input and computational state, evaluation must be repeatable within the eventual tolerance. Invalid input must be identifiable before an invalid pose becomes observable. Error encoding, recovery or reuse of the last good pose, precision, buffers, indexing, storage layout, trait boundaries, exact method signatures and allocation strategy remain open. This leaves room for batching or in-place evaluation without making either part of a public ABI.

**Dependencies.** Permit portable uses of Rust's standard library. Heap allocation is acceptable when justified by the geometry or state lifetime. Measure reuse and allocation on actual workloads. A mandatory `no_std` or `alloc`-only profile would add qualification work without an identified constrained target. Begin with one logical Core. An additional crate, a math dependency or a general linear algebra framework needs a concrete operation and an advantage in correctness, maintenance or measured cost. A motif requiring translation and interpolation alone does not justify a general camera, quaternion or physics subsystem.

## Rationale

Rust gives future native callers direct access to one implementation. Explicit ownership can clarify who may mutate geometry and how long an evaluation result remains valid. Safe Rust assists with internal memory safety. The bindings must still manage foreign references, invalid inputs and resource lifetimes explicitly. Platform neutrality comes from the dependency boundary and tests. Choosing Rust alone does not supply it.

A small Core concentrates numerical fixes and provides a reference for any other execution path. The costs are a second toolchain for a Web-first project, expertise to maintain it and potentially an interop boundary on each update. The observed warm-computation advantage on one physical machine makes a Rust path worth qualifying. Portability and the size of the genuinely shared computation carry more weight than that timing result.

## Alternatives Considered

| Architectural alternative | Advantage | Trade-off and disposition |
| --- | --- | --- |
| TypeScript-only Core | Single toolchain, simple Web startup and direct integration | Strong option if native reuse stays hypothetical and the supported mathematics stays small. A future native consumer would need a JS runtime or a port. |
| Rust/Wasm-first Web runtime | One numerical implementation for Web and native consumers | Couples every Web integration to loading, compiling and binding the module. The cold-path and deployment costs need qualification. |
| Rust Core with separable Web execution | Preserves future native reuse and allows a Web-specific distribution choice | Preferred architecture. Two production evaluators would require evidence of benefit, common vectors, parity testing and ongoing maintenance ownership. |
| Existing animation or graphics library as the foundation | Supplies mature evaluation or rendering features and reduces custom code | Compare it with the actual motif. Broad features, dependency size and renderer-specific semantics may cost more than the workload warrants. A narrowly justified internal dependency remains possible. |

**Web distribution alternatives under the adopted architecture**

| Web option | Startup, deployment and execution | Maintenance and qualification burden |
| --- | --- | --- |
| Mandatory Wasm | One numerical implementation. Initial use pays for module delivery, compilation, instantiation and boundary adaptation. Caching helps repeat use. | Verify bytes, serving configuration, policy, browser compatibility and startup failures. Batching may reduce per-value calls but can add copies. |
| Optional or lazy Wasm | Can postpone module transfer. Lazy-only execution shifts latency to first use. An optional accelerator may leave the common small workload on another path. | Define pending, denial and teardown behavior. A static waiting cue may suffice during initialization. A full TS fallback adds another numerical implementation and a parity obligation. |
| TS Web evaluation with reusable Rust Core | Web consumers need only the JS bundle and avoid JS/Wasm calls. Rust remains available for conformance work and later native use. | Requires keeping two implementations aligned wherever their supported operations overlap. Weigh actual reuse against carrying a Rust implementation outside the Web critical path. |

A packaging choice must account for the host's actual policy. CSP can govern Wasm compilation separately from permission to load the JS entry point. Streaming instantiation expects an appropriate Wasm MIME type. Test a policy that permits Wasm and one that denies it, as well as asset path, missing-file and incorrect-MIME cases. Preserve the application's policy and its ability to finish a request in every case. Browser support and fallback behavior are open qualification questions. [MDN on CSP](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/script-src) · [MDN on streaming instantiation](https://developer.mozilla.org/en-US/docs/WebAssembly/Reference/JavaScript_interface/instantiateStreaming_static)

## Architectural Invariants

- Core dependencies MUST exclude DOM, browser scheduling, SVG, Canvas, WebGL, WebGPU, UI frameworks including React, Tauri, Windows APIs and .NET runtimes. Platform-neutral math inputs must suffice to run a Core evaluation.
- Hosts own clock acquisition and scheduling. The Core owns the mathematical meaning of supplied time, playback, transforms, easing and interpolation. Implementations share one semantic specification. Frame count, a graphics API and an adapter cannot introduce competing definitions.
- The Core owns its computational data. The host and renderer own their respective platform resources. Bindings manage transfer lifetimes. Destruction of a visual instance must not affect unrelated instances or application operations.
- Reduced-motion preference detection and accessible presentation belong to the host. The host can choose a static cue and omit continuous evaluation. Neither a Core tick nor a rendered pose establishes real progress.
- Keep the binding replaceable and the motion definition independent of rendering objects. Public compatibility commitments require an explicit later decision.

## Consequences

Tauri could reuse the Web host and renderer in its WebView, subject to that WebView's capabilities and resource policies. A native Rust application could call the Core as a library and supply its own clock, UI and renderer. C#/.NET could eventually call a native library through a C-compatible boundary, with explicit ownership and error translation. Only the computational logic is inherently shared in these proposals. Each new host needs its own integration and rendering qualification. None extends the v0.1.0 platform commitment.

## Validation and Evidence

**VERIFIED FACT about records.** Reaggregation of ten warm-update trials per engine and workload reproduces opposite rankings on cloud and physical runs. At eight components the recorded medians are 0.260/0.474 µs (TS/Wasm, cloud) and 0.190/0.091 µs (physical). The same ordering within each environment holds through 4,096 components. In the physical Canvas trials, paired compute-plus-submission intervals span zero at all four workloads. Their endpoint precedes display presentation.

The archived cloud Canvas runs show a +7.70 ms median paired Wasm premium from import request to first submission. The archive's compressed prototype graphs total 2,588 B for TS Canvas and 4,188 B for Wasm Canvas (per-file gzip). These are fixture-specific costs. The physical cold premium and executed Wasm binary identity are **NOT VERIFIED**. Browser, machine and compiler conditions differ together. The role of each change cannot be isolated from these records.

**Evidence for a later distribution decision.** Compare candidate packages under the same device, browser, source fixture, rendering work, cache state and host workload. Record the digest of bytes actually passed to Wasm compilation alongside the toolchain and build flags. Measure delivered bytes, cold first usable visual, warm remount, boundary calls/copies, end-to-end work and input-to-presentation where measurable. Include short waits, reduced motion, disposal during initialization and concurrent instances. Exercise target browsers and deployment policies. Run common numerical vectors and estimate the ongoing cost of parity. Choose a second production backend only if a material benefit survives that comparison. Performance budgets and acceptance thresholds need a separate decision.

## Deferred Decisions

Phase 2B owns numerical conventions, precision, tolerances, time, playback, easing and interpolation contracts. Phase 2C owns host/render responsibilities in detail, container lifetime, scheduling, cleanup and renderer qualification. Wasm distribution, ABI, memory layout, public API, packaging and budgets remain open. Native C ABI, P/Invoke, DLL delivery, native graphics or GUI frameworks and desktop packaging require an actual consumer.

## Reconsideration Conditions

Revisit Rust if the initial geometry has little reusable computation, native integration has no credible user and maintaining Rust materially delays the Web experience. Revisit mandatory or lazy Wasm if controlled cold and end-to-end trials justify its deployment cost across target hosts. Favor a single Web evaluator if parity testing and duplicate maintenance outweigh a second path's measured benefit. Reopen the Core/renderer boundary if a required motif cannot preserve its spatial semantics across a supported renderer without importing platform resources into the evaluator.

## References

- [ADR-0001 — Product Scope and Engine Principles](ADR-0001-product-scope-and-engine-principles.md) · [Pinned repository README](https://github.com/YT-TechDev/loadometry/blob/6f451c1ee857c17e548cdc93bb946bbb9af9688f/README.md)
- Human Owner's Phase 2A execution contract, §§2, 3.1–3.2, 5 and 7. Phase 0 *Independent Pre-Architecture Review*, §§5–8.
- Phase 1 *Comparative Prototype & Empirical Qualification*, §§7–8, 11 and 15. PoC archive, evidence/micro.json, cold.json, sizes.json and toolchains.json. Phase 1-R1 physical JSON, micro.rows and endToEnd, and its accompanying Chrome GPU diagnostic. The Phase 2A report records the full comparison and provenance limits.
