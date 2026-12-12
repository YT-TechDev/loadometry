import { bootstrap, enrolled } from "../../src/browser-native.js";
import type { Evaluate, Motion } from "../../src/evaluator.js";
import { freeze } from "../../src/intrinsics.js";
import { svgPrototype } from "../../src/svg-prototype.js";

// This entry is inlined as the sole parser-blocking script in the owned page.
const identity = bootstrap(window);
const { current, revoke, whenParsed } = enrolled(identity);
const integration = freeze({
  mount: (slot: HTMLElement, motion: Motion, evaluate: Evaluate) =>
    svgPrototype(identity, slot, motion, evaluate),
  revoke,
});
export type DemoIntegration = typeof integration;

// The application graph is loaded only after the synchronous bootstrap.
const demo = "/dist/test/browser/svg-demo.js";
whenParsed(() => {
  void import(demo).then(({ run }) => {
    if (current()) run(integration);
  });
});
