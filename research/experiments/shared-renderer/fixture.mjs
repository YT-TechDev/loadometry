import { createRenderer, EDGE } from "./renderer.mjs";

const byId = id => document.getElementById(id);
const kinds = ["Block", "Orbit", "Particle"];
const grid = byId("grid");
let renderer;
let entries = [];
let beforeCommit;
let samples;
let responses;
let responseCount = 0;
const status = byId("status");
const button = byId("app");
button.addEventListener("click", event => {
  byId("response").value = String(++responseCount);
  responses?.push(performance.now() - event.timeStamp);
});

function addSlot(i, size) {
  const card = document.createElement("figure");
  const label = document.createElement("figcaption");
  const slot = document.createElement("div");
  const kind = kinds[i % kinds.length];
  label.textContent = kind;
  slot.className = "slot";
  slot.style.width = slot.style.height = `${size}px`;
  card.append(label, slot);
  grid.append(card);
  return { card, slot, kind, handle: renderer.mount(slot, kind, i * 0.17) };
}

function rebuild(count, size) {
  for (const entry of entries) entry.handle.destroy();
  entries = [];
  grid.replaceChildren();
  for (let i = 0; i < count; i++) entries.push(addSlot(i, size));
  const selection = byId("selection");
  selection.replaceChildren(...entries.map(({ kind }, i) => new Option(`${i + 1} · ${kind}`, i)));
  select();
}
const selected = () => entries[Number(byId("selection").value)];
function select() {
  const entry = selected();
  byId("object").checked = entry?.object ?? true;
  byId("camera").checked = entry?.camera ?? true;
  byId("yaw").value = entry?.yaw ?? -33;
  byId("pause").textContent = entry?.paused ? "Resume slot" : "Pause slot";
}
function syncMotion() {
  const entry = selected();
  if (!entry) return;
  entry.object = byId("object").checked;
  entry.camera = byId("camera").checked;
  entry.handle.motion(entry.object, entry.camera);
}
function runDemo() {
  rebuild(Number(byId("count").value), Number(byId("size").value));
}
function assert(condition, name) {
  if (!condition) throw Error(name);
}
function waitFrames(count = 5) {
  return new Promise(resolve => {
    function next() {
      if (--count === 0) resolve();
      else requestAnimationFrame(next);
    }
    requestAnimationFrame(next);
  });
}
function pixels(slot) {
  const canvas = slot.firstElementChild;
  return canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
}
function hash(slot) {
  let value = 0;
  for (const byte of pixels(slot)) value = (Math.imul(value, 31) + byte) | 0;
  return value;
}
async function functional() {
  const checks = [];
  rebuild(3, 48);
  await waitFrames();
  const [first, second, third] = entries;
  assert(renderer.stats().webglContextsCreated === 1, "Shared context accounting");
  let rejected = false;
  try { createRenderer(document); } catch { rejected = true; }
  assert(rejected, "Duplicate context must be rejected");
  for (const entry of entries) {
    const state = entry.handle.state();
    assert(state.width === 48 * devicePixelRatio && state.height === state.width,
      `Backing dimensions for ${entry.kind}`);
    assert(pixels(entry.slot).some((value, i) => i % 4 === 3 && value > 0),
      `Visible pixels for ${entry.kind}`);
  }
  checks.push("one context allocation, three motifs, DPR-scaled backing");

  for (const angle of [[0, 0, 0], [1.4, 0.8, -2.1], [-1.5, 2.6, 1.4]]) {
    for (const reverse of [false, true]) {
      const [r, , b, a] = renderer.depthPixel(angle, reverse, true);
      assert(r > 120 && b === 0 && a === 255, "Near cube visible with depth in both orders");
    }
    const [r, , b] = renderer.depthPixel(angle, false, false);
    assert(r === 0 && b > 120, "Negative control exposes far cube without depth");
  }
  checks.push("rotated overlap probe, reversed order and depth-disabled negative control");

  first.handle.motion(true, false);
  second.handle.motion(false, true);
  third.handle.pause(true);
  await waitFrames();
  const snapshots = entries.map(entry => hash(entry.slot));
  const held = third.handle.state().commits;
  await waitFrames(8);
  assert(hash(first.slot) !== snapshots[0] && hash(second.slot) !== snapshots[1],
    "Independent object-only and camera-only motion");
  assert(hash(third.slot) === snapshots[2] && third.handle.state().commits === held, "Paused slot held");
  first.handle.pause(true);
  second.handle.pause(true);
  await waitFrames();
  assert(!renderer.stats().pending, "Paused fleet does not schedule recurring frames");
  checks.push("independent object/camera motion and pause");

  first.slot.style.width = "24px";
  first.slot.style.height = "160px";
  await waitFrames();
  assert(first.handle.state().width === 24 * devicePixelRatio &&
    first.handle.state().height === 160 * devicePixelRatio &&
    second.handle.state().width === 48 * devicePixelRatio, "Independent non-square resize");
  const resized = hash(first.slot);
  const originalY = first.slot.getBoundingClientRect().top;
  document.body.style.minHeight = "200vh";
  window.scrollTo(0, 180);
  await waitFrames();
  assert(first.slot.getBoundingClientRect().top < originalY && hash(first.slot) === resized,
    "Scroll keeps local canvas and held pixels");
  window.scrollTo(0, 0);
  document.body.style.minHeight = "";
  first.slot.style.width = "0";
  await waitFrames();
  assert(!renderer.stats().pending, "Zero-size slot does not schedule");
  first.slot.style.width = "48px";
  await waitFrames();
  assert(first.handle.state().width === 48 * devicePixelRatio, "Positive size redraws");
  first.slot.style.height = `${EDGE + 1}px`;
  await waitFrames();
  assert(first.handle.state().oversize && first.handle.state().height === 0 &&
    !renderer.stats().pending, "Oversize slot is blank and static");
  first.slot.style.height = "48px";
  await waitFrames();
  checks.push("non-square resize, scroll, zero size and backing cap");

  const staleBefore = renderer.stats().stale;
  const retired = first.handle;
  const retiredCommits = retired.state().commits;
  beforeCommit = slot => {
    if (slot !== first.slot) return;
    beforeCommit = undefined;
    retired.destroy();
    assert(slot.childElementCount === 0, "Destroy removes canvas synchronously");
    first.handle = renderer.mount(slot, first.kind);
    first.handle.pause(true);
  };
  retired.camera([0.5, 1.2, -0.2]);
  await waitFrames(8);
  assert(renderer.stats().stale === staleBefore + 1 && retired.state().width === 0 &&
    retired.state().commits === retiredCommits && first.handle.state().commits > 0,
    "Stale completed frame rejected after destroy and remount");
  checks.push("destroy/remount rejects a completed old-generation frame");
  return checks;
}
async function begin(count, size) {
  rebuild(count, size);
  await waitFrames(20);
  samples = [];
  responses = [];
}
function end() {
  const measured = { samples, responses, slots: entries.map(({ handle }) => handle.state()) };
  samples = responses = undefined;
  return measured;
}
function reducedSnapshot() {
  return {
    matches: matchMedia("(prefers-reduced-motion: reduce)").matches,
    ...renderer.stats(),
    hashes: entries.map(entry => hash(entry.slot)),
  };
}
function cleanup() {
  for (const entry of entries) entry.handle.destroy();
  entries = [];
  const idle = renderer.stats();
  renderer.dispose();
  renderer.dispose();
  return { idle, disposed: renderer.stats(), canvases: grid.querySelectorAll("canvas").length };
}
async function contextLoss() {
  rebuild(3, 48);
  await waitFrames();
  if (!renderer.info.forcedLoss) {
    return { supported: false, ...cleanup() };
  }
  renderer.loseForTest();
  await waitFrames(8);
  return {
    supported: true, ...renderer.stats(),
    canvases: grid.querySelectorAll("canvas").length,
  };
}
try {
  renderer = createRenderer(document, {
    onBatch: sample => {
      if (samples && samples.length < 600) samples.push(sample);
    },
    beforeCommit: slot => beforeCommit?.(slot),
    onError: message => { status.textContent = message; },
  });
  status.textContent = "One shared WebGL2 context · Canvas 2D slots";
  byId("controls").addEventListener("submit", event => event.preventDefault());
  byId("count").addEventListener("change", runDemo);
  byId("size").addEventListener("change", runDemo);
  byId("remount").addEventListener("click", runDemo);
  byId("selection").addEventListener("change", select);
  byId("object").addEventListener("change", syncMotion);
  byId("camera").addEventListener("change", syncMotion);
  byId("yaw").addEventListener("input", () => {
    const entry = selected();
    if (!entry) return;
    entry.yaw = Number(byId("yaw").value);
    entry.handle.camera([0.38, entry.yaw * Math.PI / 180, 0]);
  });
  byId("pause").addEventListener("click", () => {
    const entry = selected();
    if (!entry) return;
    entry.paused = !entry.paused;
    entry.handle.pause(entry.paused);
    select();
  });
  const automated = new URLSearchParams(location.search).has("test");
  if (automated) {
    window.poc = { info: renderer.info, functional, begin, end, waitFrames,
      reducedSnapshot, contextLoss, cleanup };
  } else {
    runDemo();
  }
} catch (error) {
  status.textContent = String(error);
  window.pocError = String(error);
}
