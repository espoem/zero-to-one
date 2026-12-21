/**
 * Allocates positive free space among flex items by flex-grow factor:
 * extra_i = freeSpace * grow_i / sum(grow).
 * Items with zero total grow receive nothing.
 */
export function distributeFlexGrow(freeSpace: number, growFactors: number[]): number[] {
  if (freeSpace <= 0) return growFactors.map(() => 0);
  let total = 0;
  for (const factor of growFactors) {
    if (factor < 0) throw new RangeError('flex-grow must be non-negative');
    total += factor;
  }
  if (total === 0) return growFactors.map(() => 0);
  return growFactors.map((factor) => (freeSpace * factor) / total);
}

export interface FlexShrinkItem {
  basis: number;
  shrink: number;
  minimum?: number;
}

/**
 * Computes the overflow removed from each flex item using the scaled shrink factor
 * (shrink_i * basis_i) and never shrinks an item below its explicit minimum.
 */
export function distributeFlexShrink(items: FlexShrinkItem[], overflow: number): number[] {
  if (overflow <= 0) return items.map(() => 0);
  let scaledTotal = 0;
  const weights = items.map((item) => {
    if (item.shrink < 0 || item.basis < 0) {
      throw new RangeError('flex-shrink and flex-basis must be non-negative');
    }
    const weight = item.shrink * item.basis;
    scaledTotal += weight;
    return weight;
  });
  if (scaledTotal === 0) return items.map(() => 0);
  return items.map((item, index) => {
    const share = (overflow * weights[index]!) / scaledTotal;
    const floor = item.minimum ?? 0;
    const maxReduction = Math.max(0, item.basis - floor);
    return Math.min(share, maxReduction);
  });
}
