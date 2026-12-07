const apply = Reflect.apply;
const functionSource = Function.prototype.toString;
const bind = Function.prototype.bind;
const call = Function.prototype.call;

// The phase-4B browser profile requires native browser entry points in a standard
// realm. Reject JS replacements, bound functions and proxies before acquisition.
export function native<T>(value: T, name: string): T {
  if (
    typeof value !== "function" ||
    apply(functionSource, value, []) !== `function ${name}() { [native code] }`
  ) {
    throw new Error(`Unavailable native SVG operation: ${name}`);
  }
  return value;
}

export function unbind<F extends (...args: never[]) => unknown>(method: F) {
  return apply(bind, call, [method]) as (
    receiver: object,
    ...args: Parameters<F>
  ) => ReturnType<F>;
}
