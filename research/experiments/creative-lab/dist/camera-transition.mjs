import { axisAngle, compose, ease, viewRotation } from "./camera.mjs";

export const FORMAT = "loadometry.creative-lab.camera-transition.v1";
const RAD = Math.PI / 180;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const normalize = q => {
  const length = Math.hypot(...q);
  return q.map(component => component / length);
};

export function orientation({ yaw, pitch, roll }) {
  // D2 uses active Rz(roll) Rx(pitch) Ry(yaw) with column vectors.
  const turn = (axis, angle) => Math.abs(angle) === 360 ? [0, 0, 0, 1] : axisAngle(axis, angle * RAD);
  return normalize(compose(compose(turn([0, 0, 1], roll), turn([1, 0, 0], pitch)), turn([0, 1, 0], yaw)));
}

export function slerp(start, target, u) {
  if (u === 0) return start;
  if (u === 1) return target;
  const dot = start.reduce((sum, component, i) => sum + component * target[i], 0);
  const aligned = dot < 0 ? target.map(component => -component) : target;
  const cosine = clamp(Math.abs(dot), 0, 1);
  // Close orientations use normalized linear interpolation to avoid dividing by a tiny sine.
  if (cosine > 0.9995)
    return normalize(start.map((component, i) => component + (aligned[i] - component) * u));
  const angle = Math.acos(cosine);
  const divisor = Math.sin(angle);
  const a = Math.sin((1 - u) * angle) / divisor;
  const b = Math.sin(u * angle) / divisor;
  return normalize(start.map((component, i) => a * component + b * aligned[i]));
}

export function transitionSampler(settings) {
  const from = orientation(settings.start.orientation);
  const to = orientation(settings.target.orientation);
  const startZoom = settings.start.zoom;
  const endZoom = settings.target.zoom;
  return elapsed => {
    const progress = clamp(elapsed / settings.durationMs, 0, 1);
    const u = progress === 0 || progress === 1 ? progress : ease(progress, settings.easing);
    const quaternion = slerp(from, to, u);
    const zoom = u === 0 ? startZoom : u === 1 ? endZoom :
      clamp(startZoom + (endZoom - startZoom) * u, Math.min(startZoom, endZoom), Math.max(startZoom, endZoom));
    return { progress, u, quaternion, zoom, view: viewRotation(quaternion) };
  };
}

export function displayAngles([x, y, z, w]) {
  const sine = clamp(2 * (y*z + x*w), -1, 1);
  const cosine = Math.hypot(2 * (x*z - y*w), 1 - 2 * (x*x + y*y));
  // At gimbal lock, yaw is indeterminate. Show an equivalent orientation with yaw zero.
  const singular = cosine < 1e-8;
  return {
    yaw: singular ? 0 : Math.atan2(2 * (y*w - x*z), 1 - 2 * (x*x + y*y)) / RAD,
    pitch: Math.atan2(sine, cosine) / RAD,
    roll: (singular ? Math.atan2(2 * (x*y + z*w), 1 - 2 * (y*y + z*z)) :
      Math.atan2(2 * (z*w - x*y), 1 - 2 * (x*x + z*z))) / RAD,
  };
}
