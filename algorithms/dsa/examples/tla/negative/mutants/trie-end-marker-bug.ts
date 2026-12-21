// Seeded bug for the TLA-ts invariant check: search ignores the end marker, so every stored prefix reports as a word.
// Copied from ../../../lib/06-trees-and-heaps.ts; only the marked defect differs.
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
    return this.walk(word) !== null;
  }

  startsWith(prefix: string): boolean {
    return this.walk(prefix) !== null;
  }
}
