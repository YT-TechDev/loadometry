import type { LoaderOptions, loaderFactory } from "../src/loader.js";

// Compiled by the normal Web typecheck. These calls are never executed.
export function checkConfigTypes(
  createLoader: ReturnType<typeof loaderFactory>,
  container: HTMLElement,
): void {
  const block = createLoader({
    container,
    config: { preset: "block", object: { halfEdge: 0.5, easing: "linear" } },
  });
  const orbit = createLoader({
    container,
    config: { preset: "orbit", object: { count: 8, radius: 1.5, size: 0.25 } },
  });
  createLoader({ container, config: { preset: "orbit" } });
  createLoader({ container, config: block.getConfig() });
  createLoader({ container, config: orbit.getConfig() });

  createLoader({
    container,
    config: {
      preset: "orbit",
      playback: { direction: "reverse", speed: 1.2 },
      object: { easing: "easeInOutCubic", phase: 0.5 },
      camera: { motion: { type: "orbit", axis: [0, 1, 0], angleDeg: 45 } },
    },
  });

  const explicitUndefined = { preset: "orbit", object: undefined } as const;
  // @ts-expect-error An optional object must be omitted or contain settings.
  createLoader({ container, config: explicitUndefined });
  const nestedUndefined = {
    preset: "block",
    object: { gap: undefined },
  } as const;
  // @ts-expect-error Optional numeric settings also require omission.
  createLoader({ container, config: nestedUndefined });

  const mixedOrbit = {
    preset: "orbit",
    object: { radius: 1.5, halfEdge: 0.5 },
  } as const;
  // @ts-expect-error A stored Orbit config still excludes Block geometry.
  createLoader({ container, config: mixedOrbit });
  const mixedBlock = {
    preset: "block",
    object: { halfEdge: 0.5, radius: 1.5 },
  } as const;
  // @ts-expect-error A stored Block config still excludes Orbit geometry.
  createLoader({ container, config: mixedBlock });

  const undefinedForeignField = {
    preset: "orbit",
    object: { radius: 1.5, halfEdge: undefined },
  } as const;
  const invalidOptions = { container, config: undefinedForeignField };
  // @ts-expect-error An optional never field also excludes explicit undefined.
  const options: LoaderOptions = invalidOptions;
  void options;

  const cameraForBlock = {
    preset: "block",
    camera: { motion: { type: "fixed" } },
  } as const;
  // @ts-expect-error The Block profile excludes explicit camera settings.
  createLoader({ container, config: cameraForBlock });

  const fixedTrack = {
    preset: "orbit",
    camera: { motion: { type: "fixed", rate: 1 } },
  } as const;
  // @ts-expect-error Fixed camera motion has no track, even from a variable.
  createLoader({ container, config: fixedTrack });

  const missingOrbitAxis = {
    preset: "orbit",
    camera: { motion: { type: "orbit" } },
  } as const;
  // @ts-expect-error Custom camera orbit requires a three-component axis.
  createLoader({ container, config: missingOrbitAxis });
}
