// Module 09 · Minimal proxy-based reactive store (module 09 §1).

/** Minimal proxy-based reactive store (see module 09, section 1). */
export function createReactivity() {
  /** @type {null | (() => void)} */
  let activeEffect = null;
  const subscribers = new WeakMap();
  const proxies = new WeakMap();
  function reactive(obj) {
    return proxies.getOrInsertComputed(
      obj,
      () =>
        new Proxy(obj, {
          get(target, key, receiver) {
            if (activeEffect) {
              const byKey = subscribers.getOrInsertComputed(target, () => new Map());
              byKey.getOrInsertComputed(key, () => new Set()).add(activeEffect);
            }
            const value = Reflect.get(target, key, receiver);
            return typeof value === 'object' && value !== null ? reactive(value) : value;
          },
          set(target, key, value, receiver) {
            const ok = Reflect.set(target, key, value, receiver);
            subscribers
              .get(target)
              ?.get(key)
              ?.forEach((fn) => fn());
            return ok;
          },
        }),
    );
  }
  function effect(fn) {
    const run = () => {
      const prev = activeEffect;
      activeEffect = run;
      try {
        fn();
      } finally {
        activeEffect = prev;
      }
    };
    run();
  }
  return { reactive, effect };
}
