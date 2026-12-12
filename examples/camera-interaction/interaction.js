// Application-owned camera interaction for a Loadometry camera loader
// (ADR-0011). The library supplies only camera commands; this module owns the
// input mapping. It has no dependencies, gestures, inertia or physics: a drag
// takes over with holdCamera(), each pointer move commands an immediate pose,
// a double click returns home with one finite transition, and detach()
// removes every listener synchronously.

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

/** Hamilton product of XYZW quaternions. */
function multiply([ax, ay, az, aw], [bx, by, bz, bw]) {
  return [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ];
}

/** A unit XYZW quaternion for `radians` about a unit axis. */
function rotation([x, y, z], radians) {
  const s = Math.sin(radians / 2);
  return [x * s, y * s, z * s, Math.cos(radians / 2)];
}

/**
 * Attaches drag, wheel and double-click handling to `element`.
 * @param {import("loadometry").CameraLoader} loader
 * @param {HTMLElement} element the loader's container, or a caller-owned overlay
 * @param {{ radiansPerPixel?: number, homeMs?: number }} [options]
 * @returns {() => void} detach: removes all listeners synchronously
 */
export function attachCameraInteraction(loader, element, options = {}) {
  const radiansPerPixel = options.radiansPerPixel ?? 0.01;
  const homeMs = options.homeMs ?? 600;
  // The configured pose before any command: the home of a double click.
  const home = loader.getCameraPose();
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  // Container loss destroys the loader, and a destroyed loader throws: check
  // before each command. Hidden or failed loaders answer false and null.
  const live = () => loader.getState().status !== "destroyed";
  const command = (transition) => live() && loader.transitionCamera(transition);
  let drag;

  const onPointerDown = (event) => {
    if (event.button !== 0 || !live()) return;
    // Takeover: hold once for the exact current pose (a running transition
    // stops at its current sample). A new pointer re-anchors the drag.
    const start = loader.holdCamera();
    if (!start) return;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, start };
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);
  };
  const onPointerMove = (event) => {
    if (event.pointerId !== drag?.id) return;
    const { start } = drag;
    const yaw = rotation([0, 1, 0], (event.clientX - drag.x) * radiansPerPixel);
    const pitch = rotation(
      [1, 0, 0],
      (event.clientY - drag.y) * radiansPerPixel,
    );
    // Yaw about the world vertical, pitch about the camera's own X axis.
    const orientation = multiply(yaw, multiply(start.orientation, pitch));
    // Immediate: durationMs 0 applies the pose at once (no animation). The
    // drag ends when the loader stops accepting commands.
    if (!command({ target: { orientation, zoom: start.zoom }, durationMs: 0 }))
      onPointerUp();
  };
  const onPointerUp = () => {
    drag = undefined;
    window.removeEventListener("pointermove", onPointerMove);
    window.removeEventListener("pointerup", onPointerUp);
    window.removeEventListener("pointercancel", onPointerUp);
  };
  const onWheel = (event) => {
    event.preventDefault();
    const pose = live() && loader.holdCamera();
    if (!pose) return;
    command({
      target: {
        orientation: pose.orientation,
        zoom: clamp(pose.zoom * Math.exp(-event.deltaY * 0.001), 0.25, 1),
      },
      durationMs: 0,
    });
  };
  const onDoubleClick = () => {
    // One finite transition. The library already snaps under a reduced or
    // unknown preference; the application opts out explicitly as well.
    command({
      target: home,
      durationMs: reduced.matches ? 0 : homeMs,
      easing: "easeInOutSine",
    });
  };

  element.addEventListener("pointerdown", onPointerDown);
  element.addEventListener("wheel", onWheel, { passive: false });
  element.addEventListener("dblclick", onDoubleClick);
  return () => {
    onPointerUp();
    element.removeEventListener("pointerdown", onPointerDown);
    element.removeEventListener("wheel", onWheel);
    element.removeEventListener("dblclick", onDoubleClick);
  };
}
