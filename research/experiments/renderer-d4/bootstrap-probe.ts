import { clear, snapshot } from "./probe.js";
import "./bootstrap.js";

// Measurement variant only: expose read-only probe results to the harness.
Object.defineProperty(globalThis, "loadometryD4Probe", {
  value: Object.freeze({ snapshot, clear }),
});
