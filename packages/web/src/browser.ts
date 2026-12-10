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
      acquire(() =>
        realm.watchSize(slot, (w, h) => {
          width = w;
          height = h;
          emit();
        }),
      );
      acquire(() => realm.listenDocument(emit));
      if (media) acquire(() => realm.listenPreference(media, emit));
      // A persisted pageshow re-reads visibility and reduced motion (P-4).
      acquire(() => realm.listenRestore(emit));
      emit();
    },
  };
}
