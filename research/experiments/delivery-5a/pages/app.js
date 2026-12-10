// Phase 5A delivery harness page. The runner calls these exports through
// window.harness. The application owns layout and status text.
const presets = ["block", "orbit", "helix", "crystal", "wave", "particle"];
const stage = document.getElementById("stage");
let api;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function gate() {
  let release;
  globalThis.__loadometryProbe.gate = new Promise((resolve) => {
    release = resolve;
  });
  return () => {
    globalThis.__loadometryProbe.gate = undefined;
    release();
  };
}

function probe() {
  const p = globalThis.__loadometryProbe;
  return p
    ? {
        decode: p.decode.length,
        compile: p.compile.length,
        instantiate: p.instantiate.length,
        compiles: p.compiles,
        waiting: p.waiting,
      }
    : { decode: 0, compile: 0, instantiate: 0, compiles: 0, waiting: 0 };
}

function since(before) {
  const p = globalThis.__loadometryProbe;
  return {
    decode: p.decode.slice(before.decode),
    compile: p.compile.slice(before.compile),
    instantiate: p.instantiate.slice(before.instantiate),
    compiles: p.compiles - before.compiles,
    waiting: p.waiting - before.waiting,
  };
}

function slots(count, size = 48) {
  const list = [];
  for (let i = 0; i < count; i++) {
    const element = document.createElement("div");
    element.style.cssText = `display:inline-block;width:${size}px;height:${size}px`;
    element.dataset.slot = String(i);
    stage.append(element);
    list.push(element);
  }
  return list;
}

function firstChild(slot, timeout = 15_000) {
  return new Promise((resolve, reject) => {
    if (slot.firstChild) return resolve(performance.now());
    const timer = setTimeout(() => {
      observer.disconnect();
      reject(new Error("No first submission"));
    }, timeout);
    const observer = new MutationObserver(() => {
      if (!slot.firstChild) return;
      observer.disconnect();
      clearTimeout(timer);
      resolve(performance.now());
    });
    observer.observe(slot, { childList: true });
  });
}

async function until(predicate, timeout = 10_000) {
  const end = performance.now() + timeout;
  while (!predicate()) {
    if (performance.now() > end) throw new Error("Condition timed out");
    await sleep(10);
  }
}

async function load(variant) {
  const start = performance.now();
  api = await import(`/harness/${variant}.js`);
  return performance.now() - start;
}

async function round(count, single) {
  const list = slots(count);
  const loaders = list.map((container, i) =>
    api.createLoader({
      container,
      config: { preset: single ? "orbit" : presets[i % presets.length] },
    }),
  );
  const before = probe();
  const waits = list.map((slot) => firstChild(slot));
  const start = performance.now();
  for (const loader of loaders) loader.show();
  const times = await Promise.all(waits);
  const ms = Math.max(...times) - start;
  const result = {
    ms,
    states: loaders.map((loader) => loader.getState().status),
    probe: since(before),
  };
  for (const loader of loaders) loader.destroy();
  for (const slot of list) slot.remove();
  return result;
}

async function run(variant, count, rounds) {
  const importMs = await load(variant);
  const results = [];
  for (let i = 0; i < rounds; i++) {
    if (i > 0) await sleep(100);
    results.push(await round(count, count === 1));
  }
  return { importMs, crossOriginIsolated, rounds: results };
}

// C4.2: two activations await the same pending compilation; one is hidden.
async function peerIsolation(variant) {
  await load(variant);
  const [a, b] = slots(2);
  const first = api.createLoader({ container: a, config: { preset: "orbit" } });
  const second = api.createLoader({ container: b, config: { preset: "helix" } });
  const before = probe();
  const release = gate();
  first.show();
  second.show();
  // Both activations must be awaiting the held compilation before the hide.
  await until(() => since(before).waiting >= 2);
  const pendingCompiles = since(before).compiles;
  first.hide();
  release();
  await firstChild(b);
  await sleep(300);
  const result = {
    waitingAtHide: 2,
    pendingCompiles,
    compiles: since(before).compiles,
    hiddenChildren: a.childNodes.length,
    hiddenState: first.getState().status,
    peerState: second.getState().status,
    cleanup: first.getDiagnostics().cleanup.length + second.getDiagnostics().cleanup.length,
  };
  first.show();
  await firstChild(a);
  result.reshown = first.getState().status;
  result.compilesAfterReshow = since(before).compiles;
  first.destroy();
  second.destroy();
  return result;
}

// C4.3: an injected failure of the first compilation, then retry.
async function failureRetry(variant) {
  await load(variant);
  const [a, b] = slots(2);
  const first = api.createLoader({ container: a, config: { preset: "wave" } });
  const second = api.createLoader({ container: b, config: { preset: "crystal" } });
  const before = probe();
  globalThis.__loadometryProbe.failNextCompile = true;
  first.show();
  second.show();
  const settled = (loader) =>
    ["failed", "submitted"].includes(loader.getState().status);
  await until(() => settled(first) && settled(second));
  await sleep(100);
  const result = {
    settled: [first.getState().status, second.getState().status],
    failedCodes: [first.getState().error?.code, second.getState().error?.code],
    failedChildren: [a.childNodes.length, b.childNodes.length],
    compilesAfterFailure: since(before).compiles,
  };
  first.show();
  second.show();
  await Promise.all([firstChild(a), firstChild(b)]);
  result.retried = [first.getState().status, second.getState().status];
  result.compilesAfterRetry = since(before).compiles;
  first.destroy();
  second.destroy();
  return result;
}

// C4.4: the only waiting activation is destroyed before compilation ends.
async function staleCompletion(variant) {
  await load(variant);
  const [a, b] = slots(2);
  const stale = api.createLoader({ container: a, config: { preset: "particle" } });
  const before = probe();
  const release = gate();
  stale.show();
  await until(() => since(before).waiting >= 1);
  const pendingCompiles = since(before).compiles;
  stale.destroy();
  release();
  await sleep(500);
  const result = {
    pendingCompiles,
    staleChildren: a.childNodes.length,
    staleState: stale.getState().status,
    staleCleanup: stale.getDiagnostics().cleanup.length,
    compilesAfterStale: since(before).compiles,
  };
  const next = api.createLoader({ container: b, config: { preset: "orbit" } });
  next.show();
  await firstChild(b);
  result.nextState = next.getState().status;
  result.compilesAfterNext = since(before).compiles;
  next.destroy();
  return result;
}

// C4.5: paused first presentations for pixel comparison by the runner.
async function independence(variant) {
  await load(variant);
  const configs = [
    ...presets.map((preset) => ({ preset, object: { phase: 0.3 } })),
    { preset: "orbit", object: { phase: 0.7 } },
  ];
  const list = slots(configs.length, 96);
  const loaders = configs.map((config, i) =>
    api.createLoader({ container: list[i], config }),
  );
  const waits = list.map((slot) => firstChild(slot));
  for (const loader of loaders) {
    loader.show();
    loader.pause();
  }
  await Promise.all(waits);
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  return loaders.map((loader) => loader.getState());
}

window.harness = { run, peerIsolation, failureRetry, staleCompletion, independence };
document.documentElement.dataset.ready = "true";
