# Phase 4A · Web execution paths and Host foundation

The framework-independent TypeScript Host and two browser execution prototypes are ready for independent Phase 4A review. The recommendation is to advance the private Rust/Wasm path for that review. The Owner retains the distribution decision. Host and Web evaluator qualification are separate decisions. Production and release remain **NOT QUALIFIED**. [Execution-path comparison](comparison.md) · [Independent handover](handover.md)

## Fixed inputs

| Item | Verified identity |
| --- | --- |
| Repository | `YT-TechDev/loadometry`, GitHub ID `1485638285`, default branch `main` |
| Main and signed PR #3 integration | `70bb81e0f57e221966ea4a543c5e2c315b621a03` |
| Qualified Rust candidate | `6b4b6dc62b324065a9320bb6313c1ca7aa79d1b7` |
| Both trees | `31e59d400da75af572dad0ef893b3484f9854551` |
| Signed PR #2 integration | `408f6eb20acb3ad70009cd92675dc39bf705fe04`, tree `b1ff27abeed588aae4adf75817e022fffda5dd22` |
| Installed `LM-MATH-0.1-proposal.2` | `c9a9d6d505a2413c1b604e34c34524d85cf1435bec4e08b78f8803f9dc33e89f` |
| Installed `LM-HOST-0.1-proposal.2` | `83385813603a21ce7b30ecce368be987564ffbfe3a7e456972c8ea6a6827e6af` |
| Host qualification plan | `e5a38c58d63dc9f6b2ee851261b6260454b72ecc118fa0b4cfa9fdd30148facb` |
| Phase 3C audit archive digest recorded in signed PR #3 | `e53330034cfc5a5ca272785f8e7cfe259a7e4310cdfdd70f0b6bd6a290fabe3b` |

GitHub reported both integration signatures as verified and valid. G5a remains historical PASS. Its separate replay reproduced all 103 proposal.1 vectors and their corpus bytes. G5b remains independent PASS for the verifier identity recorded in PR #2, and G5c remains independent PASS for the Rust identity recorded in PR #3. The archive digest was inspected in the signed commit. Archive contents were unavailable. The Phase 3A-R1 and Phase 3B manifests passed on fixed main. The original Phase 3A manifest passed on its historical candidate `38f995ac53d19d226691f9e03aa01bafe81541b9`. Its five superseded verifier files have the R1 identities on main. [Preflight transcript](preflight.log) · [Native baseline excerpts](baseline.log)

## Implementation and scope

- The Host accepts a local HTML slot, a generation-bound visual request and a private evaluator session. A successful eligible commit starts the clock. Explicit pause preserves whole ticks, while visibility, zero size, application suppression and reduced motion govern dispatch. One-shot tokens and a separate context identity reject obsolete work.
- The renderer receives an owned, immutable logical pose. A preparer returns primitive staging. The tested Chromium publication port has a bounded path of native writes to an ordinary, childless, decorative element. ResizeObserver uses physical CSS content dimensions. The browser stub provides DOM submission evidence. SVG projection, fit, occlusion, clipping and the production publication path remain for Phases 4B and 4C.
- Revocation precedes token cancellation and synchronous detachment. Scoped acquisitions account for current uses and late results. The Web Host has no third-party runtime dependencies. Node.js 24.22.3, npm 11.19.1, TypeScript 5.9.3, Biome 2.4.9 and Playwright 1.58.2 were used locally. Host tests use `node:test`. The Web project and all experimental interfaces are private and provisional.
- The Wasm adapter lives in a separate locked crate. Rust production files and dependencies, the accepted documents, frozen verifier and earlier evidence retain their baseline bytes. GitHub CI retains the existing Rust job, extends its feature coverage and adds a read-only Web job. The Draft PR records candidate HEAD, tree and actual CI outcomes. [Scope and integrity logs](integrity.log)

## Observed validation

| Check | Author evidence |
| --- | --- |
| Rust baseline | Formatting, Clippy and both feature configurations passed in debug and release. Both frozen native worker runs passed 523 evaluations and 191 repeated-input groups. The frozen self-check reproduced its declared controls. |
| Phase 4A Rust | Formatting, Clippy and rustdoc passed. LM-3C-F01 passed by exact bit equality for equal minimum-positive-subnormal endpoints. LM-3C-F02 accepted the original separated pose and rejected a three-axis one-ULP shift of only the `+++` cube with `internal-invariant` through the existing conformance admission. Both tests passed with `conformance` in debug and release. F01 also passed with default features in both profiles. Both findings are remediation candidates pending independent confirmation. |
| Host | 36 deterministic tests passed. They cover T1–T8, R1–R8 and 1,000 controlled lifecycle cycles. The cycle test acquired and released 666 resources with zero outstanding resources, timers, frames, listeners or attached roots at settlement. |
| Browser | Headless Chromium exercised both evaluators through the frozen corpus, with 523 evaluations and 191 history groups per path. In the Host fixture, it observed slot attachment, physical size and local DOM removal, ResizeObserver, native media preference changes and visibility listener handling via a controlled document state/event. Native background-tab visibility was unobservable in this headless run. |
| Remaining | Physical browsers and devices, actual rendered pixels, input timing and assistive technology remain outside the observed coverage. LM-2A-F01 remains open. No Q case received a full qualification verdict. |

[Rust validation](rust.log) · [Web validation and resource traces](host.log) · [TDD](tdd.log) · [Browser logs](browser.log) · [H and Q evidence](coverage.md)
