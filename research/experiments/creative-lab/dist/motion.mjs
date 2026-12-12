import { createScene, isReference, presets } from "./geometry.mjs";

function referenceScene(slot, reference, fail) {
  let settings;
  let evaluate;
  let loading = false;
  let failed = false;
  let destroyed = false;
  let visible = false;
  let moving = false;
  let host;
  let request;
  let motionKey;
  let lastVisible;
  let lastMoving;
  let lastTheme;
  let errorTimer;

  function closeHost() {
    clearTimeout(errorTimer);
    host?.destroy();
    host = request = undefined;
    motionKey = lastVisible = lastMoving = lastTheme = undefined;
  }

  function stopWithError(error) {
    failed = true;
    closeHost();
    fail(error instanceof Error ? error.message : String(error));
  }

  function sync() {
    if (!settings || destroyed || failed) return;
    if (!visible) {
      if (host && lastVisible) {
        host.suppress(true);
        request?.pause(true);
        lastVisible = lastMoving = false;
      }
      return;
    }
    if (!evaluate) {
      if (loading) return;
      if (!reference?.evaluate) {
        stopWithError(reference?.error || "The reference bootstrap did not enroll this document.");
        return;
      }
      loading = true;
      reference.evaluate().then(value => {
        if (destroyed) return;
        evaluate = value;
        sync();
      }).catch(error => {
        if (!destroyed) stopWithError(error);
      });
      return;
    }
    const motion = {
      h: 0.5,
      g: 0.75 * settings.amplitude,
      duration: Math.round(1_500_000 / settings.speed),
      curve: settings.easing === "sine" ? "EaseInOutSine" : "Linear",
    };
    const key = JSON.stringify(motion);
    try {
      if (motionKey !== key) {
        closeHost();
        host = reference.mount(slot, motion, evaluate);
        motionKey = key;
      }
      if (lastTheme !== settings.palette) {
        lastTheme = settings.palette;
        host.theme(settings.palette === "mint" ? "" : "violet");
      }
      if (!request) {
        request = host.show();
        if (!request) throw new Error("The Block reference did not accept the motion.");
        errorTimer = setTimeout(() => {
          const diagnostics = request?.diagnostics();
          if (diagnostics?.length) {
            const { category, stage, cause } = diagnostics[0];
            stopWithError(category + " / " + stage + (cause ? " · " + String(cause) : ""));
          }
        }, 420);
      }
      if (lastMoving !== moving) {
        request.pause(!moving);
        lastMoving = moving;
      }
      if (lastVisible !== visible) {
        host.suppress(!visible);
        lastVisible = visible;
      }
    } catch (error) {
      stopWithError(error);
    }
  }

  return {
    settings(value) { settings = value; sync(); },
    activity(nextVisible, nextMoving) { visible = nextVisible; moving = nextMoving; sync(); },
    reset() { closeHost(); sync(); },
    destroy() { destroyed = true; closeHost(); },
  };
}

class View {
  constructor(box, reference, status, small) {
    this.box = box;
    this.reference = reference;
    this.status = status;
    this.small = small;
    this.phase = 0;
    this.inViewport = false;
    this.enabled = true;
  }

  set(preset, settings) {
    const reference = isReference(preset, settings);
    if (preset !== this.preset || reference !== this.referenceActive) {
      this.release();
      this.preset = preset;
      this.referenceActive = reference;
      this.phase = 0;
      this.slot = document.createElement("span");
      this.slot.className = "motion-slot";
      this.slot.setAttribute("aria-hidden", "true");
      this.box.replaceChildren(this.slot);
      if (reference) {
        this.renderer = referenceScene(this.slot, this.reference, message => {
          this.box.dataset.referenceError = "true";
          this.status?.(message);
        });
      } else {
        this.renderer = createScene(this.slot, preset);
      }
    }
    this.settings = settings;
    this.slot.style.opacity = settings.opacity;
    this.slot.style.transform = "scale(" + settings.scale + ")";
    if (this.referenceActive) this.renderer.settings(settings);
    else if (this.visible) this.paint();
  }

  activity(visible, moving) {
    const appeared = visible && !this.visible;
    this.visible = visible;
    this.moving = moving;
    if (this.referenceActive) this.renderer?.activity(visible, moving);
    else if (appeared) this.paint();
  }

  paint() {
    this.renderer?.paint(this.phase, this.settings, this.small);
  }

  advance(elapsedSeconds) {
    this.phase = (this.phase + elapsedSeconds * this.settings.speed / presets[this.preset].period) % 1;
    this.paint();
  }

  reset() {
    this.phase = 0;
    if (this.referenceActive) this.renderer?.reset();
    else if (this.visible) this.paint();
  }

  release() {
    this.renderer?.destroy();
    this.renderer = undefined;
    delete this.box.dataset.referenceError;
    this.status?.("");
    this.slot?.remove();
  }
}

/** All experimental views share a clock. The pinned reference retains its own Host lifecycle. */
export function createMotionHub(reference, onPreference) {
  const views = new Map();
  const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
  let playing = true;
  let requestId = null;
  let lastTick;
  let disposed = false;

  const canPlay = () => playing && !preference.matches && !document.hidden;
  const shouldTick = view => view.visible && view.moving && !view.referenceActive && view.renderer;

  function sample(now) {
    requestId = null;
    if (disposed) return;
    const elapsed = lastTick === undefined ? 0 : Math.min(64, now - lastTick) / 1000;
    lastTick = now;
    for (const view of views.values()) if (shouldTick(view)) view.advance(elapsed);
    schedule();
  }

  function schedule() {
    const wanted = !disposed && canPlay() && Array.from(views.values()).some(shouldTick);
    if (wanted) {
      if (requestId === null) requestId = requestAnimationFrame(sample);
      return;
    }
    if (requestId !== null) cancelAnimationFrame(requestId);
    requestId = null;
    lastTick = undefined;
  }

  function reconcile(view) {
    const visible = view.inViewport && view.enabled && !document.hidden;
    view.activity(visible, visible && canPlay());
  }

  function stateChanged() {
    for (const view of views.values()) reconcile(view);
    schedule();
    onPreference?.({ playing, reduced: preference.matches });
  }

  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      const view = views.get(entry.target);
      if (!view) continue;
      view.inViewport = entry.isIntersecting && entry.intersectionRect.width > 0 && entry.intersectionRect.height > 0;
      reconcile(view);
    }
    schedule();
  });
  preference.addEventListener("change", stateChanged);
  document.addEventListener("visibilitychange", stateChanged);

  return {
    make(box, preset, settings, { status, small = false, enabled = true } = {}) {
      const view = new View(box, reference, status, small);
      view.enabled = enabled;
      views.set(box, view);
      view.set(preset, settings);
      observer.observe(box);
      return {
        set(nextPreset, nextSettings) {
          view.set(nextPreset, nextSettings);
          reconcile(view);
          schedule();
        },
        enable(value) {
          view.enabled = value;
          reconcile(view);
          schedule();
        },
        reset: () => view.reset(),
        destroy() {
          observer.unobserve(box);
          views.delete(box);
          view.release();
          schedule();
        },
      };
    },
    state: () => ({ playing, reduced: preference.matches }),
    toggle() {
      playing = !playing;
      stateChanged();
    },
    destroy() {
      disposed = true;
      observer.disconnect();
      document.removeEventListener("visibilitychange", stateChanged);
      preference.removeEventListener("change", stateChanged);
      for (const view of views.values()) view.release();
      views.clear();
      schedule();
    },
  };
}
