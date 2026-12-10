// Fixture-only registry, so the test can read handle state from the page.
import type { Loader } from "loadometry";

type Fixture = {
  handles: { loader: Loader; container: HTMLElement }[];
  errors: string[];
};
declare global {
  interface Window {
    __loadometry?: Fixture;
  }
}

export function fixture(): Fixture {
  window.__loadometry ??= { handles: [], errors: [] };
  return window.__loadometry;
}

export function track(loader: Loader, container: HTMLElement): void {
  fixture().handles.push({ loader, container });
}
