/**
 * Test-only observation seam of the public entry. Production builds use this
 * module, which provides no probe; acceptance test builds substitute
 * `probe-test.ts`. Nothing here is part of the public API.
 */
export interface Probe {
  /** Called after container ownership is taken; may throw to inject a construction failure. */
  construct(): void;
  compiled(): void;
  /** May hold a compilation pending until the test releases it. */
  gate(): Promise<void> | undefined;
  evaluated(): void;
  /** Logical track time passed to the Wasm reducer, in microseconds. */
  advanced(elapsed: number): void;
}

export const probe: Probe | undefined = undefined;
