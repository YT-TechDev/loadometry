# Phase 4B-R3 trusted realm bootstrap

The candidate implements the Owner-approved Candidate A for the private, top-level demo. Local implementation and regression checks passed on the three locked Playwright engines. Independent disposition of LM-4B-R1-F01 remains pending. The implementation is constrained by the Candidate A conditions supplied in the task and confirmed by the Owner. The separately named R2 Markdown and raw observation file were unavailable to the execution session, so direct report reconciliation and R2 raw digest comparison are outstanding. Sites integration is **NOT VERIFIED**, physical iPhone Safari is **PENDING**, and Production and Release remain **NOT QUALIFIED**.

| Reference | Identity |
| --- | --- |
| Repository, target | `YT-TechDev/loadometry` (1485638285), [Draft PR #5](https://github.com/YT-TechDev/loadometry/pull/5), v0.1.0 |
| Fixed main | `5d6c57d3c4bcf72c7c7d47cec7274a1e7b31fc99`, tree `7fb840f83eb19f0f0684cc31dbc4cc118681eb03` |
| Original renderer | `0699bd31cb96e55476c4d3067efd189cb5116247` |
| R1 replay base | `dfd5006492532b626c6a8fceb32d425a6c7ad0ce`, tree `3c137993d55b49c60934de86435bd14b3a4ec641`. [CI](https://github.com/YT-TechDev/loadometry/actions/runs/47989077602) |
| Revised candidate | Head, tree, actual synthetic CI checkout and run are recorded in the PR and the handoff manifest. |

## Required integration ordering

The Owner controls the HTML and executes the inline classic bundle under `<head>`, as served by the existing local server at `/svg`. It contains the trusted renderer integration and executes synchronously while the parser is blocked. The script calls the bootstrap, captures the native operation table, establishes a private capability and installs its page lifecycle listener. Only then does it register the callback that imports the application module. The application graph has no static import from the trusted entry. The served page test checks this ordering, requires the single inline script and verifies that raw bootstrap sources and the private bundle are unavailable as fetchable script modules. A second test substitutes `setAttribute` at the start of the actual application entry and confirms that the unmodified native operation still renders six mounts.

```html
<head>
  <!-- Inline the compiled demo bootstrap here as a classic script. -->
  <script>/* dist/private/demo.js contents from the controlled build */</script>
</head>
```

The callback to the private application takes the frozen `mount` and `revoke` operations. Application code calls `mount(slot, motion, evaluatedWasm)` with its own connected HTML slot and uses the returned private instance handle. Before a controlled document rewrite it must synchronously call `revoke()` and let the exact instances withdraw, then perform the replacement. The next enrollment starts from a fresh controlled HTML load. An iframe document is outside this integration profile. The demo carries no global capability. The fixture-only page has a test controller for exact clocks, deliberate faults and observation.

Trusted capture is an integration condition. The proof uses the actual parser and module order. Arbitrary pre-bootstrap substitutions and unannounced reconstruction of the same Document with the original root restored are outside the supported profile. Closed Shadow DOM protects normal node ownership and is outside an isolation claim against hostile same-realm code. The source-format experiment from R1 is absent from the implementation.

## Critical operations

| Boundary | Captured authority and use |
| --- | --- |
| Enrollment and slot | Private WeakMap identity, original Window and Document, initial document root and one-way epoch revocation. Native Window document, Document defaultView and documentElement, and Node ownerDocument and isConnected establish identity. Native HTMLElement title brand and Element namespace reject proxies, SVG and foreign HTML before Host construction. |
| Surface | Native parentNode, firstChild and getRootNode verify structure. Document and ShadowRoot activeElement getters detect a focused shell. Native createElement, createElementNS, attachShadow, setAttribute, appendChild and removeChild operate on fixed owned elements. Shadow options and path tables have null prototypes. |
| Time and dispatch | Native request/cancelAnimationFrame and set/clearTimeout captured together with the exact Window, and Performance.now with its original Performance object. The native wake closure binds epoch, kind, one pending identity and numeric ID. The Host token separately binds the exact generation and operation. A cancellation after document identity changes skips the native call. |
| Observation and release | Captured ResizeObserver constructor, observe/disconnect, content-box and rect accessors, visibility state, EventTarget add/remove and reduced-motion query and match accessor. AbortController constructor, signal getter and abort are captured for the Host. Unsubscription, abort and final release follow visual withdrawal. |
| JavaScript | Early intrinsics cover DOM invocation, private WeakMap and Set bookkeeping, owned diagnostic entries and own-property inspection. Generation state and tokens initialize their optional fields. SVG decode uses captured JSON parsing and finite-number checks to produce owned string tables. The final guard and publication use primitive values and private own data. Timeline commit uses the captured method and private fields. Ledger retirement bars new leases before invoking releases. |

Bootstrap checks the presence of required methods and accessors before registering the capability. The missing-method probe records an initialization/capability error before the frame, surface and application import. When a supported document is revoked, existing instances are destroyed and old capability use fails. `pagehide` revokes even for a persisted page. A returned BFCache page requires a fresh load. The actual navigation test retains old closures from a same-origin opener. For the ID collision subcase only, test registrations supply identical numeric IDs to both kinds and documents. Old delivery and old cancellation have zero effect on the replacement. A separate `document.open` control demonstrates that same-Document original-root restoration alone can pass identity checks. Explicit revocation keeps the restored document inactive.

## Publication and resource traces

Evaluation, admission, geometry, serialization and decode finish before the final guard. The Host verifies the current generation, revision, selected sample, eligibility and attempt. The surface verifies the current enrollment and exact parentage before using fixed native writes. It applies at most 24 path writes, 24 fill writes on palette change, one viewport write and two initial insertions. There is no coercion of consumer objects within that batch. The own SVG is detached before a failed submission reaches diagnostics or an observer checkpoint. Tests instrument the compiled fixture's detached allocation to observe the closed SVG without changing the demo's encapsulation. The two native failure controls substitute invalid names at the sixth allocation or the second attached path update. The latter observed one actual write, withdrawal before the observer, successful evaluation and a separate presentation diagnostic.

The original Chromium CDP tests still run. The engine-neutral path repeats the R1–R8 traces and Q20 probes on all three engines, with test-only observation and fault sites. Coalesced preparation and stale frame/timer callbacks produce zero obsolete visible writes. Withdrawal and destroy remove the private visual before preparation unwinds. A replacement publishes only after old protected work ends. A failing original release produces its original diagnostic and the independent release still executes. Focused, foreign and contaminated shells remain explicit cleanup obligations with the exact shell in the diagnostic. Test controls verify synchronous custom-element and coercion callbacks, blur, and eventual foreign-child disconnect after the visual is gone. Native attached mutations produce zero synchronous legacy mutation events. MutationObserver records arrive at a later checkpoint. The controls were run with same-document reparenting and foreign-document adoption.

## Executed checks and evidence

The unmodified R1 baseline was replayed first. Chromium 145.0.7632.6 mounted and animated. WebKit 26.0 and Firefox 146.0.1 reached `initialization / acquire` with `Unavailable native SVG operation: get ownerDocument`, before any Host evaluation or commit. Direct evaluation of ordinary Rust/Wasm succeeded in all engines. The revised controlled demo was visible and animated in all three locked engines. This is Debian 13 x86-64 headless evidence, with Chromium 145.0.7632.6, WebKit 26.0 and Firefox 146.0.1. The local WPE binary used task-local signed Debian libraries. The ordinary Wasm artifact remains 11,803 bytes with SHA-256 `867f4ada6d0375e39273066a11ab5595401684fd61043ecda621fdc8bf535683`.

- Actual DOM and scheduling controls covered ordinary replacements, named forwarders, renamed bound JavaScript, a bound native with a different receiver, callable proxies, post-capture prototype and global replacements, instance overrides, forged and absent capabilities, HTML proxies, iframe and unregistered documents. The deliberately late lookup reached the replacement, while the actual captured path used zero replacements.
- All three engines matched the independent ray check at 17,089 pixels outside the edge band for exact Unified contact and separated poses. The reversed order control caused 389 mismatches per engine. The wrong contact control exposed 24 nonempty faces where the Unified case uses three. The 24, 48, 160, 320 × 180, 45 × 130 and fractional CSS slots, reduced motion, pause/resume, zero-size restoration and synchronous withdrawal executed in actual browsers.
- Rust formatting, both locked Clippy profiles, all four native test configurations, historical digests, frozen verifier/corpus selfcheck and native debug/release wire and candidate runs passed. Each native profile and each browser mathematical backend passed 523 candidate evaluations.
- Locked `npm ci`, typecheck, Biome, deterministic tests, the existing Chromium Host/SVG checks, `npm run test:browser:realm`, evaluator-input regressions, and frozen Wasm and TypeScript Chromium conformance and decimal tick checks passed. Ordinary and conformance Wasm built with the unchanged locked source.

To replay, use the repository toolchain to build ordinary and conformance Wasm as in CI, then run:

```sh
npm --prefix packages/web ci
npm --prefix packages/web test
npm --prefix packages/web exec -- playwright install chromium webkit firefox
npm --prefix packages/web run test:browser
LOADOMETRY_REALM_CAPTURE=/tmp/loadometry-r3 npm --prefix packages/web run test:browser:realm
node packages/web/test/browser/run.mjs serve
```

Open `/svg` on the local server. The handoff contains baseline raw probes, per-engine headless captures of the revised demo and deterministic poses, logs, candidate identity and CI checkout. The Web job runs the original checks and the cross-engine gate with the locked Playwright dependency. The historical manifest checks the archived workflow blob from the pinned main and all remaining entries from the checkout. Workflow trigger, permissions and full action SHA pins retain their previous values.

Scope is the private capture, browser platform, Host/Ledger boundary, SVG surface and demo entry, Web test infrastructure, the Web CI gate and new evidence. Esbuild is pinned as a build-only development dependency for the private inline bundle. The renderer has no new runtime dependency. SVG geometry and fit, the Rust Core, Wasm mathematics, accepted specifications, historical evidence and the frozen verifier are byte-preserved.
