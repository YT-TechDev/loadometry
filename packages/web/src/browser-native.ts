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

/**
 * "r3": the private early-bootstrap profile (top-level only; every pagehide
 * revokes). "realm": Profile B (ADR-0008), enrolled at first use; nested
 * browsing contexts are allowed (P-2) and a persisted pagehide freezes instead
 * of revoking (P-4, BF-1).
 */
export type Profile = "r3" | "realm";

/** Page-lifecycle hooks of one tracked loader (Profile B only). */
export interface PageHooks {
  freeze(): void;
  thaw(): void;
}

type Declarations = readonly (readonly [string, string])[];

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

/** Whether `start` has `ancestor` on its prototype chain. */
function inherits(start: object, ancestor: object): boolean {
  for (
    let current: object | null = getPrototype(start);
    current;
    current = getPrototype(current)
  )
    if (current === ancestor) return true;
  return false;
}

function method<T, Args extends unknown[], Result>(
  value: (this: T, ...args: Args) => Result,
  name: string,
): (receiver: T, ...args: Args) => Result {
  if (typeof value !== "function")
    throw new CapabilityError(`Missing browser method: ${name}`);
  return uncurry(value);
}

function capture(view: Window & typeof globalThis, profile: Profile) {
  const document = view.document;
  // Legacy mutation events would run script inside the commit sequence (H-13).
  if ((profile === "r3" && view.top !== view) || legacyMutation in view)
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
  // F02: captured at enrollment (Profile B) or in the early script (R3), never
  // when a module is evaluated, so importing needs no abort capability.
  const NativeAbortController = view.AbortController;
  if (typeof NativeAbortController !== "function")
    throw new CapabilityError("Missing browser constructor: AbortController");
  const abortController = method(
    NativeAbortController.prototype.abort,
    "AbortController.abort",
  );
  const readSignal = getter<AbortController, AbortSignal>(
    NativeAbortController.prototype,
    "signal",
  );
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
  // ADR-0009: Profile B requires reduced-motion observation, with no degraded
  // mode: matchMedia, the MediaQueryList matches accessor and change events.
  // The private R3 profile keeps its optional preference read.
  const requireMedia = profile === "realm";
  const matchMedia =
    requireMedia || typeof view.matchMedia === "function"
      ? method(view.matchMedia, "Window.matchMedia")
      : undefined;
  const matches = matchMedia
    ? getter<MediaQueryList, boolean>(view.MediaQueryList.prototype, "matches")
    : undefined;
  if (
    requireMedia &&
    !inherits(view.MediaQueryList.prototype, view.EventTarget.prototype)
  )
    throw new CapabilityError("MediaQueryList change events are required");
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
  // S-1: inline declarations go through the captured CSSOM, never through a
  // style attribute, so a strict style-src cannot silently drop them.
  const htmlStyle = getter<HTMLElement, CSSStyleDeclaration>(
    view.HTMLElement.prototype,
    "style",
  );
  const svgStyle = getter<SVGElement, CSSStyleDeclaration>(
    view.SVGElement.prototype,
    "style",
  );
  const cssom = view.CSSStyleDeclaration.prototype;
  const setProperty = method(
    cssom.setProperty,
    "CSSStyleDeclaration.setProperty",
  );
  const getPropertyValue = method(
    cssom.getPropertyValue,
    "CSSStyleDeclaration.getPropertyValue",
  );
  const removeProperty = method(
    cssom.removeProperty,
    "CSSStyleDeclaration.removeProperty",
  );
  const styleOf = (target: Element) =>
    namespace(target) === "http://www.w3.org/2000/svg"
      ? svgStyle(target as SVGElement)
      : htmlStyle(target as HTMLElement);
  const persisted =
    profile === "realm"
      ? getter<PageTransitionEvent, boolean>(
          view.PageTransitionEvent.prototype,
          "persisted",
        )
      : undefined;

  const epoch = freeze({});
  let liveEpoch: object | undefined = epoch;
  const instances = new Set<Tracked>();
  const restoreListeners = new Set<Cancel>();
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
  // Profile B (ADR-0008 E): a detected loss of document identity revokes the
  // whole enrollment and retires every live handle, not only the observer.
  // revoke() clears liveEpoch first, so a reentrant check returns false.
  const current = () => {
    if (liveEpoch !== epoch) return false;
    if (originalDocument()) return true;
    if (profile === "realm") revoke();
    return false;
  };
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
      // A loss detected here is a detected loss: Profile B revokes the whole
      // enrollment (ADR-0008 E), so restoring the root cannot revive it.
      if (!originalDocument()) {
        if (profile === "realm") revoke();
        return;
      }
      if (kind === "frame") cancelFrame(view, id);
      else cancelTimer(view, id);
    };
  };
  const revoke = () => {
    if (liveEpoch === undefined) return;
    liveEpoch = undefined;
    // Each exact host owns its native wakes, drawable surface and releases.
    // One loader's failure must not keep its peers alive.
    forEach(instances, (tracked: Tracked) => {
      try {
        tracked.destroy();
      } catch {
        // The failed loader keeps its own diagnostics.
      }
    });
  };
  const isPersisted = (event: Event) => {
    try {
      return persisted?.(event as PageTransitionEvent) === true;
    } catch {
      return false;
    }
  };
  const each = (call: (tracked: Tracked) => void) => {
    forEach(instances, (tracked: Tracked) => {
      try {
        call(tracked);
      } catch {
        // One loader's page-lifecycle failure must not skip its peers.
      }
    });
  };
  const hidePage = (event: Event) => {
    if (liveEpoch === undefined) return;
    // R3: every pagehide revokes; a BFCache restore needs a fresh load.
    // Profile B (P-4): a persisted pagehide keeps resources and freezes time.
    if (profile === "realm" && isPersisted(event)) {
      each((tracked) => tracked.hooks?.freeze());
      return;
    }
    revoke();
  };
  const showPage = (event: Event) => {
    if (profile !== "realm" || !isPersisted(event)) return;
    if (!current()) {
      revoke();
      return;
    }
    // Re-read visibility and reduced motion, then restore logical time (BF-1).
    forEach(restoreListeners, (listener: Cancel) => {
      try {
        listener();
      } catch {
        // A failed re-read leaves the next observation to correct it.
      }
    });
    each((tracked) => tracked.hooks?.thaw());
  };

  // Listeners are installed last, after every capability was captured, and
  // removed again if a later installation fails (P-1).
  addListener(view, "pagehide", hidePage, true);
  if (profile === "realm") {
    try {
      addListener(view, "pageshow", showPage, true);
    } catch (cause) {
      liveEpoch = undefined;
      try {
        removeListener(view, "pagehide", hidePage, true);
      } catch {
        // The inert listener checks liveEpoch and does nothing.
      }
      throw new CapabilityError("Could not observe the page lifecycle", {
        cause,
      });
    }
  }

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
    style: (target: Element, declarations: Declarations) => {
      const declaration = styleOf(target);
      for (let index = 0; index < declarations.length; index++) {
        const entry = declarations[index];
        setProperty(declaration, entry[0], entry[1], "");
      }
    },
    /** Read back declarations; an empty value means the write was not established. */
    styled: (target: Element, names: readonly string[]) => {
      const declaration = styleOf(target);
      for (let index = 0; index < names.length; index++)
        if (getPropertyValue(declaration, names[index]) === "") return false;
      return true;
    },
    /** The serialized inline declaration, read through the captured CSSOM. */
    declared: (target: Element, name: string): string =>
      getPropertyValue(styleOf(target), name),
    /**
     * The browser-canonical serialization of one declaration, established on
     * a private detached reference element. Empty when the reference did not
     * accept the value, or when its previous declaration could not be cleared,
     * so a stale reference never stands in for this value.
     */
    canonical: (reference: Element, name: string, value: string): string => {
      const declaration = styleOf(reference);
      removeProperty(declaration, name);
      if (getPropertyValue(declaration, name) !== "") return "";
      setProperty(declaration, name, value, "");
      return getPropertyValue(declaration, name);
    },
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
    abortable: () => {
      const controller = new NativeAbortController();
      const signal = readSignal(controller);
      return freeze({ signal, abort: () => abortController(controller) });
    },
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
      let active = true;
      return freeze({
        cancel: () => {
          active = false;
          disconnect(observer);
        },
        /**
         * Restarts the content-box observation. A new observation reports any
         * nonzero size at the next rendering update; a zero size stays
         * unreported, so the caller's empty size keeps presentation ineligible.
         */
        refresh: () => {
          if (!active) return;
          disconnect(observer);
          observe(observer, slot, { box: "content-box" });
        },
      });
    },
    track: (destroy: Cancel, hooks?: PageHooks) => {
      if (!current()) throw new CapabilityError("Enrollment is inactive");
      const tracked: Tracked = { destroy, hooks };
      add(instances, tracked);
      return () => {
        remove(instances, tracked);
      };
    },
    /** Called on a persisted pageshow, before the tracked loaders thaw. */
    listenRestore: (listener: Cancel) => {
      add(restoreListeners, listener);
      return () => {
        remove(restoreListeners, listener);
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

interface Tracked {
  readonly destroy: Cancel;
  readonly hooks: PageHooks | undefined;
}

type Realm = ReturnType<typeof capture>;
let bootstrapped = false;

/** Linked only into the controlled inline script. No served module exposes it. */
export function bootstrap(view: Window & typeof globalThis): Enrollment {
  return attempt(view, "r3");
}

/**
 * Profile B (ADR-0008 P-1): enrolls the realm in which the package was
 * evaluated, at its first valid use. One attempt per module instance.
 */
export function enrollRealm(view: Window & typeof globalThis): Enrollment {
  return attempt(view, "realm");
}

function attempt(view: Window & typeof globalThis, profile: Profile) {
  if (bootstrapped) throw new CapabilityError("Enrollment already attempted");
  bootstrapped = true;
  let realm: Realm;
  try {
    realm = capture(view, profile);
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

/**
 * Profile B creation step 4. An enrollment whose document identity no longer
 * holds is revoked here, which destroys every live handle (ADR-0008 E).
 */
export function enrollmentLive(identity: Enrollment): boolean {
  const realm = lookup(entries, identity) as Realm | undefined;
  if (realm?.current()) return true;
  realm?.revoke();
  return false;
}

export function enrolled(identity: Enrollment): Realm {
  const realm = lookup(entries, identity) as Realm | undefined;
  if (!realm?.current())
    throw new CapabilityError("No current trusted enrollment");
  return realm;
}
