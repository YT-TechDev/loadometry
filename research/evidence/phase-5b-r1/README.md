# Phase 5B-R1 public runtime contract remediation

The independent Phase 5B-Q review returned **REVISE**: item 14 was performed and its acceptance criteria were not met. This blocked the integration of [PR #18](https://github.com/YT-TechDev/loadometry/pull/18). Phase 5B-R1 corrects the five findings in the Owner's summary with the smallest compatible changes. The review report itself was not available to this session, so its finding identifiers, exact reproduction results and audit details are not quoted. The findings are referred to by the Owner's sections §2–§6.

Scope and limits:

- Candidate before R1: `8160308d269cbf1e85ecc50ce9017589c76f0c37` (tree `eb54cd9fdea66cc5f41920302051e66d37dd7627`). The [Phase 5B evidence](../phase-5b/README.md) and its raw records are preserved unchanged.
- Every result below was observed on headless engines on one Linux VM, the same toolchain and engines as Phase 5B.
- No browser version, native Safari, physical device or network delivery is claimed.
- No public API, declaration, architecture decision, trust boundary, renderer or dependency changed.
- Item 14 now needs a renewed independent differential review. Production and release remain NOT QUALIFIED.
- Nothing was published, tagged, released or deployed.

Record types used on this page:

- **Implementation-session tests** were run in this session.
- **Inherited evidence** is from Phase 5B.
- **CI evidence** is from GitHub Actions on the pushed candidate.

## Method

Each finding was handled in the same order:

1. Establish the contract.
2. Write a controlled local regression test.
3. Run it against the unchanged Phase 5B tarball (`49159c25…`, the recorded Phase 5B build).
4. Apply the smallest correction.
5. Rebuild, and run the same test against the corrected tarball.

Pre-fix records:

- [Browser checks, three engines](raw/pre-fix-r1-checks.json): 9 passed, 24 failed.
- [Node](raw/pre-fix-node.json): 1 failed.
- [Actual BFCache size cycle](raw/pre-fix-bfcache-size.json): 2 of 5 checks failed in each engine.

The regression tests are in:

- `packages/loadometry/test/remediation.mjs`: browser checks, run by `acceptance.mjs`; `--r1-only` runs only these.
- `bfcache.mjs`: the size cycle; `--size-only` runs only it.
- `node.mjs`.
- `packages/web/test/public.test.mjs`.

## Findings

### §2 Required option admission

**Contract.** Step 1 of `createLoader` covers the options shape. `container` is a required own data property, so a missing one must fail with `invalid-config` before enrollment. A present container is judged later, even when it is `undefined`: `unsupported-environment` on a server, `invalid-container` in a browser (step 5).

**Original.** `admitOptions` rejected unknown keys and accessors but did not require `container`.

- Browser, all three engines: `{ config }` passed step 1, enrolled the realm (installing its `pagehide` and `pageshow` listeners) and then threw `invalid-container`.
- Node: the same call threw `unsupported-environment`.

**Correction.** `config.ts` `admitOptions` requires an own `container`, after the record check and before configuration validation. "Own" means not inherited; accessors were already rejected.

The private R3 factory shares this admission. A missing container there now also reports `invalid-config`, where it previously reported `invalid-container`. No R3 test or specification row depended on the old code.

**Verified.** Missing, inherited and accessor containers give `invalid-config` in Node and in three engines:

- No listener was installed, no shadow root or container child was created, and nothing was compiled.
- The accessor was never invoked.
- `container: undefined` still gives `invalid-container` in a browser, after enrollment, and `unsupported-environment` in Node.
- A missing container after enrollment is still `invalid-config`.
- A later valid creation is `submitted`.

The specification's options paragraph and the plan's admission matrix state the rule explicitly. The declarations are unchanged.

### §3 Required capability validation

**Contract.** ADR-0009 requires `matchMedia` for reduced motion and allows no partial or degraded mode. A missing capability must fail enrollment terminally with `unsupported-environment`, before any listener is installed.

**Original.** Profile B treated `matchMedia` as optional.

- Without `matchMedia`, enrollment succeeded and loaders ran with the preference reported as "unknown" (a static pose).
- A `MediaQueryList` that is not an `EventTarget` was also admitted.
- A missing `MediaQueryList.prototype.matches` accessor was already a capability failure. It passed before and after the fix.

**Correction.** `browser-native.ts` changes apply to the `realm` profile only:

- `matchMedia` is captured as a required method.
- The `matches` accessor is required.
- `MediaQueryList.prototype` must inherit from `EventTarget.prototype`, which is needed for change events.

The R3 profile keeps its optional read. A `null` result from `matchMedia` at run time still means "unknown", which keeps a missing capability distinct from an unknown runtime observation.

**Verified.** In three engines, removing `matchMedia`, removing the `matches` accessor, or detaching `MediaQueryList` from `EventTarget` each gives `unsupported-environment`. The failure is terminal: a second call after the globals were restored still fails, and nothing is retried.

In every case:

- no listener was installed;
- no shadow root, child or compilation was created;
- the window's own property names were unchanged.

Server import is unchanged (Node item 5). The `MutationEvent` restriction and the other enrollment checks are unchanged.

### §4 Enrollment-wide document revocation

**Contract.** ADR-0008 says a document replacement or identity change revokes the enrollment. Once revoked:

- every live handle is destroyed;
- later calls throw `unsupported-environment`, with A > E > C precedence.

Losing a single container affects only its own loader.

**Original.** A loss of document identity was detected per handle but never revoked the enrollment. The test replaced `document.documentElement` or called `document.open()` with five handles live. Results in three engines:

| Handle | Status after identity loss |
| --- | --- |
| Animating | stayed `submitted` |
| Paused | stayed `submitted` |
| Delayed | stayed `suspended` |
| Hidden | stayed `hidden` |
| Pending | `destroyed`, through its own ownership check |

Revocation happened only at the next `createLoader`.

**Correction.** In `browser-native.ts`, the Profile B `current()` check revokes the whole enrollment when it detects that the window's document, its `defaultView` or its document element differs from the enrolled one. `revoke()` clears the epoch first, so a check that re-enters during revocation returns false. Each handle's destroy is isolated, so one failing handle does not keep its peers alive.

**Verified.** In three engines, for both forms of identity loss:

- All five handles were `destroyed` from observation paths alone, with no creation call involved.
- No evaluation followed the loss.
- `show()` throws `destroyed`.
- Creation gives `unsupported-environment`, also for an invalid container, while a missing container gives `invalid-config` (A > E > C).
- No page error occurred.

Control: removing one container destroyed only its loader. The peer kept evaluating and a new loader was `submitted`.

The iframe suite (item 6, below) retains the actual navigation and removal coverage. Wake cancellation still skips native IDs once the document has changed, so no operation reaches a replacement scheduler.

### §5 BFCache restore size revalidation

**Contract.** ADR-0008 BFCache lifecycle: a persisted `pageshow` re-reads reduced motion, document visibility and slot size before the next eligible presentation. All other BF-1 behavior is unchanged.

**Original.** The restore listener re-emitted the content-box size cached before the freeze. The first restored frame was therefore presented with stale dimensions and reported `submitted`.

Synthetic events, three engines:

- The first restored frame of a resized container kept the old disc width.
- A zero-size container presented one frame.

Actual BFCache restoration, three engines (`pageshow.persisted`, surviving marker; the size changed in the restoring task, before any observation):

- The first restored presentation used the pre-freeze width (`20.5714px` instead of `10.2857px`) with status `submitted`.
- The zero-size container presented one frame.

**Correction.**

- `browser-native.ts` `watchSize` can restart its content-box observation.
- `browser.ts`: on a persisted `pageshow`, the platform discards the cached size, sets an empty size and restarts the observation. This happens before the loaders thaw.

While the size is empty the presentation is not eligible. Thaw therefore withdraws the stale surface, and the next commit waits for the fresh observation. A new observation reports any nonzero content box at the next rendering update. A zero or fragmented box stays ineligible. If restarting the observation fails, an explicit `dimensions` failure is raised rather than leaving a stuck surface. Border-box sizes are not used.

**Observable consequence.** After a persisted `pageshow`, the loader is withdrawn and reports `suspended` until the fresh observation. That took one frame here: 6–18 ms. It then commits at the current size.

**Verified.**

- [Actual BFCache, three engines](raw/bfcache.json):
  - Changed container: the first restored presentation used the current width (`10.2857px`; WebKit `10.285714px`).
  - Zero size: no presentation after restore; the loader ended `suspended`.
  - Unchanged size: the size was kept.
- BF-1 checks still pass: no revocation, frozen ≈2.0 s adds no logical time (excess ≤ 1 ms), pending initialization completes after restore, explicit pause is preserved, a non-persisted `pagehide` revokes, and the `no-store` behavior is consistent.
- Synthetic checks (supplementary only): the same three cases pass in three engines.

The independent review environment could not reproduce actual restoration. On this VM, actual restoration was observed in all three engines, with the drivers documented in Phase 5B. That difference is not resolved here.

### §6 Orbit complete presentation

**Contract.** H-08, H-13 and S-1: a submitted frame must hold the expected current presentation. On failure:

- nothing is reported as submitted;
- the surface is withdrawn and the activation retired;
- diagnostics and ownership are kept;
- no partial visual output remains.

**Original.** The Orbit disc declarations (`width`, `height`, `transform`) were read back only for the first, detached frame, and only for non-empty values. Fault injection in three engines under the strict CSP, through a skipped `setProperty`, left stale values visible while the loader stayed `submitted`:

- a skipped attached-frame `transform`;
- a skipped `width` or `height` after a container resize.

**Correction.** `orbit-surface.ts` verifies every frame, detached or attached, after its writes:

- Each disc's `width` and `height` must equal the prepared diameter.
- Its `transform` must be `translate(left, top)`.
- Values are read through the captured CSSOM (a new `declared` read beside the existing `styled`), not checked as merely non-empty.

Parsing uses only captured string primitives: no regular expressions, iterators or callbacks. The tolerance (`1e-3 + 1e-5·|expected|`) absorbs engine canonicalization. Chromium serializes about six significant digits and WebKit six decimals; a translation may omit a zero Y.

A mismatch throws inside the existing publish guard, which withdraws and fails the activation (`presentation`).

The following are unchanged:

- the Host's final commit guard;
- the checked primitive writes;
- the non-reentrant sequence.

**Verified.** All five cases give `failed`, code `presentation`, exactly one injected fault, no container child and zero screenshot ink, with no page error. The cases are attached-frame `transform` skip, `width` and `height` skip after a resize, first-frame `transform` skip and attached-frame `transform` throw. The Phase 5B strict-CSP item 8 (animation, resize, structural replacement, reduced motion and synchronous withdrawal) still passes (below).

**Block and catalog.** They update attributes per frame (`viewBox`, `fill`, `d`, ellipse geometry) through `setAttribute`, which either applies the value or throws. Their static styles are written once on fresh, detached nodes and read back before attachment. No directly related defect was found, so they are unchanged.

**Cost (bounded, Chromium only).** [Record](raw/orbit-frame-cost.json), [script](orbit-frame-cost.mjs) (the Phase 5B tarball extracted beside the corrected one): 16 Orbit loaders, three alternating runs per build, rAF callback busy time in a non-isolated page, where the timer is coarsened to about 0.1 ms. Per loader-frame the mean rose from 0.057 ms to 0.099 ms (≈ +0.04 ms). For all 16 loaders, the mean rose from 0.91 ms to 1.58 ms per frame and p95 from 1.2 ms to 2.0–2.6 ms. This is a main-thread software observation, not a D4 measurement, and was not repeated in other engines.

## Package

[Manifest](raw/manifest.json); the Phase 5B manifest is preserved at [../phase-5b/raw/manifest.json](../phase-5b/raw/manifest.json).

| Artifact | Phase 5B | Phase 5B-R1 | Reason |
| --- | --- | --- | --- |
| Release Wasm | `74fca170c0291bc7cc01231ec30563be173a159f2a58fbe0bc2503f0f4b4c4b6` (36,549 / 16,341 / 14,264) | unchanged | No Rust change |
| `dist/index.js` | `b2762d7983c42ea2ca60107029074e4c29545ad5eb58c6b0dabc582d81508bec` (100,120 / 41,591 / 36,360) | `2c3fca0ed06c853543cd609fa6fabb70aecca70d238702935613163bc2fd2f51` (101,299 / 41,933 / 36,674) | Runtime corrections; same embedded Wasm |
| `dist/index.d.ts` | `99d853a6ed0cd55a772f91bc8abd5fce64c792d152bc782e1791b074682321ea` (6,051) | unchanged | No public type change |
| `package.json`, README, LICENSE | `4de9e714…`, `23cd9d4b…`, `75d73ff5…` | unchanged | Not touched |
| Tarball | `49159c250b7031500d9ab7726f4544f800f65293fdaeb1cdd1d7b1acede6a7e1` (45,189) | `f7e1ed2c82582a06c0d32fe458cc17a06dc13e3a7cb47bcce8e7cf64bf842d81` (45,657) | Contains the changed entry |
| Test build (not packed) | `674e4344…` (100,675) | `ad72008d346f1ad81e8d50578b7ef95c687229a960a33a7b8863f294b632be15` (101,854) | Same sources plus the probe |

Sizes are raw / gzip / Brotli bytes, and bytes for the tarball.

## Reproducibility

Two clean clones at different depths of commit `22dbba1` built independently. Each had an empty `target/` and ran `npm ci --ignore-scripts`. The clones were at `…/repro/a/loadometry` and `…/repro/bb/nested/deeper/lm`.

- The Wasm, entry, declarations and tarball were bit-for-bit identical, and the embedded literal decodes to the Wasm hash ([identity](raw/identity.json)).
- Both clones' tarballs and the working-tree build that the tests used share SHA-256 `f7e1ed2c…`.
- CI repeats the check on two checkout paths.

## Re-validation

All runs below are implementation-session tests on the corrected tarball `f7e1ed2c…` (test build `ad72008d…`), on commit `22dbba1`.

- [Browser acceptance](raw/acceptance.json): **121 passed, 0 failed**, in three engines.
  - These are the Phase 5B items 1–3, 5, 6 and 8 (88 checks), with the pre-S-1 baseline negative control.
  - Added to them are the 33 Phase 5B-R1 checks.
- [Node](raw/node.json): 4 of 4.
- [BFCache](raw/bfcache.json), all cycles, three engines:
  - Chromium 14 of 14;
  - Firefox 14 of 14;
  - WebKit 13 of 14, the reduced-motion re-read BLOCKED.
- [Firefox BFCache repeats](raw/bfcache-firefox-repeats.json): 5 of 5 runs passed every check.
- Consumers installed from the tarball outside the repository:
  - [packed](raw/consumers-packed.json): 13 of 13;
  - [React](raw/consumers-react.json): 12 cases, Vite production and StrictMode development, three engines, all passed; the R1 serialized-key negative control still reproduced its defect;
  - [Next.js 16.5.1](raw/consumers-next.json): 16 of 16, and the server probe attributed no Wasm or timer use to the package.
- Existing regressions (item 13), on `22dbba1` with Node 24.22.3, all exit 0:
  - Web typecheck, lint (3 pre-existing infos) and unit tests (89 of 89);
  - `cargo fmt --check`;
  - the three experiment Wasm builds, with unchanged hashes (`867f4ada…`, `008da4bf…`, `74eec1b7…`);
  - the frozen SHA256SUMS for Phases 3A-R1, 3B and 4A;
  - `test:browser:runtime`, `test:browser:realm` (the private R3 path) and `test:browser` (the frozen mathematical comparison), in three engines.
- Rust sources are unchanged since Phase 5B, so Rust Clippy and tests were not rerun locally; CI reruns them.

CI on the pushed candidate is recorded in PR #18.

## Items 1–14

| # | Area | Status after R1 |
| --- | --- | --- |
| 1 | API and precedence | **PASS** Node and three engines, including the §2 admission rows |
| 2 | Enrollment transitions | **PASS** three engines, including the §3 capability and §4 revocation checks |
| 3 | P-8 admission | **PASS** Node and Chromium; declarations unchanged |
| 4 | React | **PASS** three engines × two modes × 12 cases |
| 5 | Profile B trust | **PASS** Node and three engines |
| 6 | Iframe lifecycle | **PASS** 11 of 11 per engine |
| 7 | BFCache | Chromium and Firefox **PASS**, including the §5 size cycle. WebKit **PASS except the reduced-motion re-read: BLOCKED** (Owner decision). Firefox's intermittent Phase 5B timeout cause is not determined. Synthetic restore checks are supplementary |
| 8 | Strict CSP (S-1) | **PASS** 9 of 9 per engine, including the §6 attached-frame checks |
| 9 | Next.js production | **PASS** 16 of 16 (Chromium) |
| 10 | Packed installation | **PASS** 13 of 13 |
| 11 | Artifact allowlist | **PASS**, checked in every build |
| 12 | Artifact identity | **PASS** locally (two paths); CI repeats it |
| 13 | Existing regressions | **PASS** locally; CI is authoritative |
| 14 | Independent review | Phase 5B-Q: **REVISE** (performed; criteria not met). **PENDING** a renewed independent differential review of this candidate; not self-qualified |

## Remaining requirements

- **Item 14**: a renewed independent differential review of this candidate against the five findings. It is not performed or claimed here.
- **WebKit reduced-motion re-read after BFCache restoration**: still BLOCKED, with the same driver limitation and options as in Phase 5B. This is an Owner decision. No fallback was adopted.
- **Firefox**: the intermittent Phase 5B restore timeout (2 of 18 runs) is retained in its [records](../phase-5b/raw/bfcache-firefox-timeout.json).
  - It did not recur in six Firefox runs on the corrected build: the full run and [five repeats](raw/bfcache-firefox-repeats.json).
  - Its cause is still not determined.
- **Owner awareness**:
  - The brief `suspended` withdrawal after a persisted `pageshow` (§5).
  - The R3 missing-container code (§2).
  - The Orbit per-frame cost increase (§6).
- The open qualification items listed in Phase 5B are unchanged.
