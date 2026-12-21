// Dynamic array simulator tracking raw memory allocations and copies
export class ResizingArray<T> {
  private buffer: (T | undefined)[];
  private size = 0;
  public totalCopies = 0;
  public totalAllocations = 0;

  constructor(initialCapacity = 1) {
    this.buffer = new Array(initialCapacity);
    this.totalAllocations++;
  }

  push(value: T): void {
    if (this.size === this.buffer.length) {
      // Double capacity
      const newCapacity = this.buffer.length * 2;
      const newBuffer = new Array<T | undefined>(newCapacity);
      this.totalAllocations++;

      for (let i = 0; i < this.size; i++) {
        newBuffer[i] = this.buffer[i];
        this.totalCopies++;
      }
      this.buffer = newBuffer;
    }
    this.buffer[this.size] = value;
    this.size++;
  }

  get length(): number {
    return this.size;
  }

  get capacity(): number {
    return this.buffer.length;
  }
}

// Formal Binary Search lower_bound maintaining loop invariant
export function lowerBound(arr: number[], target: number): number {
  let left = 0;
  let right = arr.length; // Range is [left, right)

  while (left < right) {
    const mid = left + Math.floor((right - left) / 2);
    if (arr[mid]! < target) {
      left = mid + 1;
    } else {
      right = mid;
    }
  }
  return left;
}
