const TAU = 2 * Math.PI;
const RAD = Math.PI / 180;
export const wrap = value => ((value % 1) + 1) % 1;
const fold = value => 1 - Math.abs(1 - 2 * value);
const directionSign = value => value === "reverse" ? -1 : 1;
export const ease = (value, kind) => {
  if (kind === "sine") return (1 - Math.cos(Math.PI * value)) / 2;
  if (kind === "cubic") return value < 0.5 ? 4 * value ** 3 : 1 - (-2 * value + 2) ** 3 / 2;
  return value;
};

const X = [1, 0, 0];
const Y = [0, 1, 0];
const Z = [0, 0, 1];
const INCLINED = [-Math.SQRT1_2, Math.SQRT1_2, 0];
export const cameraPresets = {
  fixed: { label: "Fixed", axis: Y, direction: "forward", range: 0 },
  "orbit-left": { label: "Orbit Left", axis: Y, direction: "reverse", range: 360 },
  "orbit-right": { label: "Orbit Right", axis: Y, direction: "forward", range: 360 },
  "orbit-up": { label: "Orbit Up", axis: [-1, 0, 0], direction: "forward", range: 360 },
  "orbit-down": { label: "Orbit Down", axis: [-1, 0, 0], direction: "reverse", range: 360 },
  "diagonal-right": { label: "Diagonal Upper Right", axis: INCLINED, direction: "forward", range: 360 },
  "diagonal-left": { label: "Diagonal Upper Left", axis: INCLINED, direction: "reverse", range: 360 },
  swing: { label: "Swing", axis: Y, direction: "forward", range: 58, loop: "ping-pong", easing: "sine", duration: 3.2, phase: 0.25 },
  custom: { label: "Custom Axis", axis: [0.35, 0.89, 0.29], direction: "forward", range: 360 },
};

export function normalized(vector) {
  const length = Math.hypot(...vector);
  if (length < 1e-8 || !Number.isFinite(length)) throw new Error("The camera axis must be a finite, non-zero vector.");
  return vector.map(value => value / length);
}
export function cameraMotionDefaults(preset = "fixed") {
  const value = cameraPresets[preset];
  return {
    preset, axis: normalized(value.axis), direction: value.direction, range: value.range,
    duration: value.duration ?? 8, rate: 1, phase: value.phase ?? 0,
    easing: value.easing ?? "linear", loop: value.loop ?? "repeat",
  };
}

export function axisAngle(axis, angle) {
  const sine = Math.sin(angle / 2);
  return [axis[0] * sine, axis[1] * sine, axis[2] * sine, Math.cos(angle / 2)];
}

export function compose([x, y, z, w], [a, b, c, d]) {
  return [
    w * a + x * d + y * c - z * b,
    w * b - x * c + y * d + z * a,
    w * c + x * b - y * a + z * d,
    w * d - x * a - y * b - z * c,
  ];
}

export function viewRotation([x, y, z, w]) {
  // The camera-to-world rotation is orthonormal. Its transpose is the view rotation.
  return new Float32Array([
    1 - 2 * (y*y + z*z), 2 * (x*y - z*w), 2 * (x*z + y*w),
    2 * (x*y + z*w), 1 - 2 * (x*x + z*z), 2 * (y*z - x*w),
    2 * (x*z - y*w), 2 * (y*z + x*w), 1 - 2 * (x*x + y*y),
  ]);
}

export function periodicOrientation(motion, phase) {
  if (motion.preset === "fixed") return [0, 0, 0, 1];
  const oscillates = motion.loop === "ping-pong" || motion.range < 360 || motion.preset === "swing";
  const t = ease(oscillates ? fold(phase) : phase, motion.easing);
  const offset = oscillates && motion.range < 360 ? t - 0.5 : t;
  return axisAngle(motion.axis, motion.range * RAD * offset);
}

export function cameraView(camera, motion, phase) {
  // +X right, +Y up, +Z toward the resting camera. Positive yaw moves toward +X.
  const base = compose(compose(axisAngle(Y, camera.yaw * RAD), axisAngle(X, -camera.pitch * RAD)),
    axisAngle(Z, camera.roll * RAD));
  if (motion.preset === "fixed") return viewRotation(base);
  return viewRotation(compose(periodicOrientation(motion, phase), base));
}

export function objectSample(preset, motion, phase) {
  const directional = motion.loop === "ping-pong";
  const progress = ease(directional ? fold(phase) : phase, motion.easing);
  const gap = preset === "block" ? ease(fold(phase), motion.easing) : undefined;
  return { progress, gap };
}

function cycleSeconds(track) {
  return track.duration * (track.loop === "ping-pong" ? 2 : 1);
}

export function trackPhaseAt(track, seconds) {
  return wrap(track.phase + seconds * directionSign(track.direction) * track.rate / cycleSeconds(track));
}

export class Timeline {
  constructor(config) { this.reset(config); }

  shift(seconds, config) {
    this.seconds += seconds;
    if (config.object.enabled)
      this.object = wrap(this.object + seconds * directionSign(config.object.direction) * config.object.rate / cycleSeconds(config.object));
    if (config.cameraMotion.preset !== "fixed")
      this.camera = wrap(this.camera + seconds * directionSign(config.cameraMotion.direction) * config.cameraMotion.rate / cycleSeconds(config.cameraMotion));
  }

  tick(seconds, config) {
    this.shift(seconds * config.playback.speed * directionSign(config.playback.direction), config);
  }

  scrub(phase, config) {
    const shown = wrap(this.seconds / config.playback.span);
    this.shift((phase - shown) * config.playback.span, config);
  }

  reset(config) {
    this.object = wrap(config.object.phase);
    this.camera = wrap(config.cameraMotion.phase);
    this.seconds = 0;
    this.shift(config.playback.initial * config.playback.span, config);
  }
}

export const worldLight = (lighting, view) => {
  const azimuth = lighting.azimuth * RAD;
  const elevation = lighting.elevation * RAD;
  const light = [Math.cos(elevation) * Math.sin(azimuth), Math.sin(elevation), Math.cos(elevation) * Math.cos(azimuth)];
  return lighting.space === "camera" ? light : [
    view[0] * light[0] + view[3] * light[1] + view[6] * light[2],
    view[1] * light[0] + view[4] * light[1] + view[7] * light[2],
    view[2] * light[0] + view[5] * light[1] + view[8] * light[2],
  ];
};
