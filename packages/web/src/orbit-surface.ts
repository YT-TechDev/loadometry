import { type Enrollment, enrolled } from "./browser-native.js";
import type { Surface } from "./host.js";
import { freeze } from "./intrinsics.js";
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
  const transforms: Record<number, string> = create(null);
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
    const transform = `translate(${left}px,${top}px)`;
    styles[index] = [
      [orbitDiscFrame[0], size],
      [orbitDiscFrame[1], size],
      [orbitDiscFrame[2], transform],
    ];
    transforms[index] = transform;
  }
  return { staging, styles, size, transforms };
}

/**
 * S-1, H-08, H-13 (F05): the exact declarations the browser serializes for
 * this frame's written values, established on the drawing's private detached
 * reference before the Host's final commit guard. A value the reference does
 * not establish fails the preparation instead of weakening the check.
 */
function canonicalize(
  dom: ReturnType<typeof enrolled>,
  reference: HTMLSpanElement,
  data: ReturnType<typeof decode>,
  count: number,
) {
  const width = dom.canonical(reference, orbitDiscFrame[0], data.size);
  const height = dom.canonical(reference, orbitDiscFrame[1], data.size);
  if (width === "" || height === "")
    throw new NativeError("Orbit reference did not establish the size");
  const transforms: Record<number, string> = create(null);
  for (let index = 0; index < count; index++) {
    const transform = dom.canonical(
      reference,
      orbitDiscFrame[2],
      data.transforms[index],
    );
    if (transform === "")
      throw new NativeError("Orbit reference did not establish a transform");
    transforms[index] = transform;
  }
  return {
    staging: data.staging,
    styles: data.styles,
    width,
    height,
    transforms,
  };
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
  // F05: one private reference per drawing, never attached or exposed. It
  // only canonicalizes declarations and is released with the drawing.
  const reference = dom.element();
  return { mount, shadow, layer, discs, reference, attached: false };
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
  let pending: ReturnType<typeof canonicalize> | undefined;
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
      if (!drawing) throw new NativeError("Orbit preparation lacks a drawing");
      pending = canonicalize(
        dom,
        drawing.reference,
        decode(staging, count),
        count,
      );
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
        // S-1, H-08, H-13 (F05): every frame, detached or attached, is
        // refused unless each disc declares exactly the browser-canonical
        // serialization of this frame's values. A missing, stale or
        // incomplete declaration differs from it unless it serializes
        // identically. Native reads and string equality only; a refused frame
        // is withdrawn below before it can be rendered.
        for (let index = 0; index < count; index++) {
          const disc = discs[index];
          if (
            dom.declared(disc, orbitDiscFrame[0]) !== data.width ||
            dom.declared(disc, orbitDiscFrame[1]) !== data.height ||
            dom.declared(disc, orbitDiscFrame[2]) !== data.transforms[index]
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
