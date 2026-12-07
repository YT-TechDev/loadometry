import { native, unbind } from "./browser-native.js";
import type { Surface } from "./host.js";
import { svgFaceCount, usableSvgExtent } from "./svg-geometry.js";

const svgNamespace = "http://www.w3.org/2000/svg";
const mint = ["#168b85", "#55c7ad", "#236375"] as const;
const violet = ["#777bdc", "#aaa1ff", "#504f9d"] as const;
const descriptor = Object.getOwnPropertyDescriptor;

function getter(prototype: object, name: string): () => unknown {
  return native(
    descriptor(prototype, name)?.get,
    `get ${name}`,
  ) as () => unknown;
}

function domOperations(slot: HTMLElement) {
  const document = unbind(getter(Node.prototype, "ownerDocument"))(
    slot,
  ) as Document;
  const view = unbind(getter(Document.prototype, "defaultView"))(document) as
    | (Window & typeof globalThis)
    | null;
  if (!view) throw new Error("SVG slot has no browsing context");

  const node = view.Node.prototype;
  const element = view.Element.prototype;
  const documentPrototype = view.Document.prototype;
  const parent = unbind(getter(node, "parentNode"));
  const first = unbind(getter(node, "firstChild"));
  const ownerDocument = unbind(getter(node, "ownerDocument"));
  const isConnected = unbind(getter(node, "isConnected"));
  const defaultView = unbind(getter(documentPrototype, "defaultView"));
  const append = unbind(native(node.appendChild<Node>, "appendChild"));
  const remove = unbind(native(node.removeChild<Node>, "removeChild"));
  const attr = unbind(native(element.setAttribute, "setAttribute"));
  const attachShadow = unbind(native(element.attachShadow, "attachShadow"));
  const createElement = unbind(
    native(documentPrototype.createElement, "createElement"),
  );
  const createElementNS = unbind(
    native(documentPrototype.createElementNS, "createElementNS"),
  );

  return {
    connected: () =>
      ownerDocument(slot) === document &&
      defaultView(document) === view &&
      isConnected(slot) === true,
    parent,
    first,
    append,
    remove,
    attr,
    element: () => createElement(document, "span") as HTMLSpanElement,
    shadow: (mount: HTMLSpanElement) => attachShadow(mount, { mode: "closed" }),
    svg: (name: "svg" | "path") =>
      createElementNS(document, svgNamespace, name) as SVGElement,
  };
}

function decode(staging: string) {
  // The largest payload contains 192 finite binary32 coordinates.
  if (staging.length > 8192) throw new Error("Oversized SVG staging");
  const data: unknown = JSON.parse(staging);
  if (!Array.isArray(data) || (data.length !== 6 && data.length !== 27))
    throw new Error("Unexpected SVG staging shape");
  const [width, height, theme, ...faces] = data;
  if (
    typeof width !== "number" ||
    typeof height !== "number" ||
    !usableSvgExtent(width) ||
    !usableSvgExtent(height) ||
    (theme !== "" && theme !== "violet")
  )
    throw new Error("Invalid SVG context");
  const bounds = [
    Math.min(width, Math.fround(width)),
    Math.min(height, Math.fround(height)),
  ];
  const paths = faces.map((face: unknown): string => {
    if (
      !Array.isArray(face) ||
      face.length !== 8 ||
      !face.every(
        (value, index) =>
          typeof value === "number" &&
          value >= 0 &&
          value <= bounds[index & 1] &&
          value === Math.fround(value),
      )
    )
      throw new Error("Invalid or out-of-bounds SVG face");
    const [x0, y0, x1, y1, x2, y2, x3, y3] = face;
    return `M${x0} ${y0}L${x1} ${y1}L${x2} ${y2}L${x3} ${y3}Z`;
  });
  while (paths.length < svgFaceCount) paths.push("");
  return {
    staging,
    viewBox: `0 0 ${width} ${height}`,
    palette: theme === "violet" ? violet : mint,
    paths,
  };
}

function allocate(dom: ReturnType<typeof domOperations>) {
  // Every node remains detached on any acquisition failure. No consumer nodes,
  // custom elements, URL-valued attributes, stylesheets, or event handlers.
  const mount = dom.element();
  dom.attr(mount, "data-loadometry-svg", "");
  dom.attr(mount, "aria-hidden", "true");
  dom.attr(mount, "inert", "");
  dom.attr(
    mount,
    "style",
    "display:block;width:100%;height:100%;contain:strict;overflow:hidden;pointer-events:none",
  );
  const shadow = dom.shadow(mount);
  const svg = dom.svg("svg");
  dom.attr(svg, "width", "100%");
  dom.attr(svg, "height", "100%");
  dom.attr(svg, "focusable", "false");
  dom.attr(svg, "style", "display:block;overflow:hidden;pointer-events:none");
  const paths = Array.from({ length: svgFaceCount }, (_, index) => {
    const path = dom.svg("path");
    dom.attr(path, "fill", mint[index % 3]);
    dom.append(svg, path);
    return path;
  });
  return {
    mount,
    shadow,
    svg,
    paths,
    attached: false,
    viewBox: "",
    palette: mint as typeof mint | typeof violet,
  };
}

export function svgSurface(slot: HTMLElement): Surface {
  const dom = domOperations(slot);
  let drawing: ReturnType<typeof allocate> | undefined = allocate(dom);
  let pending: ReturnType<typeof decode> | undefined;
  let withdrawalFailure: unknown;
  const discard = () => {
    pending = undefined;
  };

  const intact = () =>
    drawing !== undefined &&
    dom.connected() &&
    dom.first(drawing.mount) === null &&
    dom.parent(drawing.mount) === (drawing.attached ? slot : null) &&
    dom.parent(drawing.svg) === (drawing.attached ? drawing.shadow : null);

  const withdraw = () => {
    pending = undefined;
    if (!drawing) return;
    const { mount, shadow, svg } = drawing;
    // Remove the exclusively owned visual first, even if the shell was moved.
    if (dom.parent(svg) === shadow) dom.remove(shadow, svg);
    drawing.attached = false;
    const parent = dom.parent(mount) as Node | null;
    if (!parent) return;
    if (dom.first(mount) !== null)
      throw new Error("Foreign content in SVG mount");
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
        throw new Error("SVG publication lacks prepared data or ownership");
      const { mount, shadow, svg, paths } = drawing;
      try {
        // Only captured native writes on inert, exclusively owned nodes.
        if (drawing.viewBox !== data.viewBox)
          dom.attr(svg, "viewBox", data.viewBox);
        for (let index = 0; index < svgFaceCount; index++) {
          if (drawing.palette !== data.palette)
            dom.attr(paths[index], "fill", data.palette[index % 3]);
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
  return Object.freeze(surface);
}
