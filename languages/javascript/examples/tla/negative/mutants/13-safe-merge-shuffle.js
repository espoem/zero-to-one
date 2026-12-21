// Faithful mutant of examples/lib/13-safe-merge-shuffle.js for negative TLA-ts testing.
// Seeded bug: shuffle overwrites a[i] with a[j] instead of swapping, dropping elements.

const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/** Safe deep merge: own keys only, dangerous keys skipped, null-prototype intermediate objects. */
export function safeMerge(target, source) {
  for (const key of Object.keys(source)) {
    if (DANGEROUS_KEYS.has(key)) continue;
    const value = source[key];
    if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
      const next =
        Object.hasOwn(target, key) && typeof target[key] === 'object' && target[key] !== null
          ? target[key]
          : Object.create(null);
      target[key] = safeMerge(next, value);
    } else {
      target[key] = value;
    }
  }
  return target;
}

/** Fisher–Yates shuffle with an injectable random source (seeded bug: overwrite instead of swap). */
export function shuffle(arr, random = Math.random) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    a[i] = a[j];
  }
  return a;
}
