# Integration guide: React

Use Loadometry from a React client component. This is the integration pattern adopted in the [public API specification](../specifications/public-api-5a.md#react) and qualified in a regression of twelve cases with React 19.3.1 and Vite 8.4.2, in a production build and in StrictMode development, in headless Chromium, Firefox and WebKit ([evidence](../../research/evidence/phase-5b-r2/README.md)). Other React versions and bundlers are not verified. The package is unpublished; install it from a locally built tarball as described in the [Vanilla guide](vanilla-typescript.md#install). React itself is not a dependency of `loadometry`.

## The component

Create **one loader per mounted container** and destroy it when the component unmounts. Treat the `config` prop as an **immutable snapshot**: to change it, pass a new object.

```tsx file=src/Spinner.tsx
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

Use it from a parent that owns the work and the accessible status:

```tsx file=src/App.tsx
import { useMemo, useState } from "react";
import type { MotionConfig } from "loadometry";
import { Spinner } from "./Spinner";

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function App() {
  const [busy, setBusy] = useState(false);
  const [fast, setFast] = useState(false);
  // Stable between renders; a new object only when `fast` changes.
  const config = useMemo<MotionConfig>(
    () => ({ preset: "helix", playback: { speed: fast ? 2 : 1 } }),
    [fast],
  );

  async function save() {
    setBusy(true);
    try {
      await wait(2000); // your request
    } finally {
      setBusy(false);
    }
  }

  return (
    <main>
      <button type="button" onClick={save} disabled={busy}>
        Save
      </button>
      <button type="button" onClick={() => setFast((value) => !value)}>
        Speed
      </button>
      <p role="status" aria-live="polite">{busy ? "Saving…" : "Idle"}</p>
      <Spinner busy={busy} config={config} onError={(error) => console.warn(error.code)} />
    </main>
  );
}
```

## Why it is written this way

- **One handle per mounted container.** A handle is created in the mount effect and destroyed in its cleanup. StrictMode's setup, cleanup, setup on the same element works because `destroy()` releases the container synchronously.
- **Changes go through `configure()`, by reference.** The second effect compares the `config` reference with the last snapshot it applied and passes the changed object, unchanged, to `configure()`, which performs the full validation. Do not serialize an unvalidated configuration during rendering (for example `JSON.stringify(config)` as an effect key): serialization can hide an unknown key that holds `undefined`, invoke accessors or `toJSON` before validation, and throw during rendering on a cyclic object. The regression kept this serialized-key pattern only as a negative control.
- **Do not recreate the handle when the configuration changes.** A new handle starts hidden; an effect keyed only on `busy` would not show it. Preset changes also use `configure()`, which keeps the loader wanted.
- **Visibility is separate.** The third effect maps your `busy` flag to `show()` and `hide()`. The loader never decides when work starts or ends.
- **The `latest` ref** lets the mount effect read the committed props without re-running when they change.

## Rules for the `config` prop

- Keep the object stable between renders (a constant, state, or `useMemo`) and replace it only when it changes. An inline literal such as `config={{ preset: "orbit" }}` creates a new reference on every render and calls `configure()` each time. That is safe, but wasteful.
- Never mutate an object that was already passed. Mutation is not detected.
- **Rejected updates.** If a new `config` is invalid or unsupported, `configure()` throws a `LoaderError`, `onError` is called and the loader keeps the previous valid configuration, status and visibility. The rejected snapshot counts as applied, so re-rendering with the same object does not retry; any new valid object recovers.
- **Initial creation failure.** If `createLoader` throws in the mount effect there is no handle for that mount, and later prop changes do not create one. Recover by remounting (change the component's `key`), or validate first with `normalizeConfig()` and render the component only when it succeeds. Remounting cannot recover from an environment failure (`unsupported-environment` is terminal until the page reloads).

## Visibility, reduced motion and accessibility

- Drive `busy` from your real application state. The loader never delays completion; when `busy` becomes `false`, `hide()` withdraws it synchronously.
- Reduced motion is automatic (static pose, no animation work). Keep the `role="status"` text so the wait is communicated.
- The container `div` is yours: set its size with a class or style. The loader adds a decorative, inert, `aria-hidden` mount inside it.

## Server rendering and frameworks

Importing `loadometry` is safe during server rendering, and `createLoader` runs only in the effect, after mount, so a server-rendered tree needs no special handling in this component. For Next.js, see the [Next.js guide](nextjs.md).

## Strict CSP

Your policy needs only `'wasm-unsafe-eval'` added to `script-src` for Loadometry; the loader's styling does not need `'unsafe-inline'`. A strict CSP for the surrounding React application (nonces and so on) is outside this guide. The React regression itself ran without a CSP; the strict-CSP renderer checks ran separately for all six presets in the three headless engines ([environment guide](environment.md#content-security-policy)).

## Not verified

React versions other than 19.3.1, bundlers other than Vite 8.4.2 in this React pattern, React Native and non-DOM renderers.
