import type { Cancel } from "./host.js";
import {
  add,
  descriptor,
  forEach,
  freeze,
  remove,
  uncurry,
} from "./intrinsics.js";

declare const enrollmentBrand: unique symbol;
export type Enrollment = object & { readonly [enrollmentBrand]: never };

const entries = new WeakMap<Enrollment, Realm>();
const lookup = uncurry(WeakMap.prototype.get);
const insert = uncurry(WeakMap.prototype.set);
const getPrototype = Object.getPrototypeOf;
const NativeError = Error;
const isInteger = Number.isInteger;
const legacyMutation = "MutationEvent";

export class CapabilityError extends NativeError {
  readonly category = "initialization";
  readonly stage = "capability";
}

// Resolve browser descriptor placement once, from the early script. The name
// and placement select a property. Authority comes from the execution order.
function getter<T, R>(start: object, name: string): (receiver: T) => R {
  for (
    let current: object | null = start;
    current;
    current = getPrototype(current)
  ) {
    const property = descriptor(current, name);
    if (!property) continue;
    if (typeof property.get === "function")
      return uncurry(property.get) as (receiver: T) => R;
    break;
  }
  throw new CapabilityError(`Missing browser accessor: ${name}`);
}

function method<T, Args extends unknown[], Result>(
  value: (this: T, ...args: Args) => Result,
  name: string,
): (receiver: T, ...args: Args) => Result {
  if (typeof value !== "function")
    throw new CapabilityError(`Missing browser method: ${name}`);
  return uncurry(value);
}

