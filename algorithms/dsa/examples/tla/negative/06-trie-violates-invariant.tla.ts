// Seeded-bug spec: search ignores the end marker, so every stored prefix reports as a word, so membershipMatchesModel must be violated (exit 12).
// Bounds: inserted words in {"a", "b", "ab"}, at most 3 inserts; queries over {"", "a", "b", "ab", "ba"}.
// Unmodeled: deletion (not implemented), Unicode code points outside the two-letter alphabet.
// Implementation: algorithms/dsa/examples/lib/06-trees-and-heaps.ts (Trie).
import { Trie } from './mutants/trie-end-marker-bug.ts';

let trie = new Trie();
let words: string[] = [];
let steps = 0;

export const insert = (word: 'a' | 'b' | 'ab') => {
  if (steps >= 3) return;
  trie.insert(word);
  if (!words.includes(word)) words = [...words, word];
  steps += 1;
};

// Invariant: [Module 06 §5](../../../modules/06-trees-heaps-and-priority-queues.md#5-tries-prefix-trees) — a word is present exactly when its path ends on an end-marked node,
// and a prefix is present exactly when some inserted word starts with it.
export const membershipMatchesModel = (): boolean =>
  ['a', 'b', 'ab', 'ba'].every(
    (q) =>
      trie.search(q) === words.includes(q) &&
      trie.startsWith(q) === words.some((w) => w.startsWith(q)),
  );
