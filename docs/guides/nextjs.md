# Integration guide: Next.js (App Router)

Use Loadometry from a Next.js App Router application. The qualified combination is **Next.js 16.5.1 with React 19.3.1**, in a production build (`next build` and `next start`), driven in headless Chromium by the fixture in `packages/loadometry/test/consumers/next/` ([evidence](../../research/evidence/phase-5b-r2/README.md)). No other Next.js version, the development server (`next dev`) or the Pages Router has been verified. The package is unpublished; install it from a locally built tarball as described in the [Vanilla guide](vanilla-typescript.md#install).

## Server and client boundary

| Where | May do | Must not do |
| --- | --- | --- |
| Server component (default) | `import { normalizeConfig, type MotionConfig } from "loadometry"`; validate a configuration; pass a plain-JSON configuration to a client component | Call `createLoader` |
| Client component (`"use client"`) | Everything in the [React guide](react.md), including `createLoader` inside an effect | Call `createLoader` during render |

Importing `loadometry` performs no browser work, so a server render does not need `dynamic(..., { ssr: false })`. In the fixture the server log showed no `unsupported-environment` and no browser-global access, and hydration completed without loader-induced errors or warnings. `createLoader` runs only in the effect, after hydration, so the server HTML contains just the empty container.

## Files

A standard root layout (no Loadometry-specific code):

```tsx file=app/layout.tsx
import type { ReactNode } from "react";

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
```

The `Spinner` is the [React component](react.md#the-component), with a `"use client"` directive on its first line so that a server component may import it.

```tsx file=app/spinner.tsx
"use client";

import { createLoader, type Loader, type LoaderError, type MotionConfig } from "loadometry";
import { useEffect, useRef } from "react";

export function Spinner(props: {
  busy: boolean;
  config: MotionConfig; // immutable snapshot; pass a new object to change it
  onError?: (error: LoaderError) => void;
}) {
  const { busy, config, onError } = props;
  const container = useRef<HTMLDivElement>(null);
  const loader = useRef<Loader | null>(null);
  const applied = useRef<MotionConfig | null>(null); // last snapshot handed to the loader
  const latest = useRef(props);

  useEffect(() => {
    latest.current = props; // committed props for the effects below
  });

  useEffect(() => {
    const { config, busy, onError } = latest.current;
    applied.current = config;
    let handle: Loader;
    try {
      handle = createLoader({ container: container.current!, config });
    } catch (error) {
      onError?.(error as LoaderError); // no handle; recover by remounting
      return;
    }
    loader.current = handle;
    if (busy) handle.show();
    return () => {
      loader.current = null;
      handle.destroy(); // synchronous; releases the container
    };
  }, []);

  useEffect(() => {
    const handle = loader.current;
    if (!handle || applied.current === config) return;
    applied.current = config; // a rejected snapshot is not retried
    try {
      handle.configure(config); // structural changes stay visible-wanted
    } catch (error) {
      onError?.(error as LoaderError); // the previous valid configuration is kept
    }
  }, [config]);

  useEffect(() => {
    if (busy) loader.current?.show();
    else loader.current?.hide();
  }, [busy]);

  return <div ref={container} style={{ width: 48, height: 48 }} />;
}
```

A client component owns the state (configuration snapshot, `busy`) and the accessible status:

```tsx file=app/demo.tsx
"use client";

import type { MotionConfig } from "loadometry";
import { useState } from "react";
import { Spinner } from "./spinner";

export function Demo({ initial }: { initial: MotionConfig }) {
  const [config, setConfig] = useState(initial);
  const [busy, setBusy] = useState(true);
  return (
    <main>
      <p role="status">{busy ? "Loading…" : "Ready"}</p>
      <Spinner busy={busy} config={config} onError={(error) => console.warn(error.code)} />
      <button type="button" onClick={() => setConfig({ preset: "wave", playback: { speed: 2 } })}>
        Wave
      </button>
      <button type="button" onClick={() => setBusy((value) => !value)}>
        Toggle busy
      </button>
    </main>
  );
}
```

A server component may validate on the server and pass the plain data to the client:

```tsx file=app/page.tsx
import { normalizeConfig, type MotionConfig } from "loadometry";
import { Demo } from "./demo";

export const dynamic = "force-dynamic"; // render on every request, as in the fixture

export default function Page() {
  const config: MotionConfig = { preset: "orbit" };
  const normalized = normalizeConfig(config); // pure validation; no browser work
  return (
    <>
      <p>{`${normalized.preset} v${normalized.version}`}</p>
      <Demo initial={config} />
    </>
  );
}
```

`MotionConfig` is plain JSON, so it crosses the server-to-client boundary as a prop. Do not pass a `Loader`, an element or a function through it.

## Lifecycle behavior

- **Hydration.** The loader is created in the effect after hydration, so server and client markup match.
- **Configuration updates.** Pass a new `config` object (state, a constant or `useMemo`). The fixture applied a preset change without remounting, and kept the previous configuration after an invalid update (the invalid update was reported through `onError`).
- **Navigation and unmount.** Navigating to another route or conditionally unmounting the component runs the effect cleanup, which destroys the loader and leaves no residual mount. The fixture covered client navigation away and back, and a direct load of a server component that renders the client `Spinner`.
- **StrictMode and re-renders.** The pattern is the one qualified under React StrictMode (setup, cleanup, setup) in the [React guide](react.md).
- **Server rendering acquires nothing.** The fixture observed no Wasm, timer or DOM work on the server.

## Reduced motion and accessibility

Reduced motion is automatic on the client (static pose, no animation work). Next.js renders your `role="status"` text on the server, so the accessible state exists before JavaScript runs; the decorative loader appears after hydration.

## Content Security Policy

Loadometry adds one requirement to your policy: `'wasm-unsafe-eval'` in `script-src`. It does not need `'unsafe-eval'`, `connect-src`, inline scripts or `style-src 'unsafe-inline'`. How you deliver a policy in Next.js (headers, middleware and nonces for Next's own inline scripts) is governed by Next.js and was **not** exercised with this fixture. The strict-CSP renderer checks ran separately for all six presets in the three headless engines ([environment guide](environment.md#content-security-policy)).

## Not verified

Next.js versions other than 16.5.1, `next dev` and Fast Refresh, the Pages Router, a webpack build, the Edge runtime, and any CSP wiring in Next.js.
