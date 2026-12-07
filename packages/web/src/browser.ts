import { native, unbind } from "./browser-native.js";
import type { Platform, Signals, Surface } from "./host.js";

/** Supplies the slot's browsing-context clock and current physical content box. */
export function browserPlatform(
  slot: HTMLElement,
  createSurface: () => Surface,
): Platform {
  const document = slot.ownerDocument;
  const view = document.defaultView;
  if (!view || !(slot instanceof view.HTMLElement)) {
    throw new Error("A local HTML slot with a browsing context is required");
  }

  let cancelFrame: ((receiver: object, handle: number) => void) | undefined;
  let cancelTimer: ((receiver: object, handle: number) => void) | undefined;
  return {
    now: () => view.performance.now(),
    frame(callback) {
      // Cancellation precedes synchronous surface withdrawal. Only a captured
      // native cancellation may run there.
      cancelFrame ??= unbind(
        native(view.cancelAnimationFrame, "cancelAnimationFrame"),
      );
      const cancel = cancelFrame;
      const handle = view.requestAnimationFrame(() => callback());
      if (!Number.isInteger(handle))
        throw new Error("Invalid animation frame handle");
      return () => cancel(view, handle);
    },
    timeout(delay, callback) {
      cancelTimer ??= unbind(native(view.clearTimeout, "clearTimeout"));
      const cancel = cancelTimer;
      const handle = view.setTimeout(callback, delay);
      if (!Number.isInteger(handle)) throw new Error("Invalid timeout handle");
      return () => cancel(view, handle);
    },
    connected: () =>
      slot.isConnected &&
      slot.ownerDocument === document &&
      document.defaultView === view,
    surface: createSurface,
    watch(notify, acquire) {
      let media: MediaQueryList | undefined;
      try {
        const candidate = view.matchMedia?.("(prefers-reduced-motion: reduce)");
        if (typeof candidate?.addEventListener === "function")
          media = candidate;
      } catch {
        // Preference detection is optional. Unknown selects the static path.
      }
      let width = 0;
      let height = 0;
      const emit = () => {
        const preference: Signals["preference"] = media
          ? media.matches
            ? "reduce"
            : "full"
          : "unknown";
        notify({
          width,
          height,
          visible: document.visibilityState === "visible",
          preference,
        });
      };

      acquire(() => {
        const observer = new view.ResizeObserver(([entry]) => {
          if (!entry) return;
          // contentRect is already in physical horizontal/vertical CSS axes.
          width =
            (entry.contentBoxSize?.length ?? 1) > 1
              ? NaN
              : entry.contentRect.width;
          height = entry.contentRect.height;
          emit();
        });
        try {
          observer.observe(slot, { box: "content-box" });
        } catch (error) {
          observer.disconnect();
          throw error;
        }
        return () => observer.disconnect();
      });
      acquire(() => {
        document.addEventListener("visibilitychange", emit);
        return () => document.removeEventListener("visibilitychange", emit);
      });
      if (media) {
        const query = media;
        acquire(() => {
          query.addEventListener("change", emit);
          return () => query.removeEventListener("change", emit);
        });
      }
      emit();
    },
  };
}