function capture(view: Window & typeof globalThis) {
  const document = view.document;
  if (view.top !== view || legacyMutation in view)
    throw new CapabilityError("A supported top-level browser is required");

  const readWindowDocument = getter<Window, Document>(view, "document");
  const defaultView = getter<Document, Window | null>(
    view.Document.prototype,
    "defaultView",
  );
  const documentElement = getter<Document, HTMLElement | null>(
    view.Document.prototype,
    "documentElement",
  );
  const root = documentElement(document);
  if (
    !root ||
    readWindowDocument(view) !== document ||
    defaultView(document) !== view
  )
    throw new CapabilityError(
      "No initial document root in the bootstrap realm",
    );

  const node = view.Node.prototype;
  const element = view.Element.prototype;
  const ownerDocument = getter<Node, Document | null>(node, "ownerDocument");
  const isConnected = getter<Node, boolean>(node, "isConnected");
  const parent = getter<Node, Node | null>(node, "parentNode");
  const first = getter<Node, Node | null>(node, "firstChild");
  const namespace = getter<Element, string | null>(element, "namespaceURI");
  const htmlBrand = getter<HTMLElement, string>(
    view.HTMLElement.prototype,
    "title",
  );
  const docFocus = getter<Document, Element | null>(
    view.Document.prototype,
    "activeElement",
  );
  const shadowFocus = getter<ShadowRoot, Element | null>(
    view.ShadowRoot.prototype,
    "activeElement",
  );
  const getRoot = method(node.getRootNode, "Node.getRootNode");
  const append = method(node.appendChild<Node>, "Node.appendChild");
  const detach = method(node.removeChild<Node>, "Node.removeChild");
  const attr = method(element.setAttribute, "Element.setAttribute");
  const createElement = method(
    view.Document.prototype.createElement,
    "Document.createElement",
  );
  const createElementNS = method(
    view.Document.prototype.createElementNS,
    "Document.createElementNS",
  );
  const attachShadow = method(element.attachShadow, "Element.attachShadow");
  const createFrame = method(
    view.requestAnimationFrame,
    "Window.requestAnimationFrame",
  );
  const cancelFrame = method(
    view.cancelAnimationFrame,
    "Window.cancelAnimationFrame",
  );
  const createTimer = method(view.setTimeout, "Window.setTimeout");
  const cancelTimer = method(view.clearTimeout, "Window.clearTimeout");
  const performance = view.performance;
  const now = method(view.Performance.prototype.now, "Performance.now");
  const NativeResizeObserver = view.ResizeObserver;
  if (typeof NativeResizeObserver !== "function")
    throw new CapabilityError("Missing browser constructor: ResizeObserver");
  const observe = method(
    NativeResizeObserver.prototype.observe,
    "ResizeObserver.observe",
  );
  const disconnect = method(
    NativeResizeObserver.prototype.disconnect,
    "ResizeObserver.disconnect",
  );
  const addListener = method(
    view.EventTarget.prototype.addEventListener,
    "EventTarget.addEventListener",
  );
  const removeListener = method(
    view.EventTarget.prototype.removeEventListener,
    "EventTarget.removeEventListener",
  );
  const readVisibility = getter<Document, DocumentVisibilityState>(
    view.Document.prototype,
    "visibilityState",
  );
  const matchMedia =
    typeof view.matchMedia === "function"
      ? uncurry(view.matchMedia)
      : undefined;
  const matches = matchMedia
    ? getter<MediaQueryList, boolean>(view.MediaQueryList.prototype, "matches")
    : undefined;
  const readRect = getter<ResizeObserverEntry, DOMRectReadOnly>(
    view.ResizeObserverEntry.prototype,
    "contentRect",
  );
  const readBox = getter<ResizeObserverEntry, readonly ResizeObserverSize[]>(
    view.ResizeObserverEntry.prototype,
    "contentBoxSize",
  );
  const width = getter<DOMRectReadOnly, number>(
    view.DOMRectReadOnly.prototype,
    "width",
  );
  const height = getter<DOMRectReadOnly, number>(
    view.DOMRectReadOnly.prototype,
    "height",
  );

  const epoch = freeze({});
  let liveEpoch: object | undefined = epoch;
  const instances = new Set<Cancel>();
  const originalDocument = () => {
    try {
      return (
        readWindowDocument(view) === document &&
        defaultView(document) === view &&
        documentElement(document) === root
      );
    } catch {
      return false;
    }
  };
  const current = () => liveEpoch === epoch && originalDocument();
  const slotIntact = (slot: HTMLElement) =>
    current() && ownerDocument(slot) === document && isConnected(slot);
  const assertSlot = (slot: HTMLElement) => {
    try {
      // The Web IDL getter rejects proxies and objects with a forged prototype.
      htmlBrand(slot);
      if (
        namespace(slot) === "http://www.w3.org/1999/xhtml" &&
        slotIntact(slot)
      )
        return;
    } catch {
      // Report capability failure before constructing a Host or subscribing.
    }
    throw new CapabilityError(
      "Slot requires the current enrolled HTML document",
    );
  };
  const wake = (kind: "frame" | "timer", deliver: Cancel, ms = 0): Cancel => {
    if (!current()) throw new CapabilityError("Enrollment is inactive");
    if (kind === "timer" && (!isInteger(ms) || ms < 0 || ms > 2_147_483_647))
      throw new CapabilityError("Invalid native timer delay");
    let pending = true;
    const callback = () => {
      if (!pending) return;
      pending = false;
      if (current()) deliver();
    };
    const id =
      kind === "frame"
        ? createFrame(view, callback)
        : createTimer(view, callback, ms);
    if (!isInteger(id)) throw new CapabilityError("Invalid native wake ID");
    return () => {
      if (!pending) return;
      pending = false;
      // A WindowProxy may now forward to a replacement Window. Never send its
      // scheduler an old native ID, even when that ID is numerically reused.
      if (!originalDocument()) return;
      if (kind === "frame") cancelFrame(view, id);
      else cancelTimer(view, id);
    };
  };
  const revoke = () => {
    if (liveEpoch === undefined) return;
    liveEpoch = undefined;
    // Each exact host owns its native wakes, drawable surface and releases.
    forEach(instances, (destroy: Cancel) => {
      destroy();
    });
  };
  addListener(view, "pagehide", revoke, true);
  // pagehide also revokes BFCache pages. A fresh HTML load is required to enroll.

  return freeze({
    current,
    slotIntact,
    assertSlot,
    revoke,
    ownerDocument,
    parent,
    first,
    focused: (mount: HTMLElement) => {
      const scope = getRoot(mount);
      if (scope === ownerDocument(mount))
        return docFocus(scope as Document) === mount;
      return isConnected(mount) && shadowFocus(scope as ShadowRoot) === mount;
    },
    append,
    remove: detach,
    attr,
    element: () => createElement(document, "span") as HTMLSpanElement,
    shadow: (mount: HTMLSpanElement) =>
      attachShadow(mount, {
        __proto__: null,
        mode: "closed",
      } as ShadowRootInit),
    svg: (name: "svg" | "path" | "ellipse") =>
      createElementNS(document, "http://www.w3.org/2000/svg", name),
    now: () => now(performance),
    wake,
    visible: () => readVisibility(document) === "visible",
    preference: () => matchMedia?.(view, "(prefers-reduced-motion: reduce)"),
    reduced: (media: MediaQueryList) => matches?.(media) === true,
    listenDocument: (listener: Cancel) => {
      addListener(document, "visibilitychange", listener, false);
      return () =>
        removeListener(document, "visibilitychange", listener, false);
    },
    listenPreference: (media: MediaQueryList, listener: Cancel) => {
      addListener(media, "change", listener, false);
      return () => removeListener(media, "change", listener, false);
    },
    watchSize: (
      slot: HTMLElement,
      size: (width: number, height: number) => void,
    ) => {
      const observer = new NativeResizeObserver((entries) => {
        const entry = entries[0];
        if (!entry || !current()) return;
        const rect = readRect(entry);
        size(
          (readBox(entry)?.length ?? 1) > 1 ? NaN : width(rect),
          height(rect),
        );
      });
      try {
        observe(observer, slot, { box: "content-box" });
      } catch (error) {
        disconnect(observer);
        throw error;
      }
      return () => disconnect(observer);
    },
    track: (destroy: Cancel) => {
      if (!current()) throw new CapabilityError("Enrollment is inactive");
      add(instances, destroy);
      return () => {
        remove(instances, destroy);
      };
    },
    whenParsed: (start: Cancel) => {
      addListener(
        document,
        "DOMContentLoaded",
        () => {
          if (current()) start();
        },
        { once: true },
      );
    },
  });
}

type Realm = ReturnType<typeof capture>;
let bootstrapped = false;

/** Linked only into the controlled inline script. No served module exposes it. */
export function bootstrap(view: Window & typeof globalThis): Enrollment {
  if (bootstrapped) throw new CapabilityError("Enrollment already attempted");
  bootstrapped = true;
  let realm: Realm;
  try {
    realm = capture(view);
  } catch (cause) {
    if (cause instanceof CapabilityError) throw cause;
    throw new CapabilityError("Could not capture the initial browser realm", {
      cause,
    });
  }
  const identity = freeze({}) as Enrollment;
  insert(entries, identity, realm);
  return identity;
}

export function enrolled(identity: Enrollment): Realm {
  const realm = lookup(entries, identity) as Realm | undefined;
  if (!realm?.current())
    throw new CapabilityError("No current trusted enrollment");
  return realm;
}
