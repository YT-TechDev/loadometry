import type { Sample } from "../src/evaluator.js";

// The Host supplies p=0 for static presentation. The ordinary evaluators also
// accept the rest of the direct-phase domain defined by M-PHASE.
export type PoseSample =
  | Extract<Sample, { kind: "timed" }>
  | Readonly<{ kind: "direct"; phase: number }>;

export function validTime(ticks: number, duration: number): boolean {
  return (
    Number.isSafeInteger(ticks) &&
    ticks >= 0 &&
    Number.isInteger(duration) &&
    duration >= 1 &&
    duration <= 0xffffffff
  );
}
