import { freeze } from "./intrinsics.js";

/**
 * S-1 (ADR-0009): the surfaces write inline declarations through the captured
 * CSSOM on detached nodes, with the cascade position of a style attribute,
 * and read them back before the first attachment. Each list reproduces the
 * former style attribute exactly; shorthands are written as longhands where
 * that keeps the effective style identical and the read-back unambiguous.
 */
type Declarations = readonly (readonly [string, string])[];

const list = (entries: [string, string][]): Declarations =>
  freeze(entries.map((entry) => freeze(entry)));

export const names = (declarations: Declarations): readonly string[] =>
  freeze(declarations.map((entry) => entry[0]));

/** Light-DOM mount of the Block and catalog surfaces. */
export const svgMountStyle = list([
  ["display", "block"],
  ["width", "100%"],
  ["height", "100%"],
  ["contain", "strict"],
  ["overflow", "hidden"],
  ["pointer-events", "none"],
]);

/** Shadow-tree SVG root of the Block and catalog surfaces. */
export const svgRootStyle = list([
  ["display", "block"],
  ["overflow", "hidden"],
  ["pointer-events", "none"],
]);

/** Light-DOM mount of the Orbit surface. */
export const orbitMountStyle = list([
  ["display", "block"],
  ["position", "relative"],
  ["width", "100%"],
  ["height", "100%"],
  ["contain", "strict"],
  ["overflow", "hidden"],
  ["pointer-events", "none"],
]);

/** Former `position:absolute;inset:0;overflow:hidden`. */
export const orbitLayerStyle = list([
  ["position", "absolute"],
  ["top", "0px"],
  ["right", "0px"],
  ["bottom", "0px"],
  ["left", "0px"],
  ["overflow", "hidden"],
]);

/** Static part of each Orbit disc; `background` is written as its two set longhands. */
export const orbitDiscStyle = list([
  ["position", "absolute"],
  ["top", "0px"],
  ["left", "0px"],
  ["border-radius", "50%"],
  ["background-color", "#8b5cf6"],
  [
    "background-image",
    "radial-gradient(circle at 34% 29%,#d8c9ff 0%,#a180ff 29%,#8b5cf6 49%,#5134a1 79%,#37216d 100%)",
  ],
]);

/** The two paint longhands of each Orbit disc. */
export const orbitPaintNames = freeze([
  "background-color",
  "background-image",
] as const);

/**
 * ADR-0011: owner-controlled constant gradient syntax for an explicit role
 * table. Center and stop locations match the default; the solid fallback is
 * the base (role 2). Only validated canonical `#RRGGBB` roles reach it.
 */
export const orbitPaint = (roles: readonly string[]): Declarations =>
  // Literal construction only: no prototype methods after bootstrap.
  freeze([
    freeze([orbitPaintNames[0], roles[2]] as const),
    freeze([
      orbitPaintNames[1],
      `radial-gradient(circle at 34% 29%,${roles[0]} 0%,${roles[1]} 29%,${roles[2]} 49%,${roles[3]} 79%,${roles[4]} 100%)`,
    ] as const),
  ]);

/** The default paint, exactly as `orbitDiscStyle` declares it. */
export const orbitDefaultPaint = list([
  [orbitDiscStyle[4][0], orbitDiscStyle[4][1]],
  [orbitDiscStyle[5][0], orbitDiscStyle[5][1]],
]);

/** Per-frame Orbit disc declarations, written after the final commit check. */
export const orbitDiscFrame = freeze(["width", "height", "transform"] as const);
