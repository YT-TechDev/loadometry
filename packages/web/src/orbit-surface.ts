import { type Enrollment, enrolled } from "./browser-native.js";
import type { Surface } from "./host.js";
import { freeze } from "./intrinsics.js";
import { type OrbitGeometry, usableOrbitExtent } from "./orbit.js";

const NativeError = Error;
const create = Object.create;
const parse = JSON.parse;
const isArray = Array.isArray;

const sphere =
  "position:absolute;top:0;left:0;border-radius:50%;" +
  "background:#8b5cf6 radial-gradient(circle at 34% 29%,#d8c9ff 0%,#a180ff 29%,#8b5cf6 49%,#5134a1 79%,#37216d 100%)";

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

  const styles: Record<number, string> = create(null);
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
    styles[index] =
      `${sphere};width:${diameter}px;height:${diameter}px;transform:translate(${left}px,${top}px)`;
  }
  return { staging, styles };
}

function allocate(dom: ReturnType<typeof enrolled>, count: number) {
  const mount = dom.element();
  dom.attr(mount, "data-loadometry-orbit", "");
  dom.attr(mount, "aria-hidden", "true");
  dom.attr(mount, "inert", "");
  dom.attr(
    mount,
    "style",
    "display:block;position:relative;width:100%;height:100%;contain:strict;overflow:hidden;pointer-events:none",
  );
  const shadow = dom.shadow(mount);
  const layer = dom.element();
  dom.attr(layer, "style", "position:absolute;inset:0;overflow:hidden");
  const discs: Record<number, HTMLSpanElement> = create(null);
  for (let index = 0; index < count; index++) {
    const disc = dom.element();
    dom.append(layer, disc);
    discs[index] = disc;
  }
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
          dom.attr(discs[index], "style", data.styles[index]);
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
