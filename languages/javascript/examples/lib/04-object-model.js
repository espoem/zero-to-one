// Module 04 · `new` and `instanceof` implemented over the object model (MY_NEW, ORDINARY_HAS_INSTANCE).

/** `new`, implemented for base (non-class) constructors. */
export function myNew(F, ...args) {
  const proto = Object(F.prototype) === F.prototype ? F.prototype : Object.prototype;
  const obj = Object.create(proto);
  const result = F.apply(obj, args);
  return Object(result) === result ? result : obj;
}

/** OrdinaryHasInstance, implemented. */
export function myInstanceof(v, Target) {
  if (
    typeof Target[Symbol.hasInstance] === 'function' &&
    Target[Symbol.hasInstance] !== Function.prototype[Symbol.hasInstance]
  ) {
    return Boolean(Target[Symbol.hasInstance](v));
  }
  if (Object(v) !== v) return false;
  const proto = Target.prototype;
  for (let p = Object.getPrototypeOf(v); p !== null; p = Object.getPrototypeOf(p)) {
    if (p === proto) return true;
  }
  return false;
}
