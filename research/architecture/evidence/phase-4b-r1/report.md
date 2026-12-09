# Phase 4B-R1 browser compatibility investigation

**REVISE · LM-4B-R1-F01 is confirmed and open.** The fixed SVG renderer rejects genuine DOM accessors and methods in WebKit and Firefox. The tested source-format change restores nominal rendering. WebKit also admits a bound forwarding wrapper through that change, which prevents qualification under H-13. This Draft PR update contains evidence only. Production and Release remain **NOT QUALIFIED**.

The Owner reported a blank iPhone preview and an initialization failure in the persistent Sites evaluation. The reported backend label and 11,803-byte identity are site metadata. This run independently verified the ordinary Wasm bytes and reproduced the initialization failure in desktop Playwright WebKit. The exact cause on the iPhone and the effect of Sites bundling, sandboxing or integration remain unverified. The Sites application was outside the execution scope.

## Source and execution identity

| Item | Identity |
| --- | --- |
| Repository | YT-TechDev/loadometry, ID `1485638285` |
| Draft PR | [#5](https://github.com/YT-TechDev/loadometry/pull/5), `feat/svg-renderer-prototype` |
| Fixed main | `5d6c57d3c4bcf72c7c7d47cec7274a1e7b31fc99`, tree `7fb840f83eb19f0f0684cc31dbc4cc118681eb03` |
| Fixed renderer candidate | `0699bd31cb96e55476c4d3067efd189cb5116247`, tree `0ef0b84222b569aaca39291ddf94ab1ae41618a7` |
| Prior GitHub CI | [47918024480](https://github.com/YT-TechDev/loadometry/actions/runs/47918024480), success. The Web checkout was synthetic merge `15eb68c2f8660fd3ef4e40a145e1b3b1c1aa5efa` with the fixed main and fixed candidate as parents and the candidate's tree. |
| R1 submission | The PR records the evidence commit, tree, CI run and actual checkout. The runtime files are byte-identical to the fixed renderer candidate. |

The unmodified candidate was built from a clean checkout and served on loopback in Codex Cloud on Debian 13 x86-64. Playwright 1.58.2 ran locked Chromium 145.0.7632.6, WebKit 26.0 (revision 2248) and Firefox 146.0.1. The WebKit launcher used the locked WPE MiniBrowser binary with signed Debian runtime libraries extracted into a task-local directory. Each engine compiled the actual 11,803-byte ordinary Wasm artifact with SHA-256 `867f4ada6d0375e39273066a11ab5595401684fd61043ecda621fdc8bf535683`. An independent direct-phase call through its existing binding succeeded and returned eight cubes in each engine.

## Baseline and source-format trial

| Engine | Fixed candidate | Temporary source-format trial |
| --- | --- | --- |
| Chromium 145.0.7632.6 | Acquired the surface, scheduled frames and committed five observed successful evaluations. The live demo mounted six SVG surfaces. | The live demo moved in four distinct screenshots. The independent contact and separated ray checks and focused H-13/H-14 checks passed. |
| WebKit 26.0 | `initialization / acquire`. First cause `Unavailable native SVG operation: get ownerDocument`. SVG acquisition was entered, with zero completed allocations, frame attempts, Host evaluations and commits. The demo showed zero SVG mounts. | Genuine operations were admitted and the demo moved in four distinct screenshots. The contact and separated ray checks passed. The bound-function negative control failed, so the cross-engine publication path remains unqualified. |
| Firefox 146.0.1 | Same first cause and zero allocation, scheduling, evaluation and commit counts as WebKit. | The live demo moved in four distinct screenshots. The independent contact and separated ray checks, negative controls and focused lifecycle checks passed for this trial. |

The same-origin iframe gave the same result as the top-level slot in each engine. The exact whitespace, property descriptors, source strings, acquisition counts, samples and diagnostic messages are recorded in [probe-results.json](probe-results.json). All checked descriptors were found at their expected own-property locations. The five accessor checks cover `Node.prototype.{ownerDocument,parentNode,isConnected,firstChild}` and `Document.prototype.defaultView`. The method checks cover Node insertion and removal, Element attribute and shadow attachment, Document element creation, and Window frame and timer cancellation. In the fixed candidate, both multiline engines reject all 13 checks individually, including both cancellation operations that the actual activation never reaches.

Representative values from the captured calls to `Function.prototype.toString`, with newlines shown as JSON escapes:

| Operation | Chromium | WebKit and Firefox |
| --- | --- | --- |
| Own getter for `Node.prototype.ownerDocument` | `"function get ownerDocument() { [native code] }"` | `"function ownerDocument() {\n    [native code]\n}"` |
| `Element.prototype.setAttribute` | `"function setAttribute() { [native code] }"` | `"function setAttribute() {\n    [native code]\n}"` |

The format trial recognized exact single-line and multiline forms, gated the unprefixed getter spelling on an own accessor descriptor and refused an exposed legacy `MutationEvent` interface. On clean slots it reached actual native scheduling and presentation, with accepted Wasm poses, three Unified faces at exact contact and 24 at separation. All three engines had zero mismatches across 17,089 ray-reference samples outside the edge band. The runtime trial was discarded after the negative-control failure. [ECMAScript source representation rules](https://tc39.es/ecma262/#sec-function.prototype.tostring) · [Pinned JavaScriptCore implementation](https://chromium.googlesource.com/external/github.com/WebKit/webkit/+/a633a8abfee7ea63976bbf236a78fb00b866dbf8/Source/JavaScriptCore/runtime/NativeExecutable.cpp)

## Publication boundary and disposition

WebKit 26.0 renders the genuine `setAttribute`, a bound native `setAttribute` and a bound JavaScript forwarding method named `setAttribute` with the same exact multiline source. The source-format trial admitted a bound native method in the actual renderer acquisition and returned an empty diagnostic list. A separate control gave the bound forwarding function the original own `name` and `length` descriptors. It still returned the same source and used the bound receiver when invoked. The intended test node stayed untouched, the bound test node received the attribute, and the JavaScript forwarding body ran synchronously. The callable proxy produced a different source representation in all three tested engines. The unbound ordinary and named JavaScript replacements also had distinct source. Source, public name, descriptor flags and prototype identity together are insufficient to authorize WebKit's attached writes under H-13 or withdrawal under H-14.

The legacy event probe attached listeners on the slot, ancestors, the mount and its closed shadow subtree. It exercised native insertion, attribute changes and removal. All three locked engines exposed no legacy `MutationEvent` and delivered zero synchronous legacy events. The `MutationObserver` delivered records at the microtask checkpoint. These results apply to the tested browser versions and operations. They do not prevent a JavaScript wrapper from running synchronously or qualify older engines.

The required design decision is how a trusted integration establishes native operation identities in each supported slot realm before consumer script can replace them. A private per-realm bootstrap could retain opaque native references and bind them to the slot's exact document and Window, with an explicit initialization failure when that provenance cannot be established. It would need to cover cancellation and detach as well as render writes. Independent review should test pre-acquisition wrappers and renamed bound functions, post-acquisition overrides, same-origin frames, synchronous legacy events and the complete H-13/H-14 failure traces. This is a trust-boundary change that requires Owner authorization.

## Regression checks and evidence

The checked-in Chromium regression suite was rerun on the restored original runtime. The R1–R8 probes covered freshness, withdrawal and destroy during preparation, replacement, stale frames, immediate removal, detached partial initialization, write failure after one attached write and at-most-once release. The temporary Chromium and Firefox trial also passed the engine-neutral capture, freshness, ownership, release and native-failure checks. WebKit's trial stopped at the bound-native assertion before those lifecycle checks. A passing WebKit regression gate for the renderer depends on a compatible implementation that passes the negative controls.

The original Rust and Web checks passed locally. These include formatting, both Clippy profiles, the four locked Rust test configurations, frozen harness and historical digests, native debug and release candidate conformance, locked npm install, typecheck, Biome, deterministic tests, both Wasm builds, existing Chromium Host and SVG tests, evaluator-input checks and frozen Wasm and TypeScript browser mathematical checks. Each native profile and browser backend passed 523 candidate evaluations. The ordinary Wasm build retained its original hash and byte length.

The R1 diff adds only this report and its raw observation summary. The renderer, Host, Rust Core, Wasm experiment, CI workflow, accepted specifications and historical evidence retain their original bytes. The handoff archive contains the probe scripts, full run records and headless screenshots from the original and temporary trial for comparison. Physical iPhone Safari confirmation through the evaluation site remains pending a safe revised candidate.
