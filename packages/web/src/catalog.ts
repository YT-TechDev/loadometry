import type { NormalizedConfig } from "./config.js";
import type { Sample } from "./evaluator.js";
import type { Context, FrameResult } from "./host.js";
import { push } from "./intrinsics.js";
import type { OrbitView } from "./orbit.js";
import { usableSvgExtent } from "./svg-geometry.js";
import type { ComposedSample } from "./track.js";

export type CatalogConfig = Exclude<
  NormalizedConfig,
  { preset: "block" | "orbit" }
>;

type Point = readonly [number, number];
export type Mark = Readonly<{
  index: number;
  center: readonly [number, number, number];
  radii: Point;
}>;
export type Facet = Readonly<{
  index: number;
  vertices: readonly [Point, Point, Point];
}>;
export type CatalogFrame = Readonly<{
  extent: number;
  marks: readonly Mark[];
  facets: readonly Facet[];
}>;

export type EvaluateCatalog = (
  config: CatalogConfig,
  sample: Extract<Sample, { kind: "direct" }> | ComposedSample,
  view: OrbitView,
) => FrameResult<CatalogFrame>;

export const crystalFaceCount = 12;
export const catalogExtentLimit = 64;
export const spatialInset = 0.9;
const NativeError = Error;
const isArray = Array.isArray;
const isInteger = Number.isInteger;
const abs = Math.abs;
const create = Object.create;

function validIdentity(index: number, count: number) {
  return isInteger(index) && index >= 0 && index < count;
}

function bounded(value: unknown, limit: number): value is number {
  return typeof value === "number" && abs(value) <= limit;
}

function ownPoint(point: Point, limit: number): Point {
  if (
    !isArray(point) ||
    point.length !== 2 ||
    !bounded(point[0], limit) ||
    !bounded(point[1], limit)
  )
    throw new NativeError("Catalog vertex escaped its envelope");
  return [point[0], point[1]];
}

/** Check binding integrity and copy the result before it leaves admission. */
export function ownCatalogFrame(
  frame: CatalogFrame,
  config: CatalogConfig,
): CatalogFrame {
  const { extent, marks, facets } = frame;
  if (
    typeof extent !== "number" ||
    !(extent > 0 && extent <= catalogExtentLimit) ||
    !isArray(marks) ||
    !isArray(facets)
  )
    throw new NativeError("Invalid catalog frame");

  const limit = extent * (1 + 2 ** -44);
  const ownedMarks: Mark[] = [];
  const ownedFacets: Facet[] = [];
  if (config.preset === "crystal") {
    if (
      marks.length !== 0 ||
      facets.length < 1 ||
      facets.length > crystalFaceCount
    )
      throw new NativeError("Incorrect Crystal facet count");
    let previous = -1;
    for (let i = 0; i < facets.length; i++) {
      const { index, vertices } = facets[i];
      if (
        !validIdentity(index, crystalFaceCount) ||
        index <= previous ||
        !isArray(vertices) ||
        vertices.length !== 3
      )
        throw new NativeError("Invalid Crystal facet identity or shape");
      push(ownedFacets, {
        index,
        vertices: [
          ownPoint(vertices[0], limit),
          ownPoint(vertices[1], limit),
          ownPoint(vertices[2], limit),
        ],
      });
      previous = index;
    }
  } else {
    const { count } = config.object;
    if (facets.length !== 0 || marks.length !== count)
      throw new NativeError("Incorrect catalog mark count");
    const seen: Record<number, true> = create(null);
    let previousDepth = -Infinity;
    let previousIndex = -1;
    for (let i = 0; i < count; i++) {
      const { index, center, radii } = marks[i];
      if (
        !validIdentity(index, count) ||
        seen[index] ||
        !isArray(center) ||
        center.length !== 3 ||
        !isArray(radii) ||
        radii.length !== 2
      )
        throw new NativeError("Invalid catalog mark identity or shape");
      const x: unknown = center[0];
      const y: unknown = center[1];
      const z: unknown = center[2];
      const rx: unknown = radii[0];
      const ry: unknown = radii[1];
      if (
        !bounded(x, limit) ||
        !bounded(y, limit) ||
        !bounded(z, limit) ||
        !bounded(rx, limit) ||
        !bounded(ry, limit) ||
        !(rx > 0 && ry > 0 && abs(x) + rx <= limit && abs(y) + ry <= limit) ||
        z < previousDepth ||
        (z === previousDepth && index <= previousIndex)
      )
        throw new NativeError("Catalog mark escaped its envelope or order");
      push(ownedMarks, { index, center: [x, y, z], radii: [rx, ry] });
      seen[index] = true;
      previousDepth = z;
      previousIndex = index;
    }
  }
  return { extent, marks: ownedMarks, facets: ownedFacets };
}

/** A centered square viewBox meets the content box uniformly at the D2 inset. */
export function prepareCatalog(
  frame: CatalogFrame,
  zoom: number,
  { width, height }: Context,
): string {
  if (!usableSvgExtent(width) || !usableSvgExtent(height))
    throw new NativeError("Unusable catalog content extent");
  const half = frame.extent / (spatialInset * zoom);
  let staging = `[${half}`;
  for (let i = 0; i < frame.marks.length; i++) {
    const { index, center, radii } = frame.marks[i];
    staging += `,[${index},${center[0]},${-center[1]},${radii[0]},${radii[1]}]`;
  }
  for (let i = 0; i < frame.facets.length; i++) {
    const { index, vertices: v } = frame.facets[i];
    staging += `,[${index},${v[0][0]},${-v[0][1]},${v[1][0]},${-v[1][1]},${v[2][0]},${-v[2][1]}]`;
  }
  return `${staging}]`;
}
