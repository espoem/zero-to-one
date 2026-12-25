export type Compare<T> = (a: T, b: T) => number;

type Leaf<T> = { items: T[] };
/** `sizes[i]` is the number of items below `children[i]`, `lowest[i]` the first of them. */
type Inner<T> = { children: Node<T>[]; sizes: number[]; lowest: T[] };
type Node<T> = Leaf<T> | Inner<T>;

/** A sorted collection without duplicates that knows the position of every item. */
export class RankedTree<T> {
  #root: Node<T> = { items: [] };
  #size = 0;
  readonly #compare: Compare<T>;
  readonly #capacity: number;

  constructor(compare: Compare<T>, capacity = 61) {
    if (capacity < 3) throw new RangeError('a node needs room for at least three entries');
    this.#compare = compare;
    this.#capacity = capacity;
  }

  get size(): number {
    return this.#size;
  }

  /** Returns false if the item was there before. */
  insert(item: T): boolean {
    const { added, right } = this.#insert(this.#root, item);
    if (right !== undefined) this.#root = this.#parentOf([this.#root, right]);
    if (added) this.#size += 1;
    return added;
  }

  /** Returns false if the item was not there. */
  delete(item: T): boolean {
    if (!this.#delete(this.#root, item)) return false;
    this.#size -= 1;
    while ('children' in this.#root && this.#root.children.length === 1) {
      this.#root = this.#root.children[0]!;
    }
    return true;
  }

  /** How many items come before this one, or undefined if the item is missing. */
  rankOf(item: T): number | undefined {
    let node = this.#root;
    let before = 0;
    // invariant: `before` items lie to the left of `node`, and the item can only be below `node`
    while ('children' in node) {
      const index = this.#childFor(node, item);
      for (let i = 0; i < index; i += 1) before += node.sizes[i]!;
      node = node.children[index]!;
    }
    const position = this.#firstNotBelow(node.items, item);
    const found = node.items[position];
    return found !== undefined && this.#compare(found, item) === 0 ? before + position : undefined;
  }

  /** The item at this position, counted from 0. */
  at(rank: number): T | undefined {
    if (rank < 0 || rank >= this.#size) return undefined;
    let node = this.#root;
    let left = rank;
    while ('children' in node) {
      let index = 0;
      while (left >= node.sizes[index]!) left -= node.sizes[index++]!;
      node = node.children[index]!;
    }
    return node.items[left];
  }

  #insert(node: Node<T>, item: T): { added: boolean; right?: Node<T> } {
    if ('items' in node) {
      const position = this.#firstNotBelow(node.items, item);
      const found = node.items[position];
      if (found !== undefined && this.#compare(found, item) === 0) return { added: false };
      node.items.splice(position, 0, item);
      if (node.items.length <= this.#capacity) return { added: true };
      return { added: true, right: { items: node.items.splice(node.items.length >> 1) } };
    }
    const index = this.#childFor(node, item);
    const child = node.children[index]!;
    const { added, right } = this.#insert(child, item);
    if (!added) return { added };
    this.#refresh(node, index);
    if (right === undefined) return { added };
    node.children.splice(index + 1, 0, right);
    node.sizes.splice(index + 1, 0, sizeOf(right));
    node.lowest.splice(index + 1, 0, lowestOf(right));
    if (node.children.length <= this.#capacity) return { added };
    const half = node.children.length >> 1;
    return {
      added,
      right: {
        children: node.children.splice(half),
        sizes: node.sizes.splice(half),
        lowest: node.lowest.splice(half),
      },
    };
  }

  #delete(node: Node<T>, item: T): boolean {
    if ('items' in node) {
      const position = this.#firstNotBelow(node.items, item);
      const found = node.items[position];
      if (found === undefined || this.#compare(found, item) !== 0) return false;
      node.items.splice(position, 1);
      return true;
    }
    const index = this.#childFor(node, item);
    if (!this.#delete(node.children[index]!, item)) return false;
    if (node.sizes[index] === 1) {
      node.children.splice(index, 1);
      node.sizes.splice(index, 1);
      node.lowest.splice(index, 1);
    } else {
      this.#refresh(node, index);
    }
    return true;
  }

  #parentOf(children: Node<T>[]): Inner<T> {
    return { children, sizes: children.map(sizeOf), lowest: children.map(lowestOf) };
  }

  #refresh(node: Inner<T>, index: number): void {
    node.sizes[index] = sizeOf(node.children[index]!);
    node.lowest[index] = lowestOf(node.children[index]!);
  }

  /** The last child that starts at or before the item, or the first child. */
  #childFor(node: Inner<T>, item: T): number {
    const next = node.lowest.findIndex((lowest) => this.#compare(lowest, item) > 0);
    if (next === -1) return node.children.length - 1;
    return Math.max(0, next - 1);
  }

  #firstNotBelow(items: T[], item: T): number {
    let low = 0;
    let high = items.length;
    // invariant: items before `low` are smaller, items from `high` on are not
    while (low < high) {
      const middle = (low + high) >> 1;
      if (this.#compare(items[middle]!, item) < 0) low = middle + 1;
      else high = middle;
    }
    return low;
  }
}

function sizeOf<T>(node: Node<T>): number {
  if ('items' in node) return node.items.length;
  return node.sizes.reduce((sum, size) => sum + size, 0);
}

function lowestOf<T>(node: Node<T>): T {
  return 'items' in node ? node.items[0]! : node.lowest[0]!;
}
