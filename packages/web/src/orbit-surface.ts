import { type Enrollment, enrolled } from "./browser-native.js";
import type { Surface } from "./host.js";
import { freeze, uncurry } from "./intrinsics.js";
import { type OrbitGeometry, usableOrbitExtent } from "./orbit.js";
import {
  names,
  orbitDiscFrame,
  orbitDiscStyle,
  orbitLayerStyle,
  orbitMountStyle,
} from "./surface-style.js";

const NativeError = Error;
const create = Object.create;
const parse = JSON.parse;
const isArray = Array.isArray;
const toNumber = Number;
const abs = Math.abs;
const cut = uncurry(String.prototype.slice);
const find = uncurry(String.prototype.indexOf);
const trim = uncurry(String.prototype.trim);
const translatePrefix = "translate(";

/** A serialized `<number>px` declaration; NaN for anything else. */
function pixels(text: string): number {
  const end = text.length - 2;
  if (end < 1 || cut(text, end) !== "px") return NaN;
  return toNumber(cut(text, 0, end));
}

/** Engines canonicalize numbers to about six significant digits or decimals. */
function near(actual: number, expected: number): boolean {
  return abs(actual - expected) <= 1e-3 + 1e-5 * abs(expected);
}

/** `translate(Xpx[, Ypx])`, as engines serialize the written translation. */
function translates(text: string, left: number, top: number): boolean {
  const end = text.length - 1;
  if (
    end <= translatePrefix.length ||
    cut(text, 0, translatePrefix.length) !== translatePrefix ||
    cut(text, end) !== ")"
  )
    return false;
  const inner = cut(text, translatePrefix.length, end);
  const comma = find(inner, ",");
  if (comma < 0) return near(pixels(trim(inner)), left) && near(0, top);
  return (
    near(pixels(trim(cut(inner, 0, comma))), left) &&
    near(pixels(trim(cut(inner, comma + 1))), top)
  );
}

class RetainedMountError extends NativeError {
  constructor(readonly outstandingMount: HTMLElement) {
    super("Orbit withdrawn; a focused, foreign or contaminated mount remains");
  }
}

function decode(staging: string, count: number) {
  if (staging.length > 2048) throw new NativeError("Oversized Orbit staging");
  const data: unknown = parse(staging);
  if (!isArray(data) || data.length !== 3 + 2 * count)
    throw new NativeError("Unexpected Orbit staging shape");

  const width: unknown = data[0];
  const height: unknown = data[1];
  const diameter: unknown = data[2];
  if (
    typeof width !== "number" ||
    typeof height !== "number" ||
    !usableOrbitExtent(width) ||
    !usableOrbitExtent(height) ||
    typeof diameter !== "number" ||
    !(diameter > 0 && diameter <= width && diameter <= height)
  )
    throw new NativeError("Invalid Orbit presentation size");

  // Checked finite numbers only, so each declaration is valid by construction.
  const size = `${diameter}px`;
  const styles: Record<number, readonly (readonly [string, string])[]> =
    create(null);
  const centers: Record<
    number,
    { readonly left: number; readonly top: number }
  > = create(null);
  for (let index = 0; index < count; index++) {
    const left: unknown = data[3 + index * 2];
    const top: unknown = data[4 + index * 2];
    if (
      typeof left !== "number" ||
      typeof top !== "number" ||
      !(left >= 0 && left + diameter <= width) ||
      !(top >= 0 && top + diameter <= height)
    )
      throw new NativeError("Orbit sphere escaped the presentation bounds");
    styles[index] = [
      [orbitDiscFrame[0], size],
      [orbitDiscFrame[1], size],
      [orbitDiscFrame[2], `translate(${left}px,${top}px)`],
    ];
    centers[index] = freeze({ left, top });
  }
  return { staging, styles, diameter, centers };
}

function allocate(dom: ReturnType<typeof enrolled>, count: number) {
  const mount = dom.element();
  dom.attr(mount, "data-loadometry-orbit", "");
  dom.attr(mount, "aria-hidden", "true");
  dom.attr(mount, "inert", "");
  dom.style(mount, orbitMountStyle);
  const shadow = dom.shadow(mount);
  const layer = dom.element();
  dom.style(layer, orbitLayerStyle);
  let established =
    dom.styled(mount, names(orbitMountStyle)) &&
    dom.styled(layer, names(orbitLayerStyle));
  const discs: Record<number, HTMLSpanElement> = create(null);
  for (let index = 0; index < count; index++) {
    const disc = dom.element();
    dom.style(disc, orbitDiscStyle);
    established &&= dom.styled(disc, names(orbitDiscStyle));
    dom.append(layer, disc);
    discs[index] = disc;
  }
  // S-1: refuse a surface whose detached declarations were not established.
  if (!established)
    throw new NativeError("Orbit surface styles were not established");
  return { mount, shadow, layer, discs, attached: false };
}

export function orbitSurface(
  enrollment: Enrollment,
  slot: HTMLElement,
  { count }: OrbitGeometry,
): Surface {
  const dom = enrolled(enrollment);
  dom.assertSlot(slot);
  const document = dom.ownerDocument(slot);
  let drawing: ReturnType<typeof allocate> | undefined = allocate(dom, count);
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
    dom.parent(drawing.layer) === (drawing.attached ? drawing.shadow : null);

  const withdraw = () => {
    discard();
    if (!drawing) return;
    const { mount, shadow, layer } = drawing;
    if (dom.parent(layer) === shadow) dom.remove(shadow, layer);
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
      discard();
      pending = decode(staging, count);
      return discard;
    },
    publish(staging) {
      const data = pending;
      discard();
      if (!data || data.staging !== staging || !drawing || !intact())
        throw new NativeError(
          "Orbit publication lacks prepared data or ownership",
        );
      const { mount, shadow, layer, discs } = drawing;
      try {
        // Owned sibling order is painter order. Only native writes and reads
        // of checked primitives can run after the Host's final commit guard.
        for (let index = 0; index < count; index++)
          dom.style(discs[index], data.styles[index]);
        // S-1, H-08, H-13: every frame, detached or attached, is refused
        // unless each disc declares exactly this frame's size and center.
        // Native reads and primitive comparisons only; a refused frame is
        // withdrawn below before it can be rendered.
        for (let index = 0; index < count; index++) {
          const disc = discs[index];
          const center = data.centers[index];
          if (
            !near(
              pixels(dom.declared(disc, orbitDiscFrame[0])),
              data.diameter,
            ) ||
            !near(
              pixels(dom.declared(disc, orbitDiscFrame[1])),
              data.diameter,
            ) ||
            !translates(
              dom.declared(disc, orbitDiscFrame[2]),
              center.left,
              center.top,
            )
          )
            throw new NativeError("Orbit frame was not presented as prepared");
        }
        if (!drawing.attached) {
          dom.append(shadow, layer);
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
      drawing = undefined;
    },
  };
  return freeze(surface);
}
