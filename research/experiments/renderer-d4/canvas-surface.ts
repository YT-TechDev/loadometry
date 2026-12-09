// Research-only Canvas 2D presentation for the four D3 catalog presets.
// It replaces catalog-surface.ts in the "canvas" measurement build only. It
// consumes the same evaluated, admitted and serialized D3 frame and the same
// fit (a centered square viewBox meeting the content box uniformly), and draws
// the same opaque marks and visible facets in the same order with the same
// palettes. It is not a production renderer and is not adopted.
import {
  type Enrollment,
  enrolled,
} from "../../../packages/web/src/browser-native.js";
import {
  type CatalogConfig,
  catalogExtentLimit,
  crystalFaceCount,
  spatialInset,
} from "../../../packages/web/src/catalog.js";
import type { Surface } from "../../../packages/web/src/host.js";
import {
  descriptor,
  freeze,
  uncurry,
} from "../../../packages/web/src/intrinsics.js";
import { usableSvgExtent } from "../../../packages/web/src/svg-geometry.js";

const palettes = {
  helix: ["#a13268", "#c94b7e", "#e46a97", "#f28aab"],
  crystal: ["#095793", "#238ac7", "#57bfe7", "#1278b1", "#8fd9f0", "#3d9cd1"],
  wave: ["#bb680e", "#d38713", "#efa924", "#e29a1d"],
  particle: ["#47761c", "#638f20", "#9ab338", "#7ca127"],
} as const;

// Captured when the trusted bundle evaluates, like browser-native.ts. A
// production backend would add these to the enrolled realm instead.
const NativeError = Error;
const parse = JSON.parse;
const isArray = Array.isArray;
const isInteger = Number.isInteger;
const abs = Math.abs;
const floor = Math.floor;
const round = Math.round;
const min = Math.min;
const tau = 2 * Math.PI;
const createElement = uncurry(Document.prototype.createElement);
const getContext = uncurry(HTMLCanvasElement.prototype.getContext);
const setWidth = uncurry(descriptor(HTMLCanvasElement.prototype, "width")!.set!);
const setHeight = uncurry(
  descriptor(HTMLCanvasElement.prototype, "height")!.set!,
);
const ratioGetter = uncurry(descriptor(window, "devicePixelRatio")!.get!);
const view = window;
const C = CanvasRenderingContext2D.prototype;
const setTransform = uncurry(
  C.setTransform as (
    a: number,
    b: number,
    c: number,
    d: number,
    e: number,
    f: number,
  ) => void,
);
const clearRect = uncurry(C.clearRect);
const beginPath = uncurry(C.beginPath);
const ellipse = uncurry(C.ellipse);
const moveTo = uncurry(C.moveTo);
const lineTo = uncurry(C.lineTo);
const closePath = uncurry(C.closePath);
const fill = uncurry(C.fill as (rule?: CanvasFillRule) => void);
const setFill = uncurry(descriptor(C, "fillStyle")!.set!);
const viewBoxHalfLimit = catalogExtentLimit / (spatialInset * 0.25);
const backingLimit = 4096;

