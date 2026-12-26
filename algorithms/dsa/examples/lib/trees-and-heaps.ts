// Standard Min-Heap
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

// Binary Tree Node for Morris Traversal
export class TreeNode<T> {
  val: T;
  left: TreeNode<T> | null = null;
  right: TreeNode<T> | null = null;

  constructor(val: T) {
    this.val = val;
  }
}

// Morris In-Order Traversal (O(1) Auxiliary Space)
export function morrisInOrder<T>(root: TreeNode<T> | null): T[] {
  const result: T[] = [];
  let curr = root;

  while (curr !== null) {
    if (curr.left === null) {
      result.push(curr.val);
      curr = curr.right;
    } else {
      // Find in-order predecessor
      let pred = curr.left;
      while (pred.right !== null && pred.right !== curr) {
        pred = pred.right;
      }

      if (pred.right === null) {
        // Thread creation
        pred.right = curr;
        curr = curr.left;
      } else {
        // Thread destruction
        pred.right = null;
        result.push(curr.val);
        curr = curr.right;
      }
    }
  }

  return result;
}

// Two-Heaps Running Median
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
    } else if (this.minHeap.size > this.maxHeap.size) {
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

// Fenwick Tree (Binary Indexed Tree)
export class FenwickTree {
  private tree: number[];

  constructor(size: number) {
    this.tree = new Array(size + 1).fill(0);
  }

  add(index: number, delta: number): void {
    let i = index + 1; // 1-indexed internally
    while (i < this.tree.length) {
      this.tree[i]! += delta;
      i += i & -i; // i + lowbit(i)
    }
  }

  prefixSum(index: number): number {
    let sum = 0;
    let i = index + 1;
    while (i > 0) {
      sum += this.tree[i]!;
      i -= i & -i; // i - lowbit(i)
    }
    return sum;
  }

  rangeSum(left: number, right: number): number {
    return this.prefixSum(right) - (left > 0 ? this.prefixSum(left - 1) : 0);
  }
}

// Trie (Prefix Tree)
export class Trie {
  private children = new Map<string, Trie>();
  private isEnd = false;

  /** Walk `s` from this node; `null` when the path leaves the trie. */
  private walk(s: string): Trie | null {
    return Array.from(s).reduce<Trie | null>(
      (node, char) => node?.children.get(char) ?? null,
      this,
    );
  }

  /** The child for `char`, created when missing. */
  private childFor(char: string): Trie {
    let child = this.children.get(char);
    if (!child) {
      child = new Trie();
      this.children.set(char, child);
    }
    return child;
  }

  insert(word: string): void {
    Array.from(word).reduce<Trie>((node, char) => node.childFor(char), this).isEnd = true;
  }

  search(word: string): boolean {
    return this.walk(word)?.isEnd ?? false;
  }

  startsWith(prefix: string): boolean {
    return this.walk(prefix) !== null;
  }
}

/** The k largest values of a stream, largest first. Keeps at most k values in memory. */
export function largestK(values: Iterable<number>, k: number): number[] {
  if (!Number.isInteger(k) || k < 0) throw new RangeError('k must be a non-negative integer');
  const kept = new MinHeap<number>();
  for (const value of values) {
    if (kept.size < k) {
      kept.push(value);
    } else if (k > 0 && value > kept.peek()!) {
      kept.pop();
      kept.push(value);
    }
  }
  const ascending: number[] = [];
  while (kept.size > 0) ascending.push(kept.pop()!);
  return ascending.reverse();
}

/** Merges sorted lists. Equal values keep the order of the lists. */
export function mergeSorted(lists: readonly (readonly number[])[]): number[] {
  type Head = { value: number; list: number; next: number };
  const heads = new MinHeap<Head>((a, b) => a.value - b.value || a.list - b.list);
  const pushHead = (list: number, position: number) => {
    const value = lists[list]![position];
    if (value !== undefined) heads.push({ value, list, next: position + 1 });
  };
  lists.forEach((_, list) => pushHead(list, 0));

  const merged: number[] = [];
  while (heads.size > 0) {
    const { value, list, next } = heads.pop()!;
    merged.push(value);
    pushHead(list, next);
  }
  return merged;
}
