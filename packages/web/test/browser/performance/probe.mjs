// Installed after the original R3 capture. This object records observations only.
export function installProbe(mode) {
  const time = performance.now.bind(performance);
  let marks = {};
  let samples = {};
  let callbacks = [];
  let collecting = false;
  const owned = {};
  const operations = {};

  const probe = {
    mode,
    time,
    mark(name, at = time()) {
      marks[name] ??= [];
      marks[name].push(at);
    },
    stage(name, start) {
      if (!collecting) return;
      const elapsed = time() - start;
      samples[name] ??= [];
      samples[name].push(elapsed);
    },
    callback(timestamp, start) {
      if (collecting) callbacks.push([timestamp, start, time()]);
    },
    change(name, delta) {
      owned[name] = (owned[name] ?? 0) + delta;
      operations[name] = (operations[name] ?? 0) + Number(delta > 0);
    },
    resetMarks() {
      marks = {};
    },
    begin() {
      samples = {};
      callbacks = [];
      collecting = true;
    },
    end() {
      collecting = false;
      return { samples, callbacks };
    },
    marks: () => marks,
    ledger: () => ({ owned: { ...owned }, registrations: { ...operations } }),
  };
  Object.defineProperty(globalThis, "loadometryProbe", { value: probe });
  return probe;
}
