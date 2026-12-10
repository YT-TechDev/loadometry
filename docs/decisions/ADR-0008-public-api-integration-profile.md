# ADR-0008 — Public API and integration profile

Status: **Accepted** (Profile B, public API, P-1–P-9; P-2 iframes and P-4/BF-1 BFCache adopted **conditionally**). Revised in Phase 5A-R1. Scope: the v0.1.0 public entry. No existing decision is superseded. It builds on the Proposed [ADR-0006](ADR-0006-declarative-api-foundation.md) and the Accepted [ADR-0007](ADR-0007-renderer-runtime-direction.md). Package and Wasm delivery are in the Accepted [ADR-0009](ADR-0009-package-wasm-delivery.md). Signatures and behavior are in the [public API specification](../specifications/public-api-5a.md). The R1 corrections are listed in the [correction summary](../../research/evidence/phase-5a-r1/README.md).

## Adoption record

The Owner approved this decision and the integration of [PR #17](https://github.com/YT-TechDev/loadometry/pull/17). The verified squash merge commit `c68301b5ef429c5b4f397cefb3283bf62af9bae6` (tree `0006bb8faacf7a3e1d359119c96e25be5337c027`, 2026-12-10 JST) records: "Owner-approved ADR-0008 Profile B, public API and P-1 through P-9; iframe, BFCache and BF-1 conditional on qualification." The reviewed tree kept the Proposed status; Phase 5B synchronizes it. The decision text below is the reviewed Phase 5A-R2 text, with the decision markers and the Owner-decision list updated to record the adoption.

| Item | Status |
| --- | --- |
| Profile B for v0.1.0; Profile A private; Profile C rejected for v0.1.0 | Adopted |
| Public surface: `createLoader`, `LoaderError`, `normalizeConfig`, types; `getDiagnostics` | Adopted |
| P-1, P-3, P-5, P-6, P-7, P-8, P-9 | Adopted |
| P-2 nested browsing contexts | Adopted conditionally: supported only if the Phase 5B iframe acceptance passes in all three engines; otherwise the Owner decides between it and the top-level fallback |
| P-4 and BF-1 BFCache lifecycle | Adopted conditionally: supported only if actual restoration is observed and passes in all three engines; otherwise the Owner decides between it and R3 revocation with a documented reload |
| Independent trust and lifecycle review of the Phase 5B implementation | Required before integration |

Conditional adoption is not qualification. No shipping-browser support, public API freeze, publication or release is adopted. Production and release remain NOT QUALIFIED.

## Context

The private runtime (D1–D3) works only behind the R3 trusted bootstrap: an inline parser-blocking classic script in the Owner-controlled HTML captures the browser natives, then hands a factory to the application through a dynamic import. R3 also requires a top-level document without legacy mutation events, revokes on every `pagehide` and requires a fresh load after a back/forward cache (BFCache) restore. These conditions qualify the private fixtures. They are not an ordinary npm experience: most applications do not control the first script in `<head>`, and frameworks, Storybook-style iframes and module bundlers cannot preserve the ordering proof.

The developer-experience target:

```ts
import { createLoader } from "loadometry";

const loader = createLoader({ container, config: { preset: "orbit" } });
loader.show();
try {
  await applicationWork();
} finally {
  loader.hide();
}
loader.destroy(); // on teardown
```

## Decision proposal

1. **Profile B, the trusted application realm.** The application and every script in its realm are trusted. The package is an ordinary side-effect-free ES module that enrolls its realm at the first valid `createLoader()` call. Profile B does **not** inherit R3's early-bootstrap substitution-resistance claim ([trust boundary](#profile-b-trust-boundary)). Lifecycle, ownership, commit, withdrawal, cleanup and accessibility requirements are unchanged.
2. **Profile A stays private.** The R3 bootstrap remains the qualified path for the private fixtures and the existing evidence. It is not a public entry in v0.1.0.
3. **Profile C is rejected for v0.1.0.** Publishing both an early-bootstrap entry and Profile B would double the test and support matrix, and its ordering claim cannot survive arbitrary bundlers or frameworks. It can be added later without breaking Profile B.
4. **Small public surface.** Export `createLoader`, `LoaderError` and `normalizeConfig`, plus types. No default export, preload, event, callback, promise-returning method, exported factory, bootstrap, renderer selection or global configuration.
5. **One error class** with a stable `code`, defined creation-error precedence and enrollment states ([enrollment and creation](#enrollment-and-creation)).
6. **One handle per container in framework integrations.** Configuration changes, including preset changes, go through `configure()`; visibility stays caller-controlled. Phase 5A-R1 corrected the React example accordingly.

## Integration profiles

| | A · R3 early bootstrap | B · Trusted application realm (proposed) | C · Both |
| --- | --- | --- | --- |
| Consumer setup | Inline classic script first in `<head>`; application loaded by callback; synchronous `revoke()` before document rewrites; inline-script CSP hash or nonce | `import { createLoader } from "loadometry"` | Either, by entry |
| Works with bundlers, frameworks, iframes | No ordering guarantee through bundlers; iframes rejected | Yes, subject to browser support and the decisions below. Verified only for the Phase 5A/5A-R1 fixtures (Vite, esbuild, React) | Split |
| Pre-enrollment substitution resistance | Claimed and qualified (R3) | Not claimed | Per entry |
| Evidence reuse | Existing R3 evidence | R3 evidence does not transfer; new validation required | Both, twice |
| Recommendation | Private fixtures only | v0.1.0 public profile | Not for v0.1.0 |

## Profile B trust boundary

Profile B assumes that the application realm is trusted. It distinguishes:

| Category | What it covers | Claim |
| --- | --- | --- |
| Import-time intrinsic references | Module evaluation keeps references to JavaScript intrinsics (for example `Reflect.apply`, `Function.prototype.bind`, `Object.freeze`, `Object.getOwnPropertyDescriptor`, `WeakMap` and `Set` methods), as `packages/web/src/intrinsics.ts` and `config.ts` do today | Taken when the package is evaluated, which may be after other application code. No resistance to earlier substitution is claimed |
| First-use browser capture | At enrollment: window and document identity, DOM, observer, scheduling and clock natives (`bootstrap`), and the Wasm, base64 and abort operations | Taken at the first valid `createLoader()`. No resistance to substitution before that moment |
| Subsequent use of captured operations | Commit writes, scheduling, observation and release use the captured operations | Later substitution of the corresponding globals or prototypes does not redirect them. This is defense in depth, not an isolation boundary |
| Dynamically accessed operations | Properties of consumer objects (`options`, configuration) read during validation; the global `window` lookup at enrollment; constructors and Promise machinery used at call time (for example `Uint8Array` and `await` in the prototype backends) | Ordinary realm behavior; no claim |
| Supported application behavior | Ordinary frameworks and libraries, polyfills installed before first use, CSP, Trusted Types | Supported |
| Outside the trust assumptions | Scripts that replace or wrap built-ins to observe or alter the loader, hostile `Proxy` inputs, hostile same-realm code, a second package copy | Unsupported; behavior undefined |

Side-effect-free import means no DOM mutation, resource acquisition, network request, animation scheduling or initialization work. It does not mean that module evaluation runs no JavaScript.

H-13 is not weakened. The final commit check and the non-reentrant write sequence remain mandatory; Profile B only changes when the natives they rely on were captured. Synchronous withdrawal (H-01, H-14) is unchanged.

**Reconciliation with the Phase 5A prototype** (`research/experiments/delivery-5a/entry.ts`), which is research code, not a conforming implementation:

- It retried enrollment after a failure; P-1 makes the first result final.
- It called `bootstrap()` before capturing the Wasm backends, so a backend capture failure could leave the bootstrap `pagehide` listener installed. Phase 5B must check every capability before installing any listener, or remove it on failure.
- It kept R3's top-level restriction and unconditional `pagehide` revocation; P-2 and P-4 propose otherwise.
- After revocation, its next `createLoader()` would report `invalid-container` (by code inspection); P-1 specifies `unsupported-environment`.
- It read options with ordinary property access and ignored unknown option keys; the specification admits options like configuration data.

## Enrollment and creation

Creation outcomes:

- **A. Configuration or option failure** — `invalid-config` or `unsupported-config`. Enrollment is not attempted.
- **B. Browser capability or enrollment failure** — `unsupported-environment`.
- **C. Container validation or ownership failure after successful enrollment** — `invalid-container`. Enrollment stays valid.
- **D. Successful creation.**
- **E. Later document revocation.**

Validation order and precedence: options and configuration (A), then presence of a browser document (B), then enrollment (B, first call only), then that enrollment is still live (E), then the container (C), then handle construction. The [specification](../specifications/public-api-5a.md#createloaderoptions) lists each step and its code.

Proposed enrollment states of one package instance:

| State | Event | Result | Next state | Retained after the call |
| --- | --- | --- | --- | --- |
| Unattempted | `createLoader` fails A | Throws A code | Unattempted | Nothing |
| Unattempted | No global browser document (server, worker) | `unsupported-environment` | Unattempted | Nothing; no capture attempted |
| Unattempted | Capability check fails (missing operation, legacy mutation events, nested frame if P-2 is rejected, no document root) | `unsupported-environment` | **Failed** | No listener, capture or owner; only the terminal marker |
| Unattempted | Enrollment succeeds, then C | `invalid-container` | Enrolled | Enrollment and its `pagehide`/`pageshow` listeners; no slot ownership |
| Unattempted or Enrolled | All checks pass | Handle (D) | Enrolled | Handle owns the container |
| Enrolled | A or C | Throws that code | Enrolled | No slot ownership or activation resource |
| Enrolled | Unexpected failure during handle construction | `initialization` | Enrolled | Slot ownership released; partial resources released |
| Enrolled | Revocation (non-persisted `pagehide`, document identity change) | Every live handle destroyed (E) | **Revoked** | Destroyed handles remain readable |
| Failed | Any `createLoader` passing A | `unsupported-environment`, no retry | Failed | Nothing new |
| Revoked | Any `createLoader` passing A | `unsupported-environment` | Revoked | Nothing new |

Calls on handles after revocation behave as after `destroy()`: getters, `hide()` and `destroy()` work; other mutating methods throw `destroyed`. A fresh document loads a fresh module instance with its own state. Phase 5A described every failed creation as leaving no state behind; that was wrong for B (terminal) and C (enrollment remains), and is corrected here.

## Iframe lifecycle

Preferred proposal (P-2), conditional on Phase 5B qualification; **not verified**.

- **Enrollment.** The package enrolls its own window and document, the realm in which it was evaluated, whether top-level or nested. It never reaches into a parent or child frame.
- **Containers.** Only connected `HTMLElement`s of that document are accepted. Elements of another document, including a parent's, a child frame's or a `DOMParser` document, throw `invalid-container`.
- **Frame navigation.** Navigation unloads the document and, unless the page enters BFCache, fires a non-persisted `pagehide`, which revokes the package instance. The new document has a new realm and module instance.
- **Frame removal.** Removing an iframe discards its browsing context. The package must not rely on a synchronous notification: browsers may not run its tasks again, and wake-ups may never fire. The guarantee is negative: no publication occurs after the document is retired.
- **Document identity invalidation.** Commit-time checks of window, document, root and slot identity (R3, retained) refuse any write when they fail, and the activation is retired.
- **Pending initialization.** A Wasm compilation that completes after retirement is checked against the generation and document identity and cannot publish; its instance is released if the realm still runs.
- **No stale publication** into a replacement document: replacement documents have their own module instance, and old closures fail identity checks.
- **Observation boundary.** Cleanup diagnostics are reported only while the realm still runs tasks. After frame removal, residual resources are reclaimed with the realm, not reported.

Conservative fallback, if this contract cannot be validated in all three engines: keep R3's top-level restriction for v0.1.0. Every nested browsing context then throws `unsupported-environment`, and the documentation states that Storybook canvases, online sandboxes and embedded widgets are unsupported.

## BFCache lifecycle

Preferred proposal (P-4), conditional on actual restoration evidence; **not verified**. Today every `pagehide` revokes, and by code inspection the restored page cannot create loaders until a fresh load.

| Event or condition | Proposed behavior |
| --- | --- |
| Persisted `pagehide` (`event.persisted === true`) | No revocation. Increment the presentation revision so prepared submissions become stale. Resources (surface, Wasm instance, observers, tokens) are retained. Record a freeze sample on the Host clock if a running timeline exists |
| Frozen interval | Scripts do not run; no work is scheduled |
| Persisted `pageshow` | Sample the clock (H-09 checks: finite, not regressing; otherwise clock failure). Apply BF-1 below. Re-read reduced motion, document visibility and slot size before the next eligible presentation. Request one wake-up under H-10. Generation unchanged |
| Non-persisted `pagehide` | Revoke as in R3: every live handle is destroyed and the package instance becomes Revoked |
| Document replacement or identity change | Revoke |
| Pending initialization across a freeze | Continues after restore; completion is checked against the unchanged generation and the new revision, then may publish at the next eligible opportunity |
| Timeline origin not established | Nothing to rebase; the first commit after restore establishes the origin as usual. A configured delay is a lower bound and may count frozen time |
| Explicit pause | Held ticks are unchanged; `paused` stays true |
| Hidden loader | Nothing to do |
| Reduced motion | Static pose; the preference is re-evaluated at `pageshow` |

**BF-1 time semantics (scoped amendment to H-11) (adopted conditionally).** The frozen interval between a persisted `pagehide` and its `pageshow` contributes zero elapsed time to both object and camera tracks: running segments are re-anchored at the restore sample, so the visual resumes from the pose it had when frozen. This is independent of whether a browser's monotonic clock advances while frozen. H-11 otherwise keeps counting hidden intervals after the origin. Alternative: count the interval under H-11, which makes the restored pose depend on undocumented per-engine clock behavior; not recommended.

Phase 5B acceptance must observe actual restoration (`pageshow` with `persisted === true` and a page-scoped marker that survived), distinct from a fresh load. Synthetic `pagehide`/`pageshow` dispatch may supplement but not substitute for it. If actual restoration cannot be produced in a required engine, that item is BLOCKED and the Owner decides the supported behavior: the conservative option is R3 revocation with a documented reload requirement.

## Requirement mapping

Dispositions: **Retained** (unchanged), **Profile-specific** (holds differently in Profile B), **Amendment** (needs an approved text change), **N/A** (does not apply to Profile B) and **New validation** (Phase 5B evidence required). See [host semantics](../../research/architecture/host-rendering-semantics.md) and the [R3 report](../../research/architecture/evidence/phase-4b-r3/report.md).

| Requirement | Disposition | Profile B statement |
| --- | --- | --- |
| H-01 authority | Retained | The application owns work, progress, cancellation, focus, layout and accessible status; `hide()` withdraws synchronously |
| H-02 evaluation boundary | Retained | Private Wasm binding unchanged; no public ABI |
| H-03 slot | Retained; profile-specific | The container must also belong to the enrolled document (P-3) |
| H-04 sizes, H-05–H-07 view, fit, occlusion | Retained | Unchanged geometry; Block keeps its fixed-view proof |
| H-08 private renderer | Retained; amendment (S-1); new validation | A strict `style-src` produced `submitted` without visible Orbit ink; S-1 ([ADR-0009](ADR-0009-package-wasm-delivery.md#csp)) |
| H-09 clock | Retained; profile-specific | `performance.now` and the frame scheduler are captured at enrollment |
| H-10 dispatch, H-12 activation | Retained | Unchanged Host |
| H-11 suspension | Retained; amendment (BF-1) | Frozen BFCache interval excluded |
| H-13 commit authority | Retained; profile-specific; new validation | Unchanged requirement; captured natives date from enrollment. Legacy mutation events remain a hard `unsupported-environment` condition because they would run script inside the write sequence |
| H-14 resource ledger | Retained | Per-activation Wasm instance and memory; no module sharing in v0.1.0 ([ADR-0009](ADR-0009-package-wasm-delivery.md#module-sharing)) |
| H-15 accessibility | Retained; new validation | Under strict `style-src` the inline `display` and `pointer-events` declarations were lost; S-1 restores them |
| H-16 failure | Retained; amendment (P-6) | Adds synchronous `unsupported-environment` and construction `initialization` |
| H-17 isolation and cost | Retained | No work on import (verified in Node); no recurring work while inactive. The public signature deferred by H-17 is the one proposed here |
| R3 early parser-blocking capture | N/A | Replaced by first-use enrollment (P-1); no substitution-resistance claim |
| R3 enrollment identity | Retained | Private WeakMap, original window, document and root checks |
| R3 single enrollment | Profile-specific | One attempt; result final (P-1) |
| R3 top-level only | Amendment (P-2) | Iframe lifecycle above |
| R3 no legacy mutation events | Retained | Capability check unchanged |
| R3 `pagehide` revocation, fresh load after BFCache | Amendment (P-4, BF-1); new validation | BFCache lifecycle above |
| R3 callback and dynamic-import handoff | N/A | Ordinary import (P-5) |
| R3 closed shadow DOM ownership | Retained | Protects ordinary node ownership, not isolation from hostile same-realm code |

## Scoped amendments

Adopted as recorded above; P-2 and P-4/BF-1 conditionally.

- **P-1 Enrollment (ADR-0006 integration and trust; R3 ordering).** Only a `createLoader()` call that passes option and configuration validation can attempt enrollment, of the realm in which the package was evaluated. The first attempt's result is final. Failure leaves no listener or capture behind. Revocation is terminal for the package instance. The [state table](#enrollment-and-creation) is normative.
- **P-2 Nested browsing contexts (R3 top-level restriction) (adopted conditionally).** Allow Profile B in iframes under the [iframe lifecycle](#iframe-lifecycle), conditional on qualification; otherwise the conservative fallback.
- **P-3 Container document (H-03).** A container must be a connected `HTMLElement` of the enrolled document, not owned by another live loader of the package instance. Failure is `invalid-container` and does not affect enrollment.
- **P-4 Page lifecycle (R3 revocation) (adopted conditionally).** The [BFCache lifecycle](#bfcache-lifecycle), with BF-1, conditional on actual restoration evidence.
- **P-5 Import (R3 handoff).** Static or dynamic import from anywhere in the application graph.
- **P-6 Error model.** One `LoaderError`; add `unsupported-environment`; a synchronous `initialization` for unexpected construction failure; remove `cleanup` from error codes; `getState().error.code` is `LoaderFailureCode`.
- **P-7 Material.** `material?: never` in v0.1.0; the runtime keeps `unsupported-config`.
- **P-8 Explicit `undefined` (configuration validator; options) (adopted).** Omission only for an own data property that the selected variant recognizes and makes optional, in an otherwise admissible object; admissibility is decided first ([admission](../specifications/public-api-5a.md#admission)). Alternative: keep rejecting all explicit `undefined`, and declare optional properties without `| undefined`.
- **P-9 Multiple package copies.** Unsupported; each copy has its own enrollment, ownership table and compilation, and two copies can each claim one container without detection.

## Validation before integration

The [Phase 5B plan](../phase-5b-plan.md) lists mandatory acceptance: error precedence, enrollment transitions, P-8 admission, React regressions, Profile B trust tests, actual iframe lifecycle, actual BFCache restoration, strict-CSP rendering, a Next.js production fixture and packed-tarball checks. An independent trust and lifecycle review of the actual Phase 5B implementation is required before integration.

## Owner decisions

1. **Decided:** Profile B for v0.1.0; Profile A stays private; Profile C rejected for v0.1.0.
2. **Decided:** P-1 enrollment states, including terminal failure and revocation.
3. **Decided conditionally:** P-2 iframe support under the stated contract, subject to Phase 5B qualification.
4. **Decided conditionally:** P-4 and BF-1, subject to actual restoration evidence.
5. **Decided:** P-6 and P-7.
6. **Decided:** export `normalizeConfig` and `getDiagnostics`.
7. **Decided:** P-8 bounded `undefined` omission.
8. **Decided:** an independent trust and lifecycle review of the Phase 5B implementation is required before integration.

## Consequences

Applications get an ordinary import with typed synchronous errors and the existing lifecycle. Security claims become narrower and explicit: Profile B does not defend against code that runs before the first loader is created or against hostile same-realm code. The R3 evidence continues to qualify only the private early-bootstrap fixtures. Production and release remain NOT QUALIFIED.
