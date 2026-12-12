// Consumer typecheck of the ADR-0011 camera declarations under every
// resolution and optional-property mode.
// Keep each @ts-expect-error case on the line after its directive: do not reformat.
import {
  type CameraLoader,
  type CameraPose,
  type CameraTransition,
  createCameraLoader,
  createLoader,
  type Loader,
  type Orientation,
} from "loadometry";

declare const element: HTMLElement;

export function camera(): CameraPose | null {
  const loader: CameraLoader = createCameraLoader({ container: element, config: { preset: "orbit" } });
  const base: Loader = loader;
  base.show();
  const home = loader.getCameraPose();
  const q: Orientation = home.orientation;
  const accepted: boolean = loader.transitionCamera({ target: { orientation: q, zoom: home.zoom }, durationMs: 0 });
  void accepted;
  const command: CameraTransition = { target: home, durationMs: 600, easing: "easeInOutSine" };
  loader.transitionCamera(command);
  loader.transitionCamera({ target: home, durationMs: 0, easing: undefined });
  const held: CameraPose | null = loader.holdCamera();
  loader.destroy();
  return held;
}

export const legacy = createLoader({ container: element, config: { preset: "orbit" } });
// @ts-expect-error createLoader handles have no camera commands.
legacy.transitionCamera({ target: { orientation: [0, 0, 0, 1], zoom: 1 }, durationMs: 0 });
// @ts-expect-error Orientation has four components.
export const three: Orientation = [0, 0, 1];
// @ts-expect-error durationMs is required.
export const noDuration: CameraTransition = { target: { orientation: [0, 0, 0, 1], zoom: 1 } };
// @ts-expect-error easing must be an Easing.
export const badEasing: CameraTransition = { target: { orientation: [0, 0, 0, 1], zoom: 1 }, durationMs: 0, easing: "bounce" };
// @ts-expect-error zoom is required.
export const noZoom: CameraPose = { orientation: [0, 0, 0, 1] };
// @ts-expect-error returned poses are readonly.
createCameraLoader({ container: element, config: { preset: "orbit" } }).getCameraPose().orientation[0] = 1;
