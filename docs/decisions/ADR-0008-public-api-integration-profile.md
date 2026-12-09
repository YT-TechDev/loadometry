# ADR-0008 — Public API and integration profile

Status: **Proposed**. Owner approval and an independent trust and lifecycle review are required. Scope: the v0.1.0 public entry, proposed in Phase 5A. No existing decision is superseded. It builds on the Proposed [ADR-0006](ADR-0006-declarative-api-foundation.md) and the Accepted [ADR-0007](ADR-0007-renderer-runtime-direction.md). Package and Wasm delivery are proposed separately in [ADR-0009](ADR-0009-package-wasm-delivery.md).

## Context

The private runtime (D1–D3) works only behind the R3 trusted bootstrap: an inline parser-blocking classic script in the Owner-controlled HTML captures the browser natives, then hands a factory to the application through a dynamic import. R3 also requires a top-level document without legacy mutation events, revokes on every `pagehide` and requires a fresh load after a back/forward cache (BFCache) restore. These conditions qualify the private fixtures. They are not an ordinary npm experience: most applications do not control the first script in `<head>`, and frameworks, Storybook-style iframes and module bundlers cannot preserve the ordering proof.

The developer-experience target is:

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

1. **Profile B, the trusted application realm.** The application and every script in its realm are trusted. The package is an ordinary side-effect-free ES module. It enrolls the realm of `globalThis` at the first `createLoader()` call whose options pass validation. That is late capture: Profile B makes **no R3 claim** about substitutions made before enrollment. After enrollment it uses the captured natives exactly as the private runtime does today. Lifecycle, ownership, commit, cleanup and accessibility semantics are unchanged.
2. **Profile A stays private.** The R3 bootstrap remains the qualified path for the private fixtures and the existing evidence. It is not a public entry in v0.1.0.
3. **Profile C is rejected for v0.1.0.** Publishing both an early-bootstrap entry and Profile B would double the test and support matrix, and its ordering claim cannot survive arbitrary bundlers or frameworks. It can be added later without breaking Profile B.
4. **Small public surface.** Export `createLoader`, `LoaderError` and `normalizeConfig`, plus types. There is no default export, preload call, event or callback, promise-returning method, exported factory, bootstrap, renderer selection or global configuration. The [public API specification](../specifications/public-api-5a.md) defines the signatures and behavior.
5. **One error class.** A single `LoaderError` with `name === "LoaderError"` and a stable `code`. Synchronous throws use `invalid-config`, `unsupported-config`, `invalid-container`, `unsupported-environment` or `destroyed`. A failed activation reports `getState().error` with one of `invalid-container`, `initialization`, `evaluation`, `presentation` or `clock`. Cleanup failures stay in `getDiagnostics()` and never become an error code.
6. **Environment rules.** Importing works anywhere, including server rendering, and performs no DOM access, fetch, timer or Wasm work. `normalizeConfig` works without a document. `createLoader` validates the configuration first, then requires a supported browser realm (`unsupported-environment` otherwise), then a connected `HTMLElement` of the enrolled document that no other loader owns (`invalid-container` otherwise).

## Integration profiles

| | A · R3 early bootstrap | B · Trusted application realm (proposed) | C · Both |
| --- | --- | --- | --- |
| Consumer setup | Inline classic script first in `<head>`; application loaded by callback; synchronous `revoke()` before document rewrites; inline-script CSP hash or nonce | `import { createLoader } from "loadometry"` | Either, by entry |
| Works with Vite, Next.js, React, CDNs, iframes | No ordering guarantee through bundlers; iframes rejected | Yes, subject to the browser floor and the decisions below (Vite, esbuild and React verified in Chromium only; others not) | Split |
| Pre-enrollment substitution resistance | Claimed and qualified (R3) | Not claimed | Per entry |
| After-enrollment native use | Captured natives | Same | Same |
| Evidence reuse | Existing R3 evidence | R3 evidence does not transfer; new validation required | Both, twice |
| Recommendation | Private fixtures only | v0.1.0 public profile | Not for v0.1.0 |

