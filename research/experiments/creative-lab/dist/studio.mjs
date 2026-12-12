import { Timeline } from "./camera.mjs";
import { createSpatialRenderer } from "./spatial-renderer.mjs";
import { createDepthCanvas } from "./depth-canvas.mjs";

export function createStudio(onState, onError) {
  const sets = new Set();
  const views = new Map();
  const media = matchMedia("(prefers-reduced-motion: reduce)");
  let renderer;
  let error;
  let backend = "Initializing renderer";
  let playing = true;
  let frameId = null;
  let previous;
  let lastReadout = -Infinity;
  let disposed = false;
  const allowed = () => !media.matches && !document.hidden && !error;
  const work = set => (playing && dynamic(set)) || set.transition?.active();
  const engaged = set => [...set.views].some(view => view.visible && view.width > 0 && view.height > 0);
  const dynamic = set => set.config.object.enabled ||
    (set.config.cameraMotion.preset !== "fixed" && set.config.cameraMotion.range > 0);

  function failure(message) {
    error = message;
    onError(message);
    schedule();
  }
  function init() {
    if (renderer || error) return renderer;
    const switchToCanvas = () => {
      renderer?.destroy();
      renderer = createDepthCanvas();
      backend = "Canvas · software depth";
      onState();
    };
    try {
      renderer = createSpatialRenderer(switchToCanvas);
      backend = "WebGL 2";
      onState();
    } catch {
      try { switchToCanvas(); }
      catch { failure("The experimental preview requires WebGL 2 or Canvas 2D."); }
    }
    return renderer;
  }
  function paint(set) {
    if (disposed || document.hidden || error || !engaged(set)) return;
    const engine = init();
    if (!engine) return;
    const cache = new Map();
    for (const view of set.views) {
      if (!view.visible || !view.width || !view.height) continue;
      view.target ??= engine.canvasFor(view.node);
      engine.paint(view.target, view.width, view.height, set.config, set.timeline, cache, view.cameraOverride?.());
    }
  }
  const needsWork = () => [...sets].some(set => engaged(set) && work(set));
  function schedule() {
    if (!disposed && allowed() && needsWork()) {
      if (frameId === null) frameId = requestAnimationFrame(step);
    } else {
      if (frameId !== null) cancelAnimationFrame(frameId);
      frameId = null;
      previous = undefined;
    }
  }
  function step(now) {
    frameId = null;
    if (disposed || !allowed()) return;
    const elapsed = previous === undefined ? 0 : Math.min(now - previous, 70) / 1000;
    previous = now;
    for (const set of sets) {
      if (!engaged(set) || !work(set)) continue;
      if (playing && dynamic(set)) set.timeline.tick(elapsed, set.config);
      set.transition?.advance(now);
      paint(set);
    }
    if (now - lastReadout > 150) {
      lastReadout = now;
      onState();
    }
    schedule();
  }
  function stateChange() {
    if (!document.hidden && (!allowed() || !playing)) for (const set of sets) paint(set);
    schedule();
    onState();
  }
  const visibility = new IntersectionObserver(entries => {
    const changed = new Set();
    for (const entry of entries) {
      const view = views.get(entry.target);
      if (!view) continue;
      view.visible = entry.isIntersecting && entry.intersectionRect.width > 0 && entry.intersectionRect.height > 0;
      if (view.visible) changed.add(view.set);
    }
    for (const set of changed) paint(set);
    schedule();
  });
  const sizes = new ResizeObserver(entries => {
    const changed = new Set();
    for (const entry of entries) {
      const view = views.get(entry.target);
      if (!view) continue;
      view.width = entry.contentRect.width;
      view.height = entry.contentRect.height;
      if (view.visible) changed.add(view.set);
    }
    for (const set of changed) paint(set);
    schedule();
  });
  media.addEventListener("change", stateChange);
  document.addEventListener("visibilitychange", stateChange);
  return {
    make(config, transition) {
      const set = { config, transition, timeline: new Timeline(config), views: new Set() };
      sets.add(set);
      return {
        get timeline() { return set.timeline; },
        setConfig(value) { set.config = value; },
        attach(node, cameraOverride) {
          const view = { node, set, cameraOverride, visible: false, width: 0, height: 0 };
          views.set(node, view);
          set.views.add(view);
          visibility.observe(node);
          sizes.observe(node);
        },
        refresh() { paint(set); schedule(); onState(); },
        destroy() {
          for (const view of set.views) {
            visibility.unobserve(view.node);
            sizes.unobserve(view.node);
            views.delete(view.node);
            view.target?.canvas.remove();
          }
          set.views.clear();
          sets.delete(set);
          schedule();
        },
      };
    },
    state: () => ({ playing, reduced: media.matches, backend }),
    toggle() { playing = !playing; stateChange(); },
    destroy() {
      disposed = true;
      schedule();
      visibility.disconnect();
      sizes.disconnect();
      media.removeEventListener("change", stateChange);
      document.removeEventListener("visibilitychange", stateChange);
      renderer?.destroy();
      views.clear();
      sets.clear();
    },
  };
}
