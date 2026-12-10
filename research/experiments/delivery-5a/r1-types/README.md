# Phase 5A-R1 declaration check

Extracts the normative declaration block from the [public API specification](../../../../docs/specifications/public-api-5a.md#declarations) and type-checks the P-8 cases with `exactOptionalPropertyTypes` on (`exact.ts`) and off (`loose.ts`), plus cases common to both (`common.ts`). Every `@ts-expect-error` must fire, so a pass means each listed rejection occurs. Unannotated cases in `common.ts` and `loose.ts` record the documented static/runtime differences.

```bash
node research/experiments/delivery-5a/r1-types/check.mjs
```

It uses the repository-pinned TypeScript, writes only to `target/delivery-5a-r1-types/` and records the result in [declaration-check.json](../../../evidence/phase-5a-r1/raw/declaration-check.json). It checks the specification's types, not an implementation; the private runtime types still reject explicit `undefined` until P-8 is adopted and implemented.