function decode(staging: string, capacity: number, crystal: boolean) {
  if (staging.length > 8192) throw new NativeError("Oversized catalog staging");
  const data: unknown = parse(staging);
  if (
    !isArray(data) ||
    (crystal
      ? data.length < 4 || data.length > 3 + capacity
      : data.length !== 3 + capacity)
  )
    throw new NativeError("Unexpected catalog staging shape");
  const [half, width, height] = data as unknown[];
  if (typeof half !== "number" || !(half > 0 && half <= viewBoxHalfLimit))
    throw new NativeError("Unusable catalog viewBox");
  if (
    typeof width !== "number" ||
    typeof height !== "number" ||
    !usableSvgExtent(width) ||
    !usableSvgExtent(height)
  )
    throw new NativeError("Unusable canvas extent");
  const primitives: (readonly number[])[] = [];
  for (let index = 3; index < data.length; index++) {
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
    if (
      !crystal &&
      !(
        record[3] > 0 &&
        record[4] > 0 &&
        abs(record[1]) + record[3] <= half &&
        abs(record[2]) + record[4] <= half
      )
    )
      throw new NativeError("Catalog mark escaped the viewBox");
    primitives[index - 3] = record;
  }
  return { staging, half, width, height, primitives };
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
  const mount = dom.element();
  dom.attr(mount, "data-loadometry-catalog", preset);
  dom.attr(mount, "aria-hidden", "true");
  dom.attr(mount, "inert", "");
  dom.attr(
    mount,
    "style",
    "display:block;width:100%;height:100%;contain:strict;overflow:hidden;pointer-events:none",
  );
  const shadow = dom.shadow(mount);
  const canvas = createElement(document, "canvas") as HTMLCanvasElement;
  dom.attr(canvas, "style", "display:block;width:100%;height:100%");
  const context = getContext(canvas, "2d", {
    alpha: true,
  }) as CanvasRenderingContext2D | null;
  if (!context) throw new NativeError("Canvas 2D is unavailable");
  let drawing:
    | { attached: boolean; backing: readonly [number, number] }
    | undefined = { attached: false, backing: [0, 0] };
  let pending: ReturnType<typeof decode> | undefined;
  let withdrawalFailure: unknown;

  const discard = () => {
    pending = undefined;
  };
  const intact = () =>
    drawing !== undefined &&
    dom.slotIntact(slot) &&
    dom.first(mount) === null &&
    !dom.focused(mount) &&
    dom.parent(mount) === (drawing.attached ? slot : null) &&
    dom.parent(canvas) === (drawing.attached ? shadow : null);

  const withdraw = () => {
    discard();
    if (!drawing) return;
    if (dom.parent(canvas) === shadow) dom.remove(shadow, canvas);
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

  return freeze({
    intact,
    stage(staging: string) {
      discard();
      pending = decode(staging, capacity, crystal);
      return discard;
    },
    publish(staging: string) {
      const data = pending;
      discard();
      if (!data || data.staging !== staging || !drawing || !intact())
        throw new NativeError(
          "Catalog publication lacks prepared data or ownership",
        );
      try {
        const ratio = ratioGetter(view);
        const bw = min(backingLimit, round(data.width * ratio));
        const bh = min(backingLimit, round(data.height * ratio));
        if (bw < 1 || bh < 1) throw new NativeError("Empty canvas backing");
        if (drawing.backing[0] !== bw || drawing.backing[1] !== bh) {
          setWidth(canvas, bw);
          setHeight(canvas, bh);
          drawing.backing = [bw, bh];
        } else {
          setTransform(context, 1, 0, 0, 1, 0, 0);
          clearRect(context, 0, 0, bw, bh);
        }
        // SVG default preserveAspectRatio: xMidYMid meet.
        const scale = min(bw, bh) / (2 * data.half);
        setTransform(context, scale, 0, 0, scale, bw / 2, bh / 2);
        const { primitives } = data;
        for (let i = 0; i < primitives.length; i++) {
          const p = primitives[i];
          const tone =
            preset === "helix"
              ? floor((palette.length * p[0]) / capacity)
              : p[0] % palette.length;
          setFill(context, palette[tone]);
          beginPath(context);
          if (crystal) {
            moveTo(context, p[1], p[2]);
            lineTo(context, p[3], p[4]);
            lineTo(context, p[5], p[6]);
            closePath(context);
          } else {
            ellipse(context, p[1], p[2], p[3], p[4], 0, 0, tau);
          }
          fill(context);
        }
        if (!drawing.attached) {
          dom.append(shadow, canvas);
          dom.append(slot, mount);
          drawing.attached = true;
        }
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
      // Drop the backing store explicitly; the element is no longer attached.
      setWidth(canvas, 0);
      setHeight(canvas, 0);
      drawing = undefined;
    },
  } satisfies Surface);
}
