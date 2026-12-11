# Integration

Install with `npm install loadometry`. The runtime import is `loadometry`. Size the container with app CSS, for example `.loader-slot { width: 48px; height: 48px; }`.

## Vanilla TypeScript

Use an ESM bundler such as Vite or esbuild. With native ESM, serve the installed entry as a static file and map the bare `loadometry` specifier to it with an import map.

```html
<div id="spinner" class="loader-slot"></div>
<p id="status" role="status"></p>
```

```ts file=vanilla.ts
import { createLoader, type Loader } from "loadometry";

export function mountLoader(container: HTMLElement, status: HTMLElement) {
  let loader: Loader | undefined;
  try {
    loader = createLoader({ container, config: { preset: "orbit" }, delayMs: 200 });
  } catch (error) {
    console.warn(error); // the application can still do its work
  }

  return {
    setBusy(busy: boolean) {
      status.textContent = busy ? "Loading…" : "Ready";
      if (busy) loader?.show();
      else loader?.hide();
    },
    dispose() {
      loader?.destroy();
      loader = undefined;
    },
  };
}

export const view = mountLoader(
  document.querySelector<HTMLElement>("#spinner")!,
  document.querySelector<HTMLElement>("#status")!,
);
```

Call `view.setBusy(true)` when work starts and clear it in `finally`. Supply a separate error status if work fails. For overlapping actions, derive busy from the application's active operation count. Call `view.dispose()` before removing the view.

## React

Use a mount effect to acquire and release the handle. Apply configuration changes by reference and drive visibility from application state. Keep each config snapshot stable between changes (a constant, state or `useMemo`). Serializing unvalidated config during render can invoke accessors or discard fields that validation should reject.

```tsx file=Spinner.tsx
"use client";

import {
  createLoader, type Loader, type LoaderError, type MotionConfig,
} from "loadometry";
import { useEffect, useRef } from "react";

interface Props {
  busy: boolean;
  config: MotionConfig;
  onError?: (error: LoaderError) => void;
}

export function Spinner(props: Props) {
  const { busy, config } = props;
  const container = useRef<HTMLDivElement>(null);
  const loader = useRef<Loader | null>(null);
  const applied = useRef<MotionConfig | null>(null);
  const latest = useRef(props);

  useEffect(() => {
    latest.current = props;
  });

  useEffect(() => {
    const { config, busy, onError } = latest.current;
    applied.current = config;
    let handle: Loader;
    try {
      handle = createLoader({ container: container.current!, config });
    } catch (error) {
      onError?.(error as LoaderError);
      return;
    }
    loader.current = handle;
    if (busy) handle.show();
    return () => {
      loader.current = null;
      handle.destroy();
    };
  }, []);

  useEffect(() => {
    const handle = loader.current;
    if (!handle || applied.current === config) return;
    applied.current = config;
    try {
      handle.configure(config);
    } catch (error) {
      latest.current.onError?.(error as LoaderError);
    }
  }, [config]);

  useEffect(() => {
    if (busy) loader.current?.show();
    else loader.current?.hide();
  }, [busy]);

  return <div ref={container} className="loader-slot" />;
}

const config: MotionConfig = { preset: "orbit" };

export function LoadingStatus({ busy }: { busy: boolean }) {
  return (
    <>
      <p role="status">{busy ? "Loading…" : "Ready"}</p>
      <Spinner busy={busy} config={config} onError={(error) => console.warn(error.code)} />
    </>
  );
}
```

StrictMode can run setup, cleanup and setup against the same element because `destroy()` releases it synchronously. Rejected updates keep the previous valid configuration and are attempted once per observed snapshot. A later valid snapshot recovers. For an initial configuration or container failure, fix the cause and remount. Terminal enrollment failure requires a reload.

## Next.js

For the App Router, use `Spinner.tsx` above as a client component within `app/`. Its effect creates the loader after hydration. This server component validates the configuration and passes serializable props. Define interactive busy state and any `onError` callback in client code.

```tsx file=page.tsx
import { normalizeConfig, type MotionConfig } from "loadometry";
import { Spinner } from "./Spinner";

export default function Page() {
  const initial: MotionConfig = { preset: "helix" };
  const config = normalizeConfig(initial);
  return (
    <main>
      <p role="status">Loading…</p>
      <Spinner busy={true} config={config} />
    </main>
  );
}
```

Replace the constant busy demo with application state. Import and normalization are safe during server rendering. Pass data across the boundary and acquire handles only in browser effects. On route unmount, the effect destroys the handle.

## Environment

- **Browser capabilities.** The trusted application realm must provide WebAssembly, closed shadow roots, `ResizeObserver`, `matchMedia`, `AbortController`, animation frames, `performance.now` and the required DOM and CSSOM operations. Legacy `MutationEvent` must be absent. The first valid creation captures the browser operations. Use one copy in the realm and import in the frame that owns the container. All scripts there are trusted.
- **CSP.** Allow `'wasm-unsafe-eval'` in `script-src` (or its `default-src` fallback). The loader needs no `'unsafe-eval'`, inline script, inline style or `connect-src` exception. Use stylesheet classes for app layout. Framework-specific CSP wiring is separate from the loader.
- **Accessibility and reduced motion.** The mount is decorative, inert and `aria-hidden`. Provide app-owned text status, focus and `aria-busy` as appropriate. When reduced motion is requested or unknown, the loader uses a static pose at traversal zero with no recurring animation work.
- **Evidence.** Phase 5B exercised headless Linux Chromium, Firefox and WebKit. Packed consumers covered native ESM, esbuild, Vite 8.4.2, React 19.3.1 with Vite (including StrictMode) and Next.js 16.5.1 App Router production builds. Three scoped iPhone Safari back/forward cache scenarios passed functionally in Phase 6B. Transient presentation and frame-exact continuity remain unverified. Phase 6C verified Strict CSP on controlled hosting. The v0.1.0 scope excludes ChatGPT Sites-specific Strict CSP compatibility. Shipping browser version ranges, other native Safari configurations, native assistive technology and forced colors, other frameworks and versions, Next.js Edge, Pages Router and framework-specific CSP remain unverified. WebKit reduced-motion re-reading remained blocked in the Phase 5B driver, and the historical intermittent Firefox restore timeout remains unresolved.

See [creation and state errors](./api-reference.md#state-and-errors) for missing capabilities or failed activation.
