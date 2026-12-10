import { type Enrollment, enrolled } from "./browser-native.js";
import type { Platform, Signals, Surface } from "./host.js";

/** Uses the enrolled slot's original clock, scheduler and observation methods. */
export function browserPlatform<Args extends unknown[]>(
  enrollment: Enrollment,
  slot: HTMLElement,
  createSurface: (...args: Args) => Surface,
): Omit<Platform, "surface"> & { surface(...args: Args): Surface } {
  const realm = enrolled(enrollment);
  realm.assertSlot(slot);
  return {
    now: realm.now,
    frame: (callback) => realm.wake("frame", callback),
    timeout: (delay, callback) => realm.wake("timer", callback, delay),
    connected: () => realm.slotIntact(slot),
    surface: createSurface,
    abortable: realm.abortable,
    watch(notify, acquire) {
      const media = realm.preference();
      let width = 0;
      let height = 0;
      const emit = () => {
        if (!realm.current()) return;
        const preference: Signals["preference"] = media
          ? realm.reduced(media)
            ? "reduce"
            : "full"
          : "unknown";
        notify({ width, height, visible: realm.visible(), preference });
      };
      let refresh: (() => void) | undefined;
      acquire(() => {
        const size = realm.watchSize(slot, (w, h) => {
          width = w;
          height = h;
          emit();
        });
        refresh = size.refresh;
        return size.cancel;
      });
      acquire(() => realm.listenDocument(emit));
      if (media) acquire(() => realm.listenPreference(media, emit));
      // A persisted pageshow re-reads visibility and reduced motion now and
      // the size by a fresh content-box observation (P-4, BF-1). A size
      // observed before the freeze never authorizes presentation: until the
      // fresh observation arrives the size is empty and nothing is eligible.
      acquire(() =>
        realm.listenRestore(() => {
          width = 0;
          height = 0;
          try {
            refresh?.();
          } catch {
            // An explicit dimensions failure, never a silently stuck surface.
            width = NaN;
          }
          emit();
        }),
      );
      emit();
    },
  };
}
