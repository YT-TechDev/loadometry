// Module worker: a realm with no document (creation step B).
import { code } from "./p8.js";

const results = {};
try {
  const L = await import("/pkg/dist/index.js");
  results.exports = Object.keys(L).sort();
  results.valid = code(() =>
    L.createLoader({ container: undefined, config: { preset: "orbit" } }),
  );
  results.invalidConfig = code(() =>
    L.createLoader({ container: undefined, config: {} }),
  );
  results.normalized = L.normalizeConfig({ preset: "orbit" }).preset;
  results.validAgain = code(() =>
    L.createLoader({ container: {}, config: { preset: "block" } }),
  );
} catch (error) {
  results.error = String(error);
}
postMessage(results);
