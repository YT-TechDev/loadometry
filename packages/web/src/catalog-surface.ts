import { takeRoles } from "./appearance.js";
import { type Enrollment, enrolled } from "./browser-native.js";
import {
  type CatalogConfig,
  catalogExtentLimit,
  crystalFaceCount,
  spatialInset,
} from "./catalog.js";
import type { Surface } from "./host.js";
import { freeze } from "./intrinsics.js";
import { names, svgMountStyle, svgRootStyle } from "./surface-style.js";

const palettes = {
  helix: ["#a13268", "#c94b7e", "#e46a97", "#f28aab"],
  crystal: ["#095793", "#238ac7", "#57bfe7", "#1278b1", "#8fd9f0", "#3d9cd1"],
  wave: ["#bb680e", "#d38713", "#efa924", "#e29a1d"],
  particle: ["#47761c", "#638f20", "#9ab338", "#7ca127"],
} as const;

const NativeError = Error;
const create = Object.create;
const parse = JSON.parse;
const isArray = Array.isArray;
const isInteger = Number.isInteger;
const abs = Math.abs;
const floor = Math.floor;
const viewBoxHalfLimit = catalogExtentLimit / (spatialInset * 0.25);

function decode(
  staging: string,
  capacity: number,
  crystal: boolean,
  roles: number,
) {
  if (staging.length > 8192) throw new NativeError("Oversized catalog staging");
  const data: unknown = parse(staging);
  // ADR-0011: an explicit role table replaces only the primitive fills.
  const palette = isArray(data) ? takeRoles(data, roles) : undefined;
  if (
    !isArray(data) ||
    (crystal
      ? data.length < 2 || data.length > 1 + capacity
      : data.length !== 1 + capacity)
  )
    throw new NativeError("Unexpected catalog staging shape");
  const half: unknown = data[0];
  if (typeof half !== "number" || !(half > 0 && half <= viewBoxHalfLimit))
    throw new NativeError("Unusable catalog viewBox");

  const primitives: Record<number, readonly number[]> = create(null);
  for (let index = 1; index < data.length; index++) {
    const record: unknown = data[index];
    if (!isArray(record) || record.length !== (crystal ? 7 : 5))
      throw new NativeError("Invalid catalog primitive shape");
    const identity: unknown = record[0];
    if (
      typeof identity !== "number" ||
      !isInteger(identity) ||
      identity < 0 ||
      identity >= capacity
    )
      throw new NativeError("Invalid catalog primitive identity");
    for (let axis = 1; axis < record.length; axis++) {
      const value: unknown = record[axis];
      if (typeof value !== "number" || !(abs(value) <= half))
        throw new NativeError("Catalog primitive escaped the viewBox");
    }
    if (!crystal) {
      const rx: number = record[3];
      const ry: number = record[4];
      if (
        !(
          rx > 0 &&
          ry > 0 &&
          abs(record[1]) + rx <= half &&
          abs(record[2]) + ry <= half
        )
      )
        throw new NativeError("Catalog mark escaped the viewBox");
    }
    primitives[index - 1] = record;
  }
  return {
    staging,
    viewBox: `${-half} ${-half} ${2 * half} ${2 * half}`,
    length: data.length - 1,
    primitives,
    palette,
  };
}

function allocate(
  dom: ReturnType<typeof enrolled>,
  preset: CatalogConfig["preset"],
  capacity: number,
) {
  const mount = dom.element();
  dom.attr(mount, "data-loadometry-catalog", preset);
  dom.attr(mount, "aria-hidden", "true");
  dom.attr(mount, "inert", "");
  dom.style(mount, svgMountStyle);
  const shadow = dom.shadow(mount);
  const svg = dom.svg("svg");
  dom.attr(svg, "width", "100%");
  dom.attr(svg, "height", "100%");
  dom.attr(svg, "focusable", "false");
  dom.style(svg, svgRootStyle);
  // S-1: refuse a surface whose detached declarations were not established.
  if (
    !dom.styled(mount, names(svgMountStyle)) ||
    !dom.styled(svg, names(svgRootStyle))
  )
    throw new NativeError("Catalog surface styles were not established");
  const nodes: Record<number, Element> = create(null);
  for (let index = 0; index < capacity; index++) {
    const node = dom.svg(preset === "crystal" ? "path" : "ellipse");
    dom.append(svg, node);
    nodes[index] = node;
  }
  return { mount, shadow, svg, nodes, attached: false, viewBox: "" };
}

