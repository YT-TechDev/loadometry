/**
 * The release Wasm as base64. The package build replaces this module with the
 * bytes of the dedicated release crate; the TypeScript build keeps it empty,
 * so a loader created from it reports an `initialization` failure.
 */
export const wasm: string = "";
