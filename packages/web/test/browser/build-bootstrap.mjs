import { build } from "esbuild";

await build({
  entryPoints: {
    demo: "test/browser/svg-bootstrap.ts",
    fixture: "test/browser/fixture-bootstrap.ts",
    runtime: "test/browser/runtime-bootstrap.ts",
  },
  outdir: "dist/private",
  bundle: true,
  format: "iife",
  platform: "browser",
  target: "es2022",
  legalComments: "none",
});
