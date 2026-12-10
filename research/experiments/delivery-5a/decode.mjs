// Descriptive micro-measurement of base64 decoding strategies for the
// embedded Wasm bytes (not a preregistered criterion). Each strategy runs in
// a fresh page: the first call and the median of 20 later calls are reported.
//   node research/experiments/delivery-5a/decode.mjs
import { readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { root, wasmPath } from "./build.mjs";

const require = createRequire(`${root}packages/web/package.json`);
const playwright = require("playwright");
const base64 = (await readFile(wasmPath)).toString("base64");

const strategies = {
  "atob + captured charCodeAt": (text) => {
    const charCode = Function.prototype.call.bind(String.prototype.charCodeAt);
    const binary = atob(text);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = charCode(binary, i);
    return bytes;
  },
  "atob + direct charCodeAt": (text) => {
    const binary = atob(text);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  },
  "lookup table": (text) => {
    const table = new Uint8Array(128);
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    for (let i = 0; i < 64; i++) table[alphabet.charCodeAt(i)] = i;
    const padding = text.endsWith("==") ? 2 : text.endsWith("=") ? 1 : 0;
    const bytes = new Uint8Array((text.length / 4) * 3 - padding);
    let o = 0;
    for (let i = 0; i < text.length; i += 4) {
      const n =
        (table[text.charCodeAt(i)] << 18) |
        (table[text.charCodeAt(i + 1)] << 12) |
        (table[text.charCodeAt(i + 2)] << 6) |
        table[text.charCodeAt(i + 3)];
      bytes[o++] = n >> 16;
      if (o < bytes.length) bytes[o++] = (n >> 8) & 255;
      if (o < bytes.length) bytes[o++] = n & 255;
    }
    return bytes;
  },
  "Uint8Array.fromBase64": (text) =>
    typeof Uint8Array.fromBase64 === "function" ? Uint8Array.fromBase64(text) : null,
};

const result = {};
for (const name of ["chromium", "firefox", "webkit"]) {
  const browser = await playwright[name].launch();
  result[name] = { version: browser.version() };
  try {
    for (const [label, strategy] of Object.entries(strategies)) {
      const page = await browser.newPage();
      result[name][label] = await page.evaluate(
        ([source, text]) => {
          const decode = new Function(`return (${source})`)();
          const times = [];
          let length = 0;
          for (let i = 0; i < 21; i++) {
            const start = performance.now();
            const bytes = decode(text);
            times.push(performance.now() - start);
            if (!bytes) return "unavailable";
            length = bytes.length;
          }
          const later = times.slice(1).sort((a, b) => a - b);
          return {
            bytes: length,
            firstMs: Number(times[0].toFixed(2)),
            laterMedianMs: Number(((later[9] + later[10]) / 2).toFixed(2)),
          };
        },
        [strategy.toString(), base64],
      );
      await page.close();
    }
  } finally {
    await browser.close();
  }
}
await writeFile(
  `${root}research/evidence/phase-5a/raw/decode.json`,
  `${JSON.stringify(result, null, 2)}\n`,
);
console.log(JSON.stringify(result, null, 1));
