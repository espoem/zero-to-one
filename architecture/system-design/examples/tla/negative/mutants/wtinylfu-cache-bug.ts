// Faithful copy of CountMinSketch4Bit and WTinyLfuCache from architecture/system-design/examples/lib/system-design-models.ts
// with one seeded bug: set() skips the window-cap overflow admission/eviction block.

export function hash32(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

class CountMinSketch4Bit {
  private readonly width: number;
  private readonly depth = 4;
  private readonly table: Uint8Array;
  private sampleCount = 0;
  private readonly resetThreshold: number;

  constructor(width: number, resetThreshold: number) {
    this.width = Math.max(16, width);
    this.resetThreshold = Math.max(64, resetThreshold);
    this.table = new Uint8Array(this.depth * this.width);
  }

  increment(key: string): void {
    this.sampleCount += 1;
    const h1 = hash32(key);
    const h2 = hash32(`salt:${key}`);
    for (let row = 0; row < this.depth; row += 1) {
      const idx = row * this.width + (((h1 + row * h2) >>> 0) % this.width);
      const cur = this.table[idx] ?? 0;
      if (cur < 15) {
        this.table[idx] = cur + 1;
      }
    }
    if (this.sampleCount >= this.resetThreshold) {
      for (let i = 0; i < this.table.length; i += 1) {
        this.table[i] = (this.table[i] ?? 0) >>> 1;
      }
      this.sampleCount = this.sampleCount >>> 1;
    }
  }

  estimate(key: string): number {
    const h1 = hash32(key);
    const h2 = hash32(`salt:${key}`);
    let min = 15;
    for (let row = 0; row < this.depth; row += 1) {
      const idx = row * this.width + (((h1 + row * h2) >>> 0) % this.width);
      const val = this.table[idx] ?? 0;
      if (val < min) min = val;
    }
    return min;
  }
}

export class WTinyLfuCache<V> {
  private readonly windowCap: number;
  private readonly probationCap: number;
  private readonly protectedCap: number;
  private readonly window = new Map<string, V>();
  private readonly probation = new Map<string, V>();
  private readonly protectedMap = new Map<string, V>();
  private readonly sketch: CountMinSketch4Bit;

  constructor(capacity: number) {
    if (capacity < 4) throw new RangeError('capacity must be >= 4');
    this.windowCap = Math.max(1, Math.floor(capacity * 0.05));
    const mainCap = capacity - this.windowCap;
    this.protectedCap = Math.max(1, Math.floor(mainCap * 0.8));
    this.probationCap = Math.max(1, mainCap - this.protectedCap);
    this.sketch = new CountMinSketch4Bit(capacity * 4, capacity * 10);
  }

  get(key: string): V | undefined {
    this.sketch.increment(key);

    if (this.window.has(key)) {
      const val = this.window.get(key) as V;
      this.window.delete(key);
      this.window.set(key, val);
      return val;
    }

    if (this.protectedMap.has(key)) {
      const val = this.protectedMap.get(key) as V;
      this.protectedMap.delete(key);
      this.protectedMap.set(key, val);
      return val;
    }

    if (this.probation.has(key)) {
      const val = this.probation.get(key) as V;
      this.probation.delete(key);
      this.promoteToProtected(key, val);
      return val;
    }

    return undefined;
  }

  set(key: string, value: V): void {
    this.sketch.increment(key);

    if (this.window.has(key)) {
      this.window.delete(key);
      this.window.set(key, value);
      return;
    }
    if (this.protectedMap.has(key)) {
      this.protectedMap.delete(key);
      this.protectedMap.set(key, value);
      return;
    }
    if (this.probation.has(key)) {
      this.probation.delete(key);
      this.promoteToProtected(key, value);
      return;
    }

    this.window.set(key, value);
    // Seeded bug: never admits/evicts from the window segment, so the window grows without bound.
  }

  private promoteToProtected(key: string, value: V): void {
    this.protectedMap.set(key, value);
    if (this.protectedMap.size > this.protectedCap) {
      const demoteKey = this.protectedMap.keys().next().value;
      if (demoteKey !== undefined) {
        const demoteVal = this.protectedMap.get(demoteKey) as V;
        this.protectedMap.delete(demoteKey);
        this.probation.set(demoteKey, demoteVal);
        if (this.probation.size > this.probationCap) {
          const evictKey = this.probation.keys().next().value;
          if (evictKey !== undefined) {
            this.probation.delete(evictKey);
          }
        }
      }
    }
  }

  private admitFromWindow(candidateKey: string, candidateVal: V): void {
    if (this.probation.size + this.protectedMap.size < this.probationCap + this.protectedCap) {
      this.probation.set(candidateKey, candidateVal);
      return;
    }
    const victimKey = this.probation.keys().next().value;
    if (victimKey === undefined) {
      this.probation.set(candidateKey, candidateVal);
      return;
    }
    const candFreq = this.sketch.estimate(candidateKey);
    const victimFreq = this.sketch.estimate(victimKey);
    if (candFreq > victimFreq) {
      this.probation.delete(victimKey);
      this.probation.set(candidateKey, candidateVal);
    }
    // Otherwise candidate is rejected, keeping the hotter victim in probation!
  }
}
