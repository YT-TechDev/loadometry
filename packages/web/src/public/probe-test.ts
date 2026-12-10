import type { Probe } from "./probe.js";

/**
 * Acceptance-test probe, linked only into test builds in place of `probe.ts`.
 * It records counts and logical time and can hold compilation or inject a
 * construction failure. It is installed when the test bundle is evaluated.
 */
interface ProbeState {
  compiles: number;
  evaluations: number;
  failConstruction: boolean;
  held: Promise<void> | undefined;
  release: (() => void) | undefined;
  samples: [number, number][];
}

const state: ProbeState = {
  compiles: 0,
  evaluations: 0,
  failConstruction: false,
  held: undefined,
  release: undefined,
  samples: [],
};

export const probe: Probe = {
  construct() {
    if (!state.failConstruction) return;
    state.failConstruction = false;
    throw new Error("Injected construction failure");
  },
  compiled() {
    state.compiles++;
  },
  gate: () => state.held,
  evaluated() {
    state.evaluations++;
  },
  advanced(elapsed) {
    state.samples.push([performance.now(), elapsed]);
    if (state.samples.length > 256) state.samples.shift();
  },
};

(globalThis as { __loadometryTest?: unknown }).__loadometryTest = {
  state,
  hold() {
    state.held ??= new Promise((resolve) => {
      state.release = resolve;
    });
  },
  release() {
    state.release?.();
    state.held = undefined;
    state.release = undefined;
  },
};
