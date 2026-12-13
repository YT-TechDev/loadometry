import { takeRoles } from "./appearance.js";
import { type Enrollment, enrolled } from "./browser-native.js";
import type { Surface } from "./host.js";
import { names, svgMountStyle, svgRootStyle } from "./surface-style.js";
import { svgFaceCount, usableSvgExtent } from "./svg-geometry.js";

const mint = ["#168b85", "#55c7ad", "#236375"] as const;
const violet = ["#777bdc", "#aaa1ff", "#504f9d"] as const;
const NativeError = Error;
const freeze = Object.freeze;
const create = Object.create;
const parse = JSON.parse;
const isArray = Array.isArray;
const minimum = Math.min;
const float32 = Math.fround;

class RetainedMountError extends NativeError {
  constructor(readonly outstandingMount: HTMLElement) {
    super("SVG withdrawn; a focused, foreign or contaminated mount remains");
  }
}

function decode(staging: string) {
  // The largest payload contains 192 finite binary32 coordinates.
  if (staging.length > 8192) throw new Error("Oversized SVG staging");
  const data: unknown = parse(staging);
  // ADR-0011: an explicit role table replaces only the face fills.
  const roles = isArray(data) ? takeRoles(data, 3) : undefined;
  if (!isArray(data) || (data.length !== 6 && data.length !== 27))
    throw new NativeError("Unexpected SVG staging shape");
  const width: unknown = data[0];
  const height: unknown = data[1];
  const theme: unknown = data[2];
  if (
    typeof width !== "number" ||
    typeof height !== "number" ||
    !usableSvgExtent(width) ||
    !usableSvgExtent(height) ||
    (theme !== "" && theme !== "violet")
  )
    throw new NativeError("Invalid SVG context");
  const bounds = [
    minimum(width, float32(width)),
    minimum(height, float32(height)),
  ];
  const paths: Record<number, string> = create(null);
  for (let index = 0; index < svgFaceCount; index++) {
    if (index + 3 >= data.length) {
      paths[index] = "";
      continue;
    }
    const face: unknown = data[index + 3];
    if (!isArray(face) || face.length !== 8)
      throw new NativeError("Invalid SVG face");
    for (let axis = 0; axis < face.length; axis++) {
      const value: unknown = face[axis];
      if (
        typeof value !== "number" ||
        !(value >= 0 && value <= bounds[axis & 1]) ||
        value !== float32(value)
      )
        throw new NativeError("Invalid or out-of-bounds SVG face");
    }
    paths[index] =
      `M${face[0]} ${face[1]}L${face[2]} ${face[3]}L${face[4]} ${face[5]}L${face[6]} ${face[7]}Z`;
  }
  return {
    staging,
    viewBox: `0 0 ${width} ${height}`,
    palette: roles ?? (theme === "violet" ? violet : mint),
    paths,
  };
}

function allocate(dom: ReturnType<typeof enrolled>) {
  // Every node remains detached on any acquisition failure. No consumer nodes,
  // custom elements, URL-valued attributes, stylesheets, or event handlers.
  const mount = dom.element();
  dom.attr(mount, "data-loadometry-svg", "");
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
    throw new NativeError("SVG surface styles were not established");
  const paths: Record<number, Element> = create(null);
  for (let index = 0; index < svgFaceCount; index++) {
    const path = dom.svg("path");
    dom.attr(path, "fill", mint[index % 3]);
    dom.append(svg, path);
    paths[index] = path;
  }
  return {
    mount,
    shadow,
    svg,
    paths,
    attached: false,
    viewBox: "",
    palette: mint as readonly string[],
  };
}

export function svgSurface(enrollment: Enrollment, slot: HTMLElement): Surface {
  const dom = enrolled(enrollment);
  dom.assertSlot(slot);
  const document = dom.ownerDocument(slot);
  let drawing: ReturnType<typeof allocate> | undefined = allocate(dom);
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
    pending = undefined;
    if (!drawing) return;
    const { mount, shadow, svg } = drawing;
    // Remove the exclusively owned visual first, even if the shell was moved.
    if (dom.parent(svg) === shadow) dom.remove(shadow, svg);
    drawing.attached = false;
    const parent = dom.parent(mount);
    if (!parent) return;
    if (
      dom.ownerDocument(mount) !== document ||
      dom.first(mount) !== null ||
      dom.focused(mount)
    )
      throw new RetainedMountError(mount);
    dom.remove(parent, mount);
  };

  const surface: Surface = {
    intact,
    stage(staging) {
      pending = undefined;
      pending = decode(staging);
      return discard;
    },
    publish(staging) {
      const data = pending;
      pending = undefined;
      if (!data || data.staging !== staging || !drawing || !intact())
        throw new NativeError(
          "SVG publication lacks prepared data or ownership",
        );
      const { mount, shadow, svg, paths } = drawing;
      try {
        // Only captured native writes on inert, exclusively owned nodes.
        if (drawing.viewBox !== data.viewBox)
          dom.attr(svg, "viewBox", data.viewBox);
        // Explicit role tables are decoded per frame: compare their values.
        const repaint =
          drawing.palette !== data.palette &&
          (drawing.palette[0] !== data.palette[0] ||
            drawing.palette[1] !== data.palette[1] ||
            drawing.palette[2] !== data.palette[2]);
        for (let index = 0; index < svgFaceCount; index++) {
          if (repaint) dom.attr(paths[index], "fill", data.palette[index % 3]);
          dom.attr(paths[index], "d", data.paths[index]);
        }
        if (!drawing.attached) {
          dom.append(shadow, svg);
          dom.append(slot, mount);
          drawing.attached = true;
        }
        drawing.viewBox = data.viewBox;
        drawing.palette = data.palette;
      } catch (cause) {
        // Host retirement follows only after the native visual is withdrawn.
        // The Host makes its own detach attempt and attributes any cleanup error.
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
      // Detachment is a distinct, earlier Host operation. No DOM writes here.
      pending = undefined;
      drawing = undefined;
    },
  };
  return freeze(surface);
}
