// Preloaded into the Next.js build and server processes with
// NODE_OPTIONS=--import, before any application code. Records, per process:
// - every WebAssembly compile, instantiate, Module and Instance call, with its stack;
// - timer and microtask scheduling whose direct caller is a file under `.next/`;
// - Reflect.ownKeys calls whose direct caller is under `.next/` (positive
//   control: configuration validation captures and calls it at import).
// Attribution is by file: the runner keeps the files that contain the package
// code, which over-approximates (a chunk can hold other modules), so a zero
// count is conservative. Flushes to LOADOMETRY_PROBE_LOG.<pid>.json.
import { writeFileSync } from "node:fs";

const log = process.env.LOADOMETRY_PROBE_LOG;
const record = {
  pid: process.pid,
  argv: process.argv.slice(1, 4),
  wasm: [],
  timers: {},
  ownKeys: {},
  totalTimers: 0,
};
const flush = () =>
  writeFileSync(`${log}.${process.pid}.json`, JSON.stringify(record));
const frame = /\(?([^()\s]+):\d+:\d+\)?$/;

function caller(wrapper, limit) {
  const saved = Error.stackTraceLimit;
  Error.stackTraceLimit = limit;
  const holder = {};
  Error.captureStackTrace(holder, wrapper);
  Error.stackTraceLimit = saved;
  const lines = String(holder.stack).split("\n").slice(1);
  return {
    file: lines[0]?.trim().match(frame)?.[1] ?? null,
    stack: lines.map((line) => line.trim()),
  };
}

function count(map, wrapper) {
  const { file } = caller(wrapper, 1);
  if (file?.includes("/.next/")) map[file] = (map[file] ?? 0) + 1;
}

for (const name of [
  "setTimeout",
  "setInterval",
  "setImmediate",
  "queueMicrotask",
]) {
  const original = globalThis[name];
  const wrapped = function (...args) {
    record.totalTimers++;
    count(record.timers, wrapped);
    return Reflect.apply(original, this, args);
  };
  globalThis[name] = wrapped;
}
const nextTick = process.nextTick;
process.nextTick = function tick(...args) {
  record.totalTimers++;
  count(record.timers, tick);
  return Reflect.apply(nextTick, this, args);
};

const ownKeys = Reflect.ownKeys;
Reflect.ownKeys = function keys(target) {
  count(record.ownKeys, keys);
  return ownKeys(target);
};

for (const name of [
  "compile",
  "instantiate",
  "validate",
  "compileStreaming",
  "instantiateStreaming",
]) {
  const original = WebAssembly[name];
  if (typeof original !== "function") continue;
  WebAssembly[name] = function wasm(...args) {
    record.wasm.push({ api: name, stack: caller(wasm, 12).stack });
    return Reflect.apply(original, this, args);
  };
}
for (const name of ["Module", "Instance"]) {
  const original = WebAssembly[name];
  WebAssembly[name] = new Proxy(original, {
    construct(target, args, newTarget) {
      record.wasm.push({ api: name, stack: caller(this.construct, 12).stack });
      return Reflect.construct(
        target,
        args,
        newTarget === WebAssembly[name] ? target : newTarget,
      );
    },
  });
}

if (log) {
  flush();
  setInterval(flush, 200).unref();
  process.on("exit", flush);
}
