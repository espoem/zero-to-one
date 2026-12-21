// Seeded bug for the TLA-ts invariant check: rebalancing lets the upper heap grow one larger than the lower heap.
// Copied from ../../../lib/06-trees-and-heaps.ts; only the marked defect differs.
export class MinHeap<T> {
  private data: T[] = [];
  private compare: (a: T, b: T) => number;

  constructor(compare?: (a: T, b: T) => number) {
    this.compare = compare ?? ((a: any, b: any) => (a < b ? -1 : a > b ? 1 : 0));
  }

  static fromArray<T>(items: T[], compare?: (a: T, b: T) => number): MinHeap<T> {
    const heap = new MinHeap<T>(compare);
    heap.data = [...items];
    // O(n) buildHeap
    for (let i = Math.floor(heap.data.length / 2) - 1; i >= 0; i--) {
      heap.siftDown(i);
    }
    return heap;
  }

  get size(): number {
    return this.data.length;
  }

  peek(): T | undefined {
    return this.data[0];
  }

  push(item: T): void {
    this.data.push(item);
    this.siftUp(this.data.length - 1);
  }

  pop(): T | undefined {
    if (this.data.length === 0) return undefined;
    const top = this.data[0];
    const last = this.data.pop()!;
    if (this.data.length > 0) {
      this.data[0] = last;
      this.siftDown(0);
    }
    return top;
  }

  private siftUp(index: number): void {
    let curr = index;
    while (curr > 0) {
      const parent = (curr - 1) >> 1;
      if (this.compare(this.data[curr]!, this.data[parent]!) < 0) {
        [this.data[curr], this.data[parent]] = [this.data[parent]!, this.data[curr]!];
        curr = parent;
      } else {
        break;
      }
    }
  }

  private siftDown(index: number): void {
    let curr = index;
    const len = this.data.length;

    while (true) {
      let smallest = curr;
      const left = (curr << 1) + 1;
      const right = (curr << 1) + 2;

      if (left < len && this.compare(this.data[left]!, this.data[smallest]!) < 0) {
        smallest = left;
      }
      if (right < len && this.compare(this.data[right]!, this.data[smallest]!) < 0) {
        smallest = right;
      }

      if (smallest !== curr) {
        [this.data[curr], this.data[smallest]] = [this.data[smallest]!, this.data[curr]!];
        curr = smallest;
      } else {
        break;
      }
    }
  }
}

export class MedianFinder {
  private maxHeap = new MinHeap<number>((a, b) => b - a); // Invert for max-heap
  private minHeap = new MinHeap<number>((a, b) => a - b);

  addNum(num: number): void {
    if (this.maxHeap.size === 0 || num <= this.maxHeap.peek()!) {
      this.maxHeap.push(num);
    } else {
      this.minHeap.push(num);
    }

    // Balance heap sizes
    if (this.maxHeap.size > this.minHeap.size + 1) {
      this.minHeap.push(this.maxHeap.pop()!);
    } else if (this.minHeap.size > this.maxHeap.size + 1) {
      this.maxHeap.push(this.minHeap.pop()!);
    }
  }

  findMedian(): number {
    if (this.maxHeap.size > this.minHeap.size) {
      return this.maxHeap.peek()!;
    }
    return (this.maxHeap.peek()! + this.minHeap.peek()!) / 2.0;
  }
}
