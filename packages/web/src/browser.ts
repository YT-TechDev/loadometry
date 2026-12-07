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

  return {
    now: () => view.performance.now(),
    frame(callback) {
      const handle = view.requestAnimationFrame(() => callback());
      return () => view.cancelAnimationFrame(handle);
    },
    timeout(delay, callback) {
      const handle = view.setTimeout(callback, delay);
      return () => view.clearTimeout(handle);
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
