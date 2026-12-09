import { browserLoaderFactory } from "../../../packages/web/src/browser-loader.js";
import {
  bootstrap,
  enrolled,
} from "../../../packages/web/src/browser-native.js";

// Same shape as packages/web/test/browser/runtime-bootstrap.ts: the server
// inlines this bundle as the sole parser-blocking script, before the page's
// measurement application can run. Only createLoader crosses into the app.
const identity = bootstrap(window);
const { current, whenParsed } = enrolled(identity);
const createLoader = browserLoaderFactory(identity, "/wasm/runtime.wasm");
const app = "/d4/app.js";
whenParsed(() => {
  void import(app).then(({ run }) => {
    if (current()) run(createLoader);
  });
});
