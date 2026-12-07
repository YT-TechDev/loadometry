import type { Surface } from "../../src/host.js";

/** A fixture-only submission marker. It has no pixels, descendants, or renderer callbacks. */
export function stubSurfaces(slot: HTMLElement): () => Surface {
  const document = slot.ownerDocument;
  const view = document.defaultView;
  if (!view) throw new Error("No browsing context");
  const { appendChild, removeChild, hasChildNodes } = view.Node.prototype;
  const { createElement } = view.Document.prototype;
  const { setAttribute } = view.Element.prototype;
  const parent = Object.getOwnPropertyDescriptor(
    view.Node.prototype,
    "parentNode",
  )?.get;
  if (!parent) throw new Error("No native parentNode accessor");
  return () => {
    const root = createElement.call(document, "span");
    setAttribute.call(root, "aria-hidden", "true");
    setAttribute.call(root, "inert", "");
    setAttribute.call(root, "style", "display:none;pointer-events:none");
    let attached = false;

    return {
      intact: () =>
        parent.call(root) === (attached ? slot : null) &&
        !hasChildNodes.call(root),
      publish(text) {
        // Both native writes target a fixed, ordinary, childless HTML element.
        setAttribute.call(root, "data-loadometry-stub", text);
        if (!attached) {
          appendChild.call(slot, root);
          attached = true;
        }
      },
      detach() {
        const owner = parent.call(root);
        if (owner) removeChild.call(owner, root);
        attached = false;
      },
    };
  };
}
