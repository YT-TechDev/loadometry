/** Accepted design reference under ADR-0011 only. Not a package entry or active declaration. */
import type {
  Easing, Loader as LegacyLoader, LoaderOptions as LegacyOptions, MotionConfig as LegacyConfig, NormalizedMotionConfig as LegacyNormalized,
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
export type MotionConfig = WithAppearance<LegacyConfig>;
export type NormalizedMotionConfig = WithNormalizedAppearance<LegacyNormalized>;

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
export interface LoaderOptions extends Omit<LegacyOptions, "config"> {
  readonly config: MotionConfig;
}
export interface Loader extends LegacyLoader {
  configure(config: MotionConfig): void;
  getConfig(): NormalizedMotionConfig;
}
export interface CameraLoader extends Loader {
  transitionCamera(command: CameraTransition): boolean;
  holdCamera(): CameraPose | null;
  getCameraPose(): CameraPose;
}
export declare function createLoader(options: LoaderOptions): Loader;
export declare function createCameraLoader(options: LoaderOptions): CameraLoader;
export declare function normalizeConfig(config: unknown): NormalizedMotionConfig;
