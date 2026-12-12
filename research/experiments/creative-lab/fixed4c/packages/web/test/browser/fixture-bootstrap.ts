import { browserPlatform } from "../../src/browser.js";
import {
  bootstrap,
  type Enrollment,
  enrolled,
} from "../../src/browser-native.js";
import type { Evaluate, Motion } from "../../src/evaluator.js";
import type { Surface } from "../../src/host.js";
import { freeze } from "../../src/intrinsics.js";
import { svgPrototype } from "../../src/svg-prototype.js";
import { loadControl } from "./svg-control.js";

const identity = bootstrap(window);
const realm = enrolled(identity);
const fixture = freeze({
  platform: (slot: HTMLElement, surface: () => Surface) =>
    browserPlatform(identity, slot, surface),
  mount: (slot: HTMLElement, motion: Motion, evaluate: Evaluate, delay = 0) =>
    svgPrototype(identity, slot, motion, evaluate, delay),
  probe: (capability: Enrollment, slot: HTMLElement) =>
    enrolled(capability).assertSlot(slot),
  current: realm.current,
  revoke: realm.revoke,
  wake: realm.wake,
  now: realm.now,
  loadControl: () => loadControl(identity),
});

declare global {
  var loadometryFixture: typeof fixture;
}

// Test page only. The demo entry exports no capability or operation globally.
globalThis.loadometryFixture = fixture;
