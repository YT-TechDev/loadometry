# Phase 5A module-sharing evaluation — prospective criteria

Recorded and committed before any timing run of the candidate. This file is not edited after the first candidate run; deviations are reported in the evidence README.

## Question

Should the public package keep one compiled `WebAssembly.Module` per package instance, while every activation still creates its own `WebAssembly.Instance`, linear memory and evaluator state?

## Variants

All variants use the unmodified private runtime sources from main `d94b65c`, the same disposable Phase 5A package entry and the `orbit-d1` Wasm artifact built with the locked toolchain at the repository path (36,589 B, SHA-256 `74eec1b7c44426943227b6d49734cde1de5659bc93d5245190b12a40a9489ef1`).

| Variant | Initialization per activation | Role |
| --- | --- | --- |
| E (baseline) | Decode embedded base64, `WebAssembly.compile(bytes)`, `new WebAssembly.Instance` | Decision baseline |
| S (candidate) | Await one shared decode and compilation per package instance (in flight or completed; a rejected attempt is not retained), then `new WebAssembly.Instance` | Decision candidate |
| F (descriptive) | `fetch` with `no-store`, `WebAssembly.compileStreaming`, `new WebAssembly.Instance` (the current private design) | Delivery comparison only; no acceptance threshold |

## Method

- Engines: Playwright 1.58.2 headless Chromium, Firefox and WebKit on the session VM. Software rendering.
- Page: loopback server, cross-origin isolated (COOP/COEP) for timer resolution, all responses `no-store`.
- Workloads: **single**, one Orbit loader with default configuration; **concurrent**, 32 loaders cycling Block, Orbit, Helix, Crystal, Wave and Particle with default configurations. Slots are 48 × 48 CSS px and `delayMs` is 0. Both variants receive identical workloads.
- Run: a new browser context and page. The cold round mounts the workload once. After destroying it, three warm rounds follow in the same page, 100 ms apart, each with new containers.
- Metric: time from immediately before the first `show()` call to the last instance's first child insertion in its container, observed with a `MutationObserver`, in ms. Per-activation probe timestamps separate decode, compilation (F: fetch plus streaming compilation) and instantiation, and count compilations per page.
- Order: 20 blocks per engine and workload. Each block runs E, S and F once, in the order of the six permutations of (E, S, F) taken cyclically by block index. A run that fails for an infrastructure reason (launch, navigation or protocol error) is reported and repeated at the end of that engine's sequence; no other run is discarded.

## Criteria

Evaluate each engine separately. Adoption requires all criteria in all three engines.

- **C1 concurrent benefit:** concurrent cold median(S) ≤ 0.70 × median(E).
- **C2 single-instance cold non-regression:** for block i, let dᵢ = Sᵢ − Eᵢ (single, cold; n = 20). Let L = max(3 ms, 0.10 × median(E single cold)). The **larger** limit applies: a regression fails only if it exceeds both 3 ms and 10% of the baseline median. Sort d. Pass if d₍₁₅₎, the distribution-free upper bound of the 95.9% confidence interval for the median difference with n = 20, is at most L. If the median of d exceeds L, the result is a regression. Otherwise, if d₍₁₅₎ exceeds L, it is inconclusive.
- **C3 single-instance warm non-regression:** pooling the three warm rounds of the 20 runs (60 values per variant), median(S) ≤ median(E) + L.
- **C4 functional (S):**
  1. One compilation per page for 32 concurrent cold activations.
  2. Peer cancellation isolation: hiding one of two activations that await the same pending compilation does not prevent the other from submitting, and the hidden one publishes nothing.
  3. Failure and retry: an injected failure of the first compilation fails every activation awaiting it with the `initialization` code. The rejection is not retained: a later `show()` compiles again and submits.
  4. Stale completion: destroying the only waiting activation before compilation completes publishes nothing and reports no cleanup diagnostic. The completed module is retained, and the next activation in the page instantiates without another compilation.
  5. Per-instance independence: paused first presentations of the six presets are pixel-identical between E and S, and distinct presets differ.

## Decision rule

- Recommend adoption for v0.1.0 only if C1–C4 hold in all three engines.
- If C1 holds and C4 holds but C2 or C3 is a regression or inconclusive in any engine, recommend deferral and report the engine and values.
- If C1 or C4 fails in any engine, recommend against adoption for v0.1.0.
- F is descriptive input to the Wasm delivery decision. It is compared with E without a threshold.

These are software observations on one VM. They do not establish physical-device latency, remote network latency or supported instance counts.
