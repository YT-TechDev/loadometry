import { browserLoaderFactory } from "../../src/browser-loader.js";
import { bootstrap, enrolled } from "../../src/browser-native.js";

// The fixture server inlines this as the sole parser-blocking script.
const identity = bootstrap(window);
const { current, whenParsed } = enrolled(identity);
const createLoader = browserLoaderFactory(identity, "/wasm/runtime.wasm");
const demo = "/dist/test/browser/runtime-demo.js";
whenParsed(() => {
  void import(demo).then(({ run }) => {
    if (current()) run(createLoader);
  });
});
