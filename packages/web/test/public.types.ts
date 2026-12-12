import type * as Declared from "../src/public/declarations.js";
import type * as Implemented from "../src/public/index.js";

// Compiled by the normal Web typecheck. The implementation of the public
// entry must match the adopted declarations exactly (API report check).
type Equal<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2
    ? true
    : false;
type Assert<T extends true> = T;

export type PublicEntryConformance = [
  Assert<
    Equal<
      keyof typeof Implemented,
      "createLoader" | "createCameraLoader" | "normalizeConfig" | "LoaderError"
    >
  >,
  Assert<Equal<typeof Implemented.createLoader, typeof Declared.createLoader>>,
  Assert<
    Equal<
      typeof Implemented.createCameraLoader,
      typeof Declared.createCameraLoader
    >
  >,
  Assert<Equal<Implemented.CameraLoader, Declared.CameraLoader>>,
  Assert<Equal<Implemented.CameraTransition, Declared.CameraTransition>>,
  Assert<
    Equal<typeof Implemented.normalizeConfig, typeof Declared.normalizeConfig>
  >,
  Assert<Equal<Implemented.LoaderError, Declared.LoaderError>>,
  Assert<
    Equal<
      ConstructorParameters<typeof Implemented.LoaderError>,
      ConstructorParameters<typeof Declared.LoaderError>
    >
  >,
  Assert<Equal<Implemented.LoaderOptions, Declared.LoaderOptions>>,
  Assert<Equal<Implemented.MotionConfig, Declared.MotionConfig>>,
];
