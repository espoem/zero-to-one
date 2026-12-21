// Module 02 · Neumaier compensated summation (NEUMAIER_SUM in modules/02-types-values-coercion.md).

/** Neumaier compensated summation (see the pseudocode in module 02). */
export function neumaierSum(xs) {
  let s = 0;
  let c = 0;
  for (const x of xs) {
    const t = s + x;
    if (Math.abs(s) >= Math.abs(x)) c += s - t + x;
    else c += x - t + s;
    s = t;
  }
  return s + c;
}