export function catalogSurface(
  enrollment: Enrollment,
  slot: HTMLElement,
  config: CatalogConfig,
): Surface {
  const { preset } = config;
  const crystal = preset === "crystal";
  const capacity = crystal ? crystalFaceCount : config.object.count;
  const palette = palettes[preset];
  const dom = enrolled(enrollment);
  dom.assertSlot(slot);
  const document = dom.ownerDocument(slot);
  let drawing: ReturnType<typeof allocate> | undefined = allocate(
    dom,
    preset,
    capacity,
  );
  let pending: ReturnType<typeof decode> | undefined;
  let withdrawalFailure: unknown;

  const discard = () => {
    pending = undefined;
  };
  const intact = () =>
    drawing !== undefined &&
    dom.slotIntact(slot) &&
    dom.first(drawing.mount) === null &&
    !dom.focused(drawing.mount) &&
    dom.parent(drawing.mount) === (drawing.attached ? slot : null) &&
    dom.parent(drawing.svg) === (drawing.attached ? drawing.shadow : null);

  const withdraw = () => {
    discard();
    if (!drawing) return;
    const { mount, shadow, svg } = drawing;
    if (dom.parent(svg) === shadow) dom.remove(shadow, svg);
    drawing.attached = false;
    const parent = dom.parent(mount);
    if (!parent) return;
    if (
      dom.ownerDocument(mount) !== document ||
      dom.first(mount) !== null ||
      dom.focused(mount)
    )
      throw new NativeError(
        "Catalog withdrawn; a focused, foreign or contaminated mount remains",
      );
    dom.remove(parent, mount);
  };

  const surface: Surface = {
    intact,
    stage(staging) {
      discard();
      pending = decode(staging, capacity, crystal, palette.length);
      return discard;
    },
    publish(staging) {
      const data = pending;
      discard();
      if (!data || data.staging !== staging || !drawing || !intact())
        throw new NativeError(
          "Catalog publication lacks prepared data or ownership",
        );
      const { mount, shadow, svg, nodes } = drawing;
      const { length, primitives, viewBox } = data;
      const fills = data.palette ?? palette;
      try {
        if (drawing.viewBox !== viewBox) dom.attr(svg, "viewBox", viewBox);
        for (let i = 0; i < length; i++) {
          const node = nodes[i];
          const p = primitives[i];
          const tone =
            preset === "helix"
              ? floor((palette.length * p[0]) / capacity)
              : p[0] % palette.length;
          dom.attr(node, "fill", fills[tone]);
          if (crystal) {
            dom.attr(
              node,
              "d",
              `M${p[1]} ${p[2]}L${p[3]} ${p[4]}L${p[5]} ${p[6]}Z`,
            );
          } else {
            dom.attr(node, "cx", `${p[1]}`);
            dom.attr(node, "cy", `${p[2]}`);
            dom.attr(node, "rx", `${p[3]}`);
            dom.attr(node, "ry", `${p[4]}`);
          }
        }
        for (let i = length; i < capacity; i++) dom.attr(nodes[i], "d", "");
        if (!drawing.attached) {
          dom.append(shadow, svg);
          dom.append(slot, mount);
          drawing.attached = true;
        }
        drawing.viewBox = viewBox;
      } catch (cause) {
        try {
          withdraw();
        } catch (error) {
          withdrawalFailure = error;
        }
        throw cause;
      }
    },
    detach() {
      withdraw();
      if (withdrawalFailure !== undefined) throw withdrawalFailure;
    },
    release() {
      discard();
      drawing = undefined;
    },
  };
  return freeze(surface);
}
