// Phase 5A-R1: current validator outcome for the P-8 boundary cases, recorded
// against the packed Phase 5A prototype (behavior before any P-8 change).
//   node research/experiments/delivery-5a/p8-baseline.mjs target/delivery-5a/pkg-embedded/dist/index.js
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const api = await import(pathToFileURL(resolve(process.argv[2])).href);
const cases = {
  "orbit count undefined": { preset: "orbit", object: { count: undefined } },
  "orbit object undefined": { preset: "orbit", object: undefined },
  "version undefined": { version: undefined, preset: "orbit" },
  "playback.speed undefined": { preset: "orbit", playback: { speed: undefined } },
  "camera.motion undefined": { preset: "orbit", camera: { motion: undefined } },
  "unknown key undefined": { preset: "orbit", extra: undefined },
  "foreign geometry undefined": { preset: "orbit", object: { amplitude: undefined } },
  "block camera undefined": { preset: "block", camera: undefined },
  "block camera {}": { preset: "block", camera: {} },
  "material undefined": { preset: "orbit", material: undefined },
  "material {}": { preset: "orbit", material: {} },
  "preset undefined": { preset: undefined },
  "preset missing": {},
  "orbit motion axis undefined": { preset: "orbit", camera: { motion: { type: "orbit", axis: undefined } } },
  "fixed motion durationMs undefined": { preset: "orbit", camera: { motion: { type: "fixed", durationMs: undefined } } },
  "fixed motion durationMs 1": { preset: "orbit", camera: { motion: { type: "fixed", durationMs: 1 } } },
  "accessor count": Object.defineProperty({ preset: "orbit", object: {} }, "object", { get: () => ({}), enumerable: true }),
  "inherited count": { preset: "orbit", object: Object.create({ count: 3 }) },
  "symbol key": { preset: "orbit", [Symbol("x")]: 1 },
};
const out = {};
for (const [name, config] of Object.entries(cases)) {
  try { api.normalizeConfig(config); out[name] = "accepted"; } catch (e) { out[name] = e.code ?? String(e); }
}
console.log(JSON.stringify(out, null, 1));
