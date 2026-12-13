// Consumer typecheck of the ADR-0011 appearance leaf under every resolution
// and optional-property mode.
// Keep each @ts-expect-error case on the line after its directive: do not reformat.
import {
  type AppearanceSettings,
  type CameraLoader,
  createCameraLoader,
  createLoader,
  type Loader,
  type MotionConfig,
  type NormalizedMotionConfig,
  normalizeConfig,
} from "loadometry";

declare const element: HTMLElement;

export function appearance(): string | undefined {
  const settings: AppearanceSettings = { baseColor: "#3366cc" };
  const configs: MotionConfig[] = [
    { preset: "block", appearance: settings },
    { preset: "orbit", appearance: { baseColor: "#3366CC" }, camera: { zoom: 0.5 } },
    { preset: "helix", appearance: {} },
    { preset: "crystal", appearance: undefined },
    { preset: "wave", appearance: { baseColor: undefined } },
    { preset: "particle" },
  ];
  const loader: Loader = createLoader({ container: element, config: configs[0] as MotionConfig });
  loader.configure({ preset: "block", appearance: { baseColor: "#000000" } });
  loader.configure({ preset: "block" });
  const camera: CameraLoader = createCameraLoader({ container: element, config: configs[1] as MotionConfig });
  camera.configure({ preset: "orbit", appearance: { baseColor: "#FFFFFF" } });
  const normalized: NormalizedMotionConfig = normalizeConfig(configs[2]);
  const exported: MotionConfig = normalized;
  void exported;
  const color: string | undefined = camera.getConfig().appearance?.baseColor;
  loader.destroy();
  camera.destroy();
  return color ?? normalized.appearance?.baseColor;
}

// @ts-expect-error baseColor is a string.
export const numeric: AppearanceSettings = { baseColor: 0xffffff };
// @ts-expect-error appearance has no other settings.
export const opacity: AppearanceSettings = { baseColor: "#FFFFFF", opacity: 0.5 };
// @ts-expect-error null is not an appearance.
export const nullAppearance: MotionConfig = { preset: "orbit", appearance: null };
// @ts-expect-error material overrides remain unsupported.
export const material: MotionConfig = { preset: "orbit", appearance: {}, material: {} };
// @ts-expect-error a normalized base color is always present when appearance is.
export const emptyNormalized: NonNullable<NormalizedMotionConfig["appearance"]> = {};
