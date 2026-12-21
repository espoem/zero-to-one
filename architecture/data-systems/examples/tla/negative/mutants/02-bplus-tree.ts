/**
 * B+Tree Implementation:
 * Order M: Maximum M children per internal node, maximum M-1 keys per node.
 * Leaf nodes maintain a right-sibling pointer for sequential range scans.
 */
export interface BPlusNode<K> {
  isLeaf: boolean;
  keys: K[];
}

export interface InternalNode<K> extends BPlusNode<K> {
  isLeaf: false;
  children: BPlusNode<K>[];
}

export interface LeafNode<K, V> extends BPlusNode<K> {
  isLeaf: true;
  values: V[];
  next: LeafNode<K, V> | null;
}

export class BPlusTree<K extends string | number, V> {
  readonly order: number;
  root: BPlusNode<K>;

  constructor(order = 4) {
    if (order < 3) throw new Error('B+Tree order must be at least 3');
    this.order = order;
    this.root = { isLeaf: true, keys: [], values: [], next: null } as LeafNode<K, V>;
  }

  get(key: K): V | null {
    let curr = this.root;
    while (!curr.isLeaf) {
      const internal = curr as InternalNode<K>;
      let idx = 0;
      while (idx < internal.keys.length && key >= internal.keys[idx]!) {
        idx++;
      }
      curr = internal.children[idx]!;
    }

    const leaf = curr as LeafNode<K, V>;
    const idx = leaf.keys.indexOf(key);
    return idx !== -1 ? leaf.values[idx]! : null;
  }

  insert(key: K, value: V): void {
    const split = this.insertInternal(this.root, key, value);
    if (split) {
      // Root split
      const newRoot: InternalNode<K> = {
        isLeaf: false,
        keys: [split.promotedKey],
        children: [this.root, split.newNode],
      };
      this.root = newRoot;
    }
  }

  private insertInternal(
    node: BPlusNode<K>,
    key: K,
    value: V,
  ): { promotedKey: K; newNode: BPlusNode<K> } | null {
    if (node.isLeaf) {
      const leaf = node as LeafNode<K, V>;
      let idx = 0;
      while (idx < leaf.keys.length && leaf.keys[idx]! < key) {
        idx++;
      }

      if (idx < leaf.keys.length && leaf.keys[idx] === key) {
        // Update existing key
        leaf.values[idx] = value;
        return null;
      }

      leaf.keys.splice(idx, 0, key);
      leaf.values.splice(idx, 0, value);

      if (leaf.keys.length < this.order) {
        return null;
      }

      // Split leaf
      const mid = Math.floor(leaf.keys.length / 2);
      const rightLeaf: LeafNode<K, V> = {
        isLeaf: true,
        keys: leaf.keys.splice(mid),
        values: leaf.values.splice(mid),
        next: leaf.next,
      };
      // Seeded bug: omit leaf right-sibling pointer link on split

      return { promotedKey: rightLeaf.keys[0]!, newNode: rightLeaf };
    } else {
      const internal = node as InternalNode<K>;
      let idx = 0;
      while (idx < internal.keys.length && key >= internal.keys[idx]!) {
        idx++;
      }

      const childSplit = this.insertInternal(internal.children[idx]!, key, value);
      if (!childSplit) return null;

      internal.keys.splice(idx, 0, childSplit.promotedKey);
      internal.children.splice(idx + 1, 0, childSplit.newNode);

      if (internal.children.length <= this.order) {
        return null;
      }

      // Split internal node
      const mid = Math.floor(internal.keys.length / 2);
      const promotedKey = internal.keys[mid]!;

      const rightInternal: InternalNode<K> = {
        isLeaf: false,
        keys: internal.keys.splice(mid + 1),
        children: internal.children.splice(mid + 1),
      };
      internal.keys.pop(); // Remove promoted key from left node

      return { promotedKey, newNode: rightInternal };
    }
  }

  rangeScan(startKey: K, endKey: K): { key: K; value: V }[] {
    let curr = this.root;
    while (!curr.isLeaf) {
      const internal = curr as InternalNode<K>;
      let idx = 0;
      while (idx < internal.keys.length && startKey >= internal.keys[idx]!) {
        idx++;
      }
      curr = internal.children[idx]!;
    }

    const results: { key: K; value: V }[] = [];
    let leaf: LeafNode<K, V> | null = curr as LeafNode<K, V>;

    while (leaf !== null) {
      for (let i = 0; i < leaf.keys.length; i++) {
        const k = leaf.keys[i]!;
        if (k >= startKey && k <= endKey) {
          results.push({ key: k, value: leaf.values[i]! });
        } else if (k > endKey) {
          return results;
        }
      }
      leaf = leaf.next;
    }

    return results;
  }
}