## Requirement mapping

Dispositions: **Retained** (unchanged), **Profile-specific** (holds differently in Profile B), **Amendment** (needs an approved text change), **N/A** (does not apply to Profile B) and **New validation** (Phase 5B evidence required). See [host semantics](../../research/architecture/host-rendering-semantics.md) and the [R3 report](../../research/architecture/evidence/phase-4b-r3/report.md).

| Requirement | Disposition | Profile B statement |
| --- | --- | --- |
| H-01 authority | Retained | The application owns work, progress, cancellation, focus, layout and accessible status; `hide()` withdraws synchronously |
| H-02 evaluation boundary | Retained | Private Wasm binding unchanged; no public ABI |
| H-03 slot | Retained; profile-specific | The container must also belong to the enrolled document (P-3) |
| H-04 sizes, H-05–H-07 view, fit, occlusion | Retained | Unchanged surfaces; Block keeps its fixed-view proof |
| H-08 private renderer | Retained; new validation | A silent CSP style failure was observed; see [ADR-0009 CSP](ADR-0009-package-wasm-delivery.md#csp) |
| H-09 clock | Retained; profile-specific | `performance.now` and the frame scheduler are captured at enrollment, not at parse time |
| H-10–H-12 dispatch, suspension, activation | Retained | Unchanged Host |
| H-13 commit authority | Retained; profile-specific; new validation | The no-reentry write sequence holds relative to the natives captured at enrollment. Substitutions before enrollment are outside the claim. Legacy mutation events remain a hard `unsupported-environment` condition because they would run script inside the write sequence |
| H-14 resource ledger | Retained | Each activation acquires its own Wasm instance and memory through the ledger. Module sharing is not proposed for v0.1.0 ([ADR-0009](ADR-0009-package-wasm-delivery.md#module-sharing)) |
| H-15 accessibility | Retained; new validation | Decorative, `aria-hidden`, `inert`, pointer-transparent. Under a strict `style-src`, the inline `pointer-events` and `display` declarations were lost in all three engines; see ADR-0009 |
| H-16 failure | Retained; amendment | Adds the synchronous `unsupported-environment` code (P-6); generation failures unchanged |
| H-17 isolation and cost | Retained | No work on import (verified in Node); no recurring work while inactive. The public signature deferred by H-17 is the one proposed here |
| R3 early parser-blocking capture | N/A | Replaced by first-use enrollment (P-1) |
| R3 enrollment identity (private WeakMap, original Window, Document and root) | Retained | Identity and document checks unchanged |
| R3 single enrollment | Profile-specific | One enrollment attempt per package instance; its result is final (P-1) |
| R3 top-level only | Amendment (Owner decision) | P-2 |
| R3 no legacy mutation events | Retained | Capability check unchanged |
| R3 `pagehide` revocation and fresh load after BFCache | Amendment (Owner decision); new validation | P-4 |
| R3 callback and dynamic-import handoff | N/A | Ordinary static or dynamic import (P-5) |
| R3 closed shadow DOM ownership | Retained | Protects ordinary node ownership, not isolation from hostile same-realm code |

## Proposed scoped amendments

These change nothing until adopted. Each names the clause it would amend.

- **P-1 Enrollment (ADR-0006 integration and trust; R3 integration ordering).** In Profile B, the package enrolls the realm of `globalThis` during the first `createLoader()` call that passes configuration and option validation. Natives are captured then. Substitutions made earlier by any script are outside the supported profile. The first attempt's result is final for that package instance: after a failure every later call throws `unsupported-environment`. (The Phase 5A prototype retried; Phase 5B implements the final-result rule.)
- **P-2 Nested browsing contexts (R3 top-level restriction).** Owner decision. Option (i) keeps the restriction: every iframe, including Storybook canvases and online sandboxes, throws `unsupported-environment`. Option (ii) lets Profile B enroll the package's own window inside an iframe, with the same document and container rules. A same-origin parent can already reach that realm, so the B trust assumption covers it. **Recommendation: (ii)**, conditional on Phase 5B validation of frame removal, frame navigation and containers from another document. If that validation fails, ship (i) and document it. Not verified in Phase 5A.
- **P-3 Container document (H-03).** A container must be a connected `HTMLElement` whose owner document is the enrolled document. Elements of other documents, SVG or foreign elements and proxies throw `invalid-container`. This states the existing private rule as public behavior.
- **P-4 Page lifecycle (R3 revocation).** Owner decision. Today every `pagehide`, including entry into BFCache, destroys every loader. By code inspection (untested), the restored page then cannot create loaders until a fresh load. **Proposal:** in Profile B, a persisted `pagehide` does not revoke. The frozen page keeps its loaders, which resume under H-11 after `pageshow`. A non-persisted `pagehide` and any document identity change still revoke. Alternative: keep revocation and document that applications must reload. Requires Phase 5B tests in all three engines.
- **P-5 Import (R3 handoff).** The package entry may be imported statically or dynamically from anywhere in the application graph. No callback handoff.
- **P-6 Error model (API proposal; private `LoaderError` and `LoaderConfigError`).** One exported `LoaderError`. Add `unsupported-environment`. Remove `cleanup` from the error-code list in the API proposal (it is a diagnostic, as the private runtime already implements). Narrow `getState().error.code` to `LoaderFailureCode`.
- **P-7 Material (API proposal).** Remove `Material` from the v0.1.0 public type (`material?: never`). The runtime keeps rejecting it with `unsupported-config`, as D3 does.
- **P-8 Explicit `undefined` (configuration validator).** Owner decision. The validator rejects `{ count: undefined }` with `invalid-config`, matching JSON but surprising TypeScript users who do not enable `exactOptionalPropertyTypes`. **Recommendation:** treat an own data property whose value is `undefined` as omitted, in configuration and options, without changing any other admission rule. Snapshots never contain `undefined`. Alternative: keep the rejection and document it.
- **P-9 Multiple package copies.** Each copy has its own enrollment, ownership table and Wasm compilation. Two copies can each claim the same container without detection. Duplicate copies are unsupported; consumers should deduplicate. Check errors by `name` and `code`, not `instanceof`. Not tested in Phase 5A.

## Validation before implementation sign-off

Phase 5B must provide, in Chromium, Firefox and WebKit unless stated:

- Profile B late-capture behavior: substitution of a captured native before and after the first `createLoader()`, documented as unsupported and supported respectively; no global or prototype mutation by the package.
- P-2 iframe tests or the documented rejection; P-4 BFCache behavior in every engine.
- Lifecycle regressions through the public entry: synchronous withdrawal, stale initialization, `destroy()` during initialization, StrictMode double effects and container reuse after `destroy()`.
- SSR import and the typed `unsupported-environment` failure in Node.
- Error codes and messages for every synchronous failure.
- Independent trust and lifecycle review, as ADR-0006 requires.

## Owner decisions

1. Adopt Profile B for v0.1.0, keep Profile A private and reject Profile C for v0.1.0.
2. P-2: allow iframes in Profile B (recommended) or reject them.
3. P-4: BFCache-compatible lifecycle (recommended) or revocation with a required reload.
4. P-6 and P-7: the error model and the removal of material from v0.1.0.
5. Export `normalizeConfig` (recommended: server and form validation of exported JSON without a document).
6. P-8: accept explicit `undefined` as omission (recommended) or keep rejection.
7. Expose `getDiagnostics()` publicly (recommended; it is read-only and already implemented).
8. Require the independent trust and lifecycle review before the Phase 5B implementation is integrated.

## Consequences

Applications get an ordinary import with typed synchronous errors and the existing lifecycle. Security claims become narrower and explicit: Profile B does not defend against code that runs before the first loader is created. The R3 evidence continues to qualify only the private early-bootstrap fixtures. Production and release remain NOT QUALIFIED.
