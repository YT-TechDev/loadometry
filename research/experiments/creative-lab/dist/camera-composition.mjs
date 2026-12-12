import { compose, normalized, periodicOrientation, trackPhaseAt, viewRotation, wrap } from "./camera.mjs";
import { transitionSampler } from "./camera-transition.mjs";

export const FORMAT = "loadometry.creative-lab.camera-composition.v1";

export function orientationDifference(a, b) {
  const dot = a.reduce((sum, component, i) => sum + component * b[i], 0);
  return 2 * Math.acos(Math.min(1, Math.max(0, Math.abs(dot)))) * 180 / Math.PI;
}

export function compositionSampler(settings) {
  const { object, periodic, transition } = settings;
  const sampleTransition = transitionSampler(transition);
  const target = sampleTransition(transition.durationMs);
  return (timeMs, transitionStart, reduced = false) => {
    const seconds = reduced ? 0 : timeMs / 1000;
    const objectPhase = object.enabled ? trackPhaseAt(object, seconds) : wrap(object.phase);
    const periodicPhase = periodic.preset === "fixed" ? wrap(periodic.phase) : trackPhaseAt(periodic, seconds);
    const motion = periodicOrientation(periodic, periodicPhase);
    const elapsed = transitionStart === undefined ? 0 : timeMs - transitionStart;
    const base = reduced || elapsed >= transition.durationMs ? target : sampleTransition(elapsed);
    const world = normalized(compose(motion, base.quaternion));
    const local = normalized(compose(base.quaternion, motion));
    return {
      objectPhase, periodicPhase, zoom: base.zoom, progress: base.progress,
      base: base.quaternion, world, local, difference: orientationDifference(world, local),
      views: [viewRotation(world), viewRotation(local)],
    };
  };
}

// One logical time for both previews. Frames sample the current anchor directly.
export class CompositionClock {
  time = 0;
  anchor;
  read(now) { return this.time + (this.anchor === undefined ? 0 : Math.max(0, now - this.anchor)); }
  play(now) { this.anchor ??= now; }
  pause(now) { this.time = this.read(now); this.anchor = undefined; }
  seek(time) { this.time = time; this.anchor = undefined; }
}
