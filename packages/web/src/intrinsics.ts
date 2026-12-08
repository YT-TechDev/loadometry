// Captured when the controlled bundle executes, before its application import.
const apply = Reflect.apply;
const bind = Function.prototype.bind;
const call = Function.prototype.call;

export function uncurry<T, Args extends unknown[], Result>(
  method: (this: T, ...args: Args) => Result,
): (receiver: T, ...args: Args) => Result {
  return apply(bind, call, [method]) as (receiver: T, ...args: Args) => Result;
}

export const freeze = Object.freeze;
export const descriptor = Object.getOwnPropertyDescriptor;
const define = Object.defineProperty;

export function push<T>(array: T[], value: T): void {
  // Use CreateDataProperty semantics even if a numeric prototype setter exists.
  define(array, array.length, {
    __proto__: null,
    value,
    writable: true,
    enumerable: true,
    configurable: true,
  } as PropertyDescriptor);
}
export const slice = uncurry(Array.prototype.slice);
export const add = uncurry(Set.prototype.add);
export const remove = uncurry(Set.prototype.delete);
export const clear = uncurry(Set.prototype.clear);
export const forEach = uncurry(Set.prototype.forEach);
