# Phase 5B-R2 final targeted runtime remediation

The independent Phase 5B-Q-R1 review of the Phase 5B-R1 candidate returned **REVISE**: item 14 was performed and its acceptance criteria were not met. Its findings F01 and F04 were resolved; F02, F03 and F05 were not. Phase 5B-R2 corrects F02, F03 and F05 with the smallest compatible changes and preserves F01 and F04.

The review report (`LOADOMETRY-5B-Q-R1-JA.md`) was not supplied to this session: it is not in the repository, the local download folder, or the comments and reviews of [PR #18](https://github.com/YT-TechDev/loadometry/pull/18). The finding statements below come from the Owner's Phase 5B-R2 instruction. The reviewer's exact reproduction steps, records and audit details are therefore not quoted; each finding was reproduced independently with the controlled local fixtures listed below.

Scope and limits:

- Candidate before R2: `92713b2554eb4909f5db12d6ead960f7c00bee06` (tree `0050d4d962cf6b84d22ac09083a908de087b9bb5`). The [Phase 5B](../phase-5b/README.md) and [Phase 5B-R1](../phase-5b-r1/README.md) evidence and their raw records are preserved unchanged.
- Every result below was observed on headless engines on one Linux VM, with the same toolchain and engines as Phase 5B and 5B-R1 (Node 24.22.3; Playwright Chromium 145.0.7632.6, Firefox 146.0.1, WebKit 26.0).
- No browser version, native Safari, physical device or network delivery is claimed.
- No public API, declaration, architecture decision, trust boundary, renderer or dependency changed. The adopted architecture was not reopened.
- Item 14 needs a renewed independent differential review. Production and release remain NOT QUALIFIED.
- Nothing was merged, published, tagged, released or deployed.

Record types used on this page:

- **Implementation-session tests** were run in this session.
- **Inherited evidence** is from Phase 5B or 5B-R1, reused where this page says why.
- **CI evidence** is from GitHub Actions on the pushed candidate.

## Method

Each finding was handled in the same order:

1. Establish the contract.
2. Write a controlled local regression test.
3. Run it against the unchanged Phase 5B-R1 tarball (`f7e1ed2c…`, the recorded R1 build).
4. Apply the smallest correction.
5. Rebuild, and run the same test against the corrected tarball.

Pre-fix records:

- [Browser checks, three engines](raw/pre-fix-r2-checks.json): 27 passed, 27 failed. Of the passes, 21 are the Phase 5B-R1 rows of items 2 and 8 run alongside, as a control; the other 6 are the R2 `pause` and motion rows, which do not reproduce a finding (below).
- [Node](raw/pre-fix-node.json): 3 of the 3 new rows failed.
- [Node `--jitless`](raw/jitless-import.json): the R1 import fails without a deleted global.

The regression tests are in:

- `packages/loadometry/test/remediation-r2.mjs`: browser checks, run by `acceptance.mjs`; `--r2-only` runs only these.
- `node.mjs`: fresh-process import rows.
- The test harness (`pages/harness.js`) can delete globals before the import (`?remove=`) and restore them, and its CSSOM fault injector can match by element.

## Findings

### F02 Import safety and capability admission

**Contract.** The [public API specification](../../../docs/specifications/public-api-5a.md) and [ADR-0008](../../../docs/decisions/ADR-0008-public-api-integration-profile.md) set these rules:

- Importing is side-effect-free and safe in Node and server rendering.
- `normalizeConfig` works without a document.
- Only step 3 of a call that passed steps 1 and 2 can establish enrollment, and precedence follows the step order.
- Under first-use browser capture, the Wasm, base64 and abort operations are taken at enrollment, at the first valid `createLoader()`.
- A realm that cannot provide a required capability fails enrollment terminally with `unsupported-environment`, before any listener or resource is acquired.

**Root cause.** Two shared modules of the public entry captured host capabilities when the module was evaluated:

- `host.ts` read `AbortController`, its `abort` method and its `signal` accessor.
- `runtime-wasm.ts` read the `WebAssembly.Instance.prototype.exports` and `WebAssembly.Memory.prototype.buffer` accessors.

Where either global was missing, evaluating the entry threw a `ReferenceError` before any export was reachable. As a result, `normalizeConfig` and the step-1 diagnostics were unavailable, and enrollment could not report `unsupported-environment`. `atob`, `AbortSignal`, `ResizeObserver` and `matchMedia` were already read only at enrollment.

**Pre-fix reproduction** (R1 tarball `f7e1ed2c…`):

- Node, in a fresh process per set with the globals deleted before the import: the import fails with `ReferenceError: AbortController is not defined` or `ReferenceError: WebAssembly is not defined` ([record](raw/pre-fix-node.json)).
- Node `--jitless`, where V8 provides no `WebAssembly` and nothing is deleted: `ReferenceError: WebAssembly is not defined` ([record](raw/jitless-import.json)).
- Three engines, with the harness deleting the globals before the import: the page records `load: ReferenceError …` for all three removal sets ([record](raw/pre-fix-r2-checks.json)).

**Correction.**

- `capture()` captures the `AbortController` constructor, its `abort` method and its `signal` accessor in both profiles, and fails with a capability error when one is missing. The realm offers `abortable()`, a frozen `{ signal, abort }` pair made from those captured natives.
- The `Platform` interface gains `abortable()`. The Host creates each activation's pair through its platform and aborts it on retirement through the pair. No global lookup happens after enrollment.
- `runtime-wasm.ts` exports `wasmReaders(WebAssembly)`, which captures the two accessors, and the binders take the readers as an argument.
  - Profile B captures them in `captureBackends`, after its existing checks, and requires both before `enrollRealm` installs any listener.
  - The private R3 bundle captures them at its existing early import (`browser-loader.ts`), so R3 keeps its trusted-bootstrap timing.
- `captureBackends` now checks that `AbortSignal` is a constructor before reading its prototype, instead of relying on a `TypeError`.
- The capability list only gained entries: the abort operations in `capture()`, and `removeProperty` for F05. No exception handling was added; the existing step-3 handler marks the enrollment Failed.

**Post-fix result** (R2 tarball `00be0449…`):

- Node: the three import rows pass, 7 of 7 with the existing rows ([record](raw/node.json)).
- Node `--jitless`: the package imports, `normalizeConfig` accepts, an invalid configuration gives `invalid-config` and valid creation gives `unsupported-environment` ([record](raw/jitless-import.json)).
- Three engines: every row of all three removal sets passes ([R2 checks](raw/r2-checks.json), [full acceptance](raw/acceptance.json)).

**Boundary coverage.**

- Removal sets:
  - `AbortController`;
  - `WebAssembly`;
  - `AbortController`, `AbortSignal`, `WebAssembly` and `atob`, plus `ResizeObserver` and `matchMedia` in browsers.
- Rows checked in every set:
  - three exports and `normalizeConfig`;
  - step-1 codes before and after the failed enrollment: `invalid-config`, `unsupported-config`, an invalid delay and a missing container;
  - valid creation gives `unsupported-environment` twice, and again after the globals are restored (Failed is terminal);
  - the package adds no listener, shadow root or container child, and the page has no error.
- The Phase 5B-R1 capability checks and the item 5 import-purity checks are unchanged and still pass.

**Limitations.**

- Intrinsics guaranteed by the ES2022 build target (`DataView`, `BigInt`, `ArrayBuffer`) are still referenced at module evaluation, as the specification permits. Deleting them is out of scope.
- The browser fixtures delete globals in an ordinary page. No shipping browser without `AbortController` or `WebAssembly` was available; Node `--jitless` is the one natural environment observed.

### F03 Revocation during wake cancellation

**Contract.** ADR-0008 lifecycle: in the Enrolled state, a document identity change revokes. Every live handle is destroyed (E), and the state becomes Revoked, which is terminal. After valid admission, later creation reports `unsupported-environment`. Phase 5B-R1 made `current()` revoke on any detected loss. A separate wake-cancellation safety rule still holds: never send an old native ID to the scheduler of a replacement `Window`.

**Root cause.** The cancellation closure returned by `wake()` checked `originalDocument()` directly. On a loss it correctly skipped the native cancellation, but it returned without revoking. A synchronous `hide()` or `destroy()` during the loss reaches this closure through Host retirement, and `pause()` through disarming. If the original root was then restored in the same task, every later check saw the original identity again. The enrollment survived a detected loss: peers kept running and new loaders could be created. `originalDocument()` has no other caller; every other identity check goes through `current()`, the restore listener or `enrollmentLive()`, all of which revoke.

**Pre-fix reproduction.** One page (test build) holds five handles:

- `animating`: Helix, with a frame wake pending;
- `paused`: Crystal, paused;
- `pending`: Wave, with its Wasm compilation held by the probe;
- `delayed`: Particle, with its 3,000 ms delay timer armed;
- `hidden`: Orbit, hidden.

The test replaces `document.documentElement` and makes one synchronous call during the loss: `hide()`, `pause()` or `destroy()` on `animating` (frame path) or on `delayed` (timer path). It then restores the original root in the same task.

On the R1 tarball, four of the five variants reproduced the finding in each of the three engines: frame `hide` and `destroy`, and timer `hide` and `destroy`. After the restore:

- the peers stayed `submitted` or `pending`;
- the held compilation published once released (`pending` → `submitted`), and evaluations rose from 5 to 36–86;
- a new loader was created (`accepted`);
- `show()` on a peer succeeded.

The `pause` variant already revoked before the fix, because the pause path reaches a `current()` check in the same call, which R1 made revoke. It is kept as a regression row.

**Correction.** In `browser-native.ts`, a Profile B cancellation that detects the loss calls `revoke()` and returns. It still never calls `cancelAnimationFrame` or `clearTimeout` with the old ID.

The existing revocation properties carry over unchanged:

- `revoke()` clears the live epoch first, so it is idempotent and a reentrant check returns false.
- It destroys every tracked handle with per-handle isolation.
- A handle that is mid-retirement sees no active generation and keeps its own diagnostics.
- R3 does not revoke here, as before, because its contract revokes on `pagehide` and refuses writes at commit time.

The following stay distinct:

- identity invalidation, which revokes;
- slot invalidation, which retires one loader;
- suspension, a persisted `pagehide` freeze;
- terminal revocation.

**Post-fix result.** All five variants pass in each engine ([R2 checks](raw/r2-checks.json), [full acceptance](raw/acceptance.json)):

- Every handle is `destroyed` before the root is restored. Restoring the root does not restore the enrollment.
- The released compilation and the timer never evaluate or publish; the evaluation count is unchanged.
- After valid admission, `createLoader` gives `unsupported-environment`, while an invalid configuration still gives `invalid-config`. `show()` on a peer gives `destroyed`.
- No container child, cleanup diagnostic or page error remains. Reentrant destruction of the retiring handle and its peers skips none of them.

The Phase 5B-R1 revocation checks still pass (root replacement, and `document.open()`). So does the container-removal control: only the removed container's loader retires and the enrollment stays live. The iframe items (11 of 11 per engine) and the private R3 realm suite also pass.

**Limitations.** The loss is modelled by replacing and restoring `document.documentElement` in one task. `document.open()` and navigation are covered by the Phase 5B-R1 revocation checks and the [iframe items](../phase-5b/README.md), not by a restore.

### F05 Exact Orbit CSSOM verification

**Contract.** S-1, H-08 and H-13: a submitted frame must hold the expected current presentation. A missing, stale or incomplete declaration must not report a submission. On failure, the surface is withdrawn synchronously under the existing presentation-failure semantics.

**Root cause.** Phase 5B-R1 compared each read-back declaration with the prepared number using `|actual − expected| ≤ 1e-3 + 1e-5·|expected|`. Engines serialize these values at different precisions:

- Chromium and Firefox use six significant digits, with exponent notation in Chromium at 1e6 and above.
- WebKit uses six decimals.
- Firefox omits a zero `translate` Y.

The tolerance was wider than the serialization step, so a stale declaration whose canonical value differed from the frame's was accepted whenever it was numerically close. An unchanged stale value then stayed visible while the loader reported `submitted`.

**Pre-fix reproduction.** Two identical static loaders, A and B, run in identical containers under the strict CSP with reduced motion, so the pose is deterministic. The test suppresses one `setProperty` write of one per-frame property of one of A's discs; the fault matches the element. Then A and B are reconfigured with `object.size = 0.25 + δ`, so A's disc keeps the previous frame's canonical declaration, while B shows the intended one.

Rows cover four containers, three properties and seven size deltas, 84 rows per engine:

- containers: 48×32, 240×160, 4000×3000, and 2,400,000×1,600,000, which reaches Chromium's exponent notation;
- properties: `width`, `height`, `transform`;
- δ from 1e-15 to 1e-3.

Each row is classified from the browser's own strings:

- *identical*: A's stale string equals B's intended string;
- *distinct within the R1 tolerance*: the R1 rule, applied to the stale string and the suppressed written value, accepts it;
- *distinct beyond it*.

On the R1 tarball, every distinct row within the tolerance stayed `submitted` with the stale declaration visible, in all three engines:

- Chromium: 21 of 84 rows;
- Firefox: 20 of 84 rows;
- WebKit: 42 of 84 rows.

Two examples:

- Chromium at 240×160: `width` stale `20.5714px`, intended `20.5715px`.
- Chromium at the exponent size: `transform` stale `translate(822343px, 881568px)`, intended `translate(822343px, 881567px)`.

Rows beyond the tolerance failed and identical rows stayed submitted, as expected.

**Correction** (`orbit-surface.ts`, `browser-native.ts`):

- Each drawing owns one private span created with the drawing. It is never attached, exposed or styled otherwise, and it is released with the drawing. It is the canonical reference.
- During preparation (`stage`, before the Host's final commit guard), the new realm operation `canonical(reference, name, value)` runs for this frame's size and each disc's `translate`:
  1. remove the declaration through the captured `removeProperty`, and require that it now reads empty;
  2. write it through the captured `setProperty`;
  3. read it back through the captured `getPropertyValue`.
- An empty result means the reference did not establish the value. It fails the preparation (`presentation`), so a stale or rejected reference can never stand in for a value.
- After its writes, `publish` requires exact string equality between each disc's `width`, `height` and `transform` and those canonical strings. It uses only captured native reads and primitive comparisons, with no callbacks or asynchronous work. A mismatch throws inside the existing guard, which withdraws the surface synchronously and fails the activation (`presentation`).
- The tolerance and its parsing helpers are removed. No epsilon, dimension restriction, geometry change or non-empty check replaces them.
- Only the expected strings changed: the Host's commit guard, the checked primitive writes and the sequence are as before.

**Post-fix result** ([R2 checks](raw/r2-checks.json), [full acceptance](raw/acceptance.json)):

| Engine | Identical → `submitted` | Distinct within the R1 tolerance → `failed` (`presentation`) | Distinct beyond it → `failed` |
| --- | --- | --- | --- |
| Chromium 145 | 47 of 47 | 21 of 21 (R1: 0 of 21) | 16 of 16 |
| Firefox 146 | 48 of 48 | 20 of 20 (R1: 0 of 20) | 16 of 16 |
| WebKit 26 | 26 of 26 | 42 of 42 (R1: 0 of 42) | 16 of 16 |

Every failed row was withdrawn, with no container child. Every row:

- had exactly one injected fault;
- showed A's stale string equal to its pre-change string;
- showed B, the control, `submitted`;
- had no page error.

**Boundary coverage.**

- *Identical* rows are the legitimate equivalent serializations: different written text, such as `translate(137.1942520780872px,51.27182069551258px)` against the previous frame's text, with one canonical form (`translate(137.194px, 51.2718px)` in Chromium and Firefox; `translate(137.194252px, 51.271821px)` in WebKit). They are accepted in all engines.
- Canonicalization boundaries: six significant digits (Chromium, Firefox), six decimals (WebKit), Chromium's exponent notation from 1e6, and sub-pixel values in the 48×32 container.
- Size and transform values are each covered in all three classes, per engine.
- Without faults, Orbit stays `submitted` and evaluating through 30 animated frames and a resize, at all four container sizes, in three engines, under the strict CSP.
- An unestablished canonical reference fails the preparation (`presentation`, withdrawn, zero screenshot ink). This was tested by suppressing the reference's own `transform` write.
- The Phase 5B-R1 publication rows still give `failed`, `presentation`, no child and zero ink: first-frame and attached `transform` skip, attached `throw`, and `width` and `height` skip after a resize. They now target disc writes by element, so that the reference's writes do not shift their counts. On the R1 tarball, the same rows still pass in all three engines (pre-fix record).
- The Phase 5B strict-CSP item 8 checks, which cover animation, resize, structural replacement, reduced motion and synchronous withdrawal, still pass with the pre-S-1 baseline negative control.

**Block and catalog.** Inspected again. They update per-frame geometry through SVG attributes (`setAttribute`), not per-frame CSSOM declarations. Their CSSOM declarations are constant styles written once on fresh nodes and read back before attachment. They are not directly affected and are unchanged.

**Cost** (bounded, Chromium only; [record](raw/orbit-frame-cost.json), [script](orbit-frame-cost.mjs)). The setup is the same as the Phase 5B-R1 comparison:

- the R1 tarball extracted beside the R2 one;
- 16 Orbit loaders;
- three alternating runs per build;
- rAF callback busy time in a non-isolated page, whose timer is coarsened to about 0.1 ms.

Per loader-frame, the mean rose from 0.095 ms to 0.126 ms, about +0.03 ms. For all 16 loaders, the mean rose from 1.52 ms to 2.02 ms per frame, the median from 1.5 ms to 1.9–2.0 ms, and the p95 from 2.0–2.7 ms to 2.8–3.0 ms. Each frame now adds count + 2 reference canonicalizations, each of three or four captured CSSOM calls. This is a main-thread software observation, not a D4 measurement, and it was not repeated in other engines.

**Limitations.**

- The verification proves that each disc's inline declaration equals the browser's canonical serialization of the written value in the same document. It does not inspect computed style or pixels; the Phase 5B S-1 screenshot checks remain the visual evidence.
- The fault model suppresses or throws on one native `setProperty`; other ways of corrupting a declaration were not injected.

### F01 and F04 preservation

The Owner's instruction lists F01 and F04 as resolved. The reviewer observed Firefox actual BFCache 14 of 14, the WPE WebKit size checks 5 of 5 and Chromium CI 14 of 14. Because the report is unavailable, this page does not map F01 and F04 to individual Phase 5B-R1 sections. Instead, every Phase 5B-R1 regression was rerun on the R2 tarball.

R2 changed the wake cancellation and the abort-pair creation that freeze, thaw and pending initialization use, so the actual BFCache runs were repeated rather than reused ([record](raw/bfcache.json)):

- Chromium 14 of 14.
- Firefox 14 of 14, including the R1 size cycle.
- WebKit 13 of 14: the R1 size cycle passes 5 of 5, and the reduced-motion re-read after restoration stays BLOCKED with the same reason as before ("WPEWebDriver offers no preference emulation").

No fallback was adopted. The intermittent Phase 5B Firefox restore timeout did not recur in this one Firefox run; its cause is still not determined.

The Phase 5B-R1 rows also pass in all three engines, in the [full acceptance](raw/acceptance.json):

- required container admission;
- required media capabilities;
- enrollment-wide revocation;
- the container-removal control;
- the synthetic restore size checks;
- the publication rows.

## Package

[Manifest](raw/manifest.json). The Phase 5B and 5B-R1 manifests are preserved in their own evidence folders.

| Artifact | Phase 5B-R1 | Phase 5B-R2 | Reason |
| --- | --- | --- | --- |
| Release Wasm | `74fca170c0291bc7cc01231ec30563be173a159f2a58fbe0bc2503f0f4b4c4b6` (36,549 / 16,341 / 14,264) | unchanged | No Rust change |
| `dist/index.js` | `2c3fca0ed06c853543cd609fa6fabb70aecca70d238702935613163bc2fd2f51` (101,299 / 41,933 / 36,674) | `c19e144e7bdd44828b645b1047170271c7c8010f95d3b31b50e69cfdb5ff270f` (101,891 / 42,039 / 36,792) | F02, F03 and F05 corrections; same embedded Wasm |
| `dist/index.d.ts` | `99d853a6ed0cd55a772f91bc8abd5fce64c792d152bc782e1791b074682321ea` (6,051 / 1,760 / 1,546) | unchanged | No public type change |
| `package.json` | `4de9e714fc127490606805303c52fd977e64772a848d9ddb4206267dbb118618` | unchanged | Not touched |
| `README.md` | `23cd9d4b99877740228d89b08173c77df97552f0951d7ac7ad75aeab81230c29` | unchanged | Not touched |
| `LICENSE` | `75d73ff55802875b0c3da3e9531c61d6858f9e63015b9e137c701e34d3b106df` | unchanged | Not touched |
| Tarball | `f7e1ed2c82582a06c0d32fe458cc17a06dc13e3a7cb47bcce8e7cf64bf842d81` (45,657) | `00be0449ee09409bad0047aba1999872ac40007d121e138d7899262d9e8adaac` (45,776) | Contains the changed entry |
| Test build (not packed) | `ad72008d346f1ad81e8d50578b7ef95c687229a960a33a7b8863f294b632be15` (101,854) | `1470cb62d7280217121bcf3209970478f69ab5bcbd0c69d62121643be6df52a5` (102,445) | Same sources plus the probe |

Sizes are raw / gzip / Brotli bytes, and bytes for the tarball.

The package keeps:

- three exports (`LoaderError`, `createLoader`, `normalizeConfig`) and the existing declarations;
- the embedded Wasm, compiled once per activation;
- zero dependencies;
- the five-file allowlist (`LICENSE`, `README.md`, `dist/index.d.ts`, `dist/index.js`, `package.json`);
- `private: true`;
- no probe in the tarball entry.

## Reproducibility

Two clean clones of commit `8549ae9` were built independently, at `…/repro/a/loadometry` and `…/repro/bb/nested/deeper/lm`. Each had an empty `target/` and ran `npm ci --ignore-scripts`.

- The Wasm, entry, declarations and tarball were bit-for-bit identical, and the embedded literal decodes to the Wasm hash ([identity](raw/identity.json)).
- Both clones' tarballs and the working-tree build that the tests used share SHA-256 `00be0449…`, and their test builds share `1470cb62…`.
- CI repeats the check on two checkout paths.

## Re-validation

All runs below are implementation-session tests on the R2 tarball `00be0449…` (test build `1470cb62…`), with source identical to commit `8549ae9`.

- [Browser acceptance](raw/acceptance.json): **154 passed, 0 failed** in three engines. This is the Phase 5B items 1–3, 5, 6 and 8 (88 checks) with the pre-S-1 baseline negative control, the 33 Phase 5B-R1 checks and the 33 Phase 5B-R2 checks.
  - The R2 checks alone are also recorded: [33 of 33](raw/r2-checks.json).
- [Node](raw/node.json): 7 of 7. [Node `--jitless`](raw/jitless-import.json): passes.
- [BFCache](raw/bfcache.json): as above.
- Consumers, installed from the tarball outside the repository. They were rerun because the entry changed, including its import-time behaviour:
  - [packed](raw/consumers-packed.json): 13 of 13;
  - [React](raw/consumers-react.json): 12 cases, in a Vite production build and StrictMode development, in three engines; all passed, and the R1 serialized-key negative control still reproduced its defect in all three engines;
  - [Next.js 16.5.1](raw/consumers-next.json): 16 of 16, and the server probe attributed no Wasm or timer use to the package.
- Existing regressions (item 13), run with Node 24.22.3, all exit 0:
  - Web typecheck, lint (3 pre-existing infos) and unit tests (89 of 89);
  - `cargo fmt --check`;
  - the three experiment Wasm builds, with unchanged hashes (`867f4ada…`, `008da4bf…`, `74eec1b7…`);
  - the frozen SHA256SUMS for Phases 3A-R1, 3B and 4A;
  - `test:browser:runtime`, `test:browser:realm` (the private R3 path) and `test:browser` (the frozen mathematical comparison), in three engines.
- Rust sources are unchanged since Phase 5B, so Rust Clippy and tests were not rerun locally; CI reruns them.

CI on the pushed candidate is recorded in PR #18.

## Items 1–14

| # | Area | Status after R2 |
| --- | --- | --- |
| 1 | API and precedence | **PASS**, Node and three engines |
| 2 | Enrollment transitions | **PASS**, three engines, including the F02 capability-admission and F03 revocation checks |
| 3 | P-8 admission | **PASS**, Node and Chromium; declarations unchanged |
| 4 | React | **PASS**, three engines × two modes × 12 cases |
| 5 | Profile B trust | **PASS**, Node and three engines, including import without optional host capabilities (Node, and Node `--jitless`) |
| 6 | Iframe lifecycle | **PASS**, 11 of 11 per engine |
| 7 | BFCache | **PASS** in Chromium and Firefox. WebKit **PASS except the reduced-motion re-read: BLOCKED** (Owner decision). Firefox's intermittent Phase 5B timeout cause is not determined. Synthetic restore checks are supplementary |
| 8 | Strict CSP (S-1) | **PASS**, 12 of 12 per engine, including the F05 exact canonical checks |
| 9 | Next.js production | **PASS**, 16 of 16 (Chromium) |
| 10 | Packed installation | **PASS**, 13 of 13 |
| 11 | Artifact allowlist | **PASS**, checked in every build |
| 12 | Artifact identity | **PASS** locally on two paths; CI repeats it |
| 13 | Existing regressions | **PASS** locally; CI is authoritative |
| 14 | Independent review | Phase 5B-Q-R1: **REVISE** (performed; criteria not met). **PENDING** a renewed independent differential review of this candidate; not self-qualified |

## Remaining requirements

- **Item 14**: a renewed independent differential review of this candidate against F02, F03 and F05, with F01 and F04 preserved. It is not performed or claimed here.
- **The Phase 5B-Q-R1 report**: it was not available to this session. Its exact reproduction steps were not compared with the fixtures used here.
- **WebKit reduced-motion re-read after BFCache restoration**: still BLOCKED, with the same driver limitation and options as in Phase 5B. This is an Owner decision. No fallback was adopted.
- **Firefox**: the intermittent Phase 5B restore timeout's cause is still not determined.
- **Owner awareness**:
  - Orbit's per-frame cost rose again (F05, about +0.03 ms per loader-frame over R1 in Chromium).
  - Enrollment in both profiles now also captures and requires `CSSStyleDeclaration.removeProperty`, for the canonical reference. The abort operations move from module evaluation to capture, as ADR-0008 lists them.
- The open qualification items listed in Phase 5B are unchanged. Production and release remain NOT QUALIFIED.
