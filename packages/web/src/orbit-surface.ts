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
  }
  return { staging, styles };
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
        // Owned sibling order is painter order. Only native writes of checked
        // primitives can run after the Host's final commit guard.
        for (let index = 0; index < count; index++)
          dom.style(discs[index], data.styles[index]);
        if (!drawing.attached) {
          // S-1: the first frame is still detached; refuse it unless every
          // per-frame declaration was established.
          for (let index = 0; index < count; index++)
            if (!dom.styled(discs[index], orbitDiscFrame))
              throw new NativeError("Orbit frame styles were not established");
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
