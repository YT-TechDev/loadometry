/** Proposed design overlay only. Not a package entry or active declaration. */
import type {
  Easing, Loader, LoaderOptions, MotionConfig, NormalizedMotionConfig,
} from "../../../packages/web/src/public/declarations.js";

export interface AppearanceSettings {
  /** ASCII #RRGGBB validated by normalizeConfig, uppercase after normalization. */
  readonly baseColor?: string | undefined;
}
type WithAppearance<T> = T extends unknown
  ? T & { readonly appearance?: AppearanceSettings | undefined }
  : never;
type WithNormalizedAppearance<T> = T extends unknown
  ? T & { readonly appearance?: { readonly baseColor: string } }
  : never;
export type ProposedMotionConfig = WithAppearance<MotionConfig>;
export type ProposedNormalizedConfig = WithNormalizedAppearance<NormalizedMotionConfig>;

export type Orientation = readonly [x: number, y: number, z: number, w: number];
export interface CameraPose {
  readonly orientation: Orientation;
  readonly zoom: number;
}
export interface CameraTransition {
  readonly target: CameraPose;
  readonly durationMs: number;
  readonly easing?: Easing | undefined;
}
export interface CameraLoader extends Loader {
  transitionCamera(command: CameraTransition): boolean;
  holdCamera(): CameraPose | null;
  getCameraPose(): CameraPose;
  configure(config: ProposedMotionConfig): void;
  getConfig(): ProposedNormalizedConfig;
}
export declare function createLoader(
  options: Omit<LoaderOptions, "config"> & { readonly config: ProposedMotionConfig }
): CameraLoader;
export declare function normalizeConfig(config: unknown): ProposedNormalizedConfig;
