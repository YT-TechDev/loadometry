# Phase 5A-R2 React integration correction

Phase 5A-R2 resolves the remaining inconsistency between the React integration example and the strict configuration admission contract in the Phase 5A-R1 candidate `83626bd81a0aac07d44e44e80dfbde2f44024c8a`. Only the public React example, its research fixture, the targeted regression, this evidence and Phase 5B acceptance item 4 changed. No runtime, manifest, lockfile, CI control, renderer contract or Wasm delivery decision changed; ADR-0008 and ADR-0009 remain Proposed; the initialization benchmark campaign was not rerun. The [Phase 5A-R1 evidence](../phase-5a-r1/README.md), its raw data and its fixture are preserved unchanged; its React pattern is superseded by this one. Production and release remain NOT QUALIFIED.

## Correction

| Phase 5A-R1 problem | Correction |
| --- | --- |
| The example and fixture used `JSON.stringify(config)` during rendering as the change key. A distinct invalid configuration with the same serialization (for example an unknown key holding `undefined`) was never passed to `configure()`, so validation was skipped | The `config` prop is an immutable snapshot, compared by reference with the last snapshot handed to the loader; every new object is passed directly to `configure()`, which performs full admission |
| Serialization invoked accessors and `toJSON` before validation and threw during React rendering on a cyclic object | No configuration is serialized during rendering; a cyclic object reaches validation and is reported as `invalid-config` through `onError` |
| Recovery after a failed initial `createLoader` was not documented | The example states that no handle exists for that mount, later prop changes do not create one, and recovery is by remounting with a valid configuration (for example a React `key` change) or by validating first with `normalizeConfig()`; environment failures are terminal |

Unchanged: one handle per mounted container, caller-controlled visibility in a separate effect, synchronous `destroy()` in the effect cleanup, and the previous valid configuration kept on rejection. No production React wrapper or runtime dependency was added. See the [specification example](../../../docs/specifications/public-api-5a.md#react).

## React regression

Runner: [run-react-r2.mjs](../../experiments/delivery-5a/consumers/run-react-r2.mjs); fixture: [react-r2](../../experiments/delivery-5a/consumers/react-r2/main.js); raw: [raw/react-regression.json](raw/react-regression.json). As in Phase 5A-R1, the packed embedded Phase 5A prototype tarball was installed in a scratch project outside the repository with Vite 8.4.2, React 19.3.1 and React DOM 19.3.1, and run as a production build and in StrictMode development, in Playwright Chromium 145.0.7632.6, Firefox 146.0.1 and WebKit 26.0 (headless, one VM). Configurations containing `undefined` or cycles were built inside the page, because Playwright argument serialization drops `undefined`.

| Case | Check | Result (6 runs) |
| --- | --- | --- |
| 1–8 | The eight [Phase 5A-R1 cases](../phase-5a-r1/README.md#react-regression), unchanged, with the reference-based pattern | Pass |
| 9 Same-JSON invalid update | From a valid `{ preset: "crystal" }`, set a new object `{ preset: "crystal", extra: undefined }` whose `JSON.stringify` equals the current one (asserted in the page): exactly one `invalid-config` reported; configuration, status `submitted`, mount and handle unchanged | Pass |
| 10 Cyclic update | Set `{ preset: "crystal", object: { self: <cycle> } }`: no exception from the state update, no render error, exactly one `invalid-config` reported through `onError`; previous configuration, status and mount kept | Pass |
| 11 Recovery after invalid updates | A new valid Wave configuration with `count: 5` applied and submitted on the same handle (27–39 ms) | Pass |
| 12 Initial creation failure and remount | Mount with `count: 0`: `createLoader` reported `invalid-config` (once in production, twice in StrictMode because of setup, cleanup and setup), no handle created; a later valid `config` prop created none; remounting presented Orbit with a new handle (28–41 ms) | Pass |

No page error was recorded in any run. Case 2 preset changes were submitted in 15–45 ms; as in Phase 5A-R1, no continuous visibility is claimed across a structural replacement.

Negative control: the Phase 5A-R1 pattern (`?pattern=r1`, StrictMode development) reproduced the defect in all three engines. The same-JSON invalid update never reached validation (no report, configuration unchanged), and the cyclic update threw during React rendering (`TypeError` from `JSON.stringify` in each engine) instead of reaching validation.

## Limitations

- One React and Vite version; Next.js not tested (mandatory in Phase 5B).
- The fixture uses the Phase 5A prototype, not the Phase 5B implementation; it exercises the same validator as the [P-8 baseline](../phase-5a-r1/README.md#p-8-baseline), which rejects every explicit `undefined`. Under the proposed P-8 rule an unknown key holding `undefined` is still rejected, so case 9 keeps its meaning.
- Reference comparison does not detect mutation of a snapshot that was already passed; the example documents that mutation is unsupported. A parent that rebuilds the configuration object on every render causes a `configure()` call per render.
- A rejected snapshot is recorded as applied and is not retried when the same object is passed again.
- Recovery after an environment failure (Failed or Revoked enrollment) was not exercised; it is terminal by specification.

## Reproduce

```bash
LOADOMETRY_5A_SCRATCH=/path/outside/repo node research/experiments/delivery-5a/consumers/run-react-r2.mjs
```

The command rebuilds the prototype packages and downloads Vite and React into the scratch directory.
