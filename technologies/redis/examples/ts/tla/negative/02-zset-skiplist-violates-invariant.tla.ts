// Seeded-bug spec: the mutant forgets to re-position an updated member, so skiplistOrderAndSpans must fail (exit 12).
// Bounds: members in {a, b}, scores in {1, 2, 3}, deterministic level-1 skiplist shape (rnd = 0.5), at most 4 actions per run. Unmodeled: multi-level spans, random level promotion, binary member bytes beyond ASCII, and large N.
// Implementation: technologies/redis/examples/ts/lib/zset.ts (SortedSet, zcmp).
import { SortedSet, zcmp } from './mutants/02-zset-bug.ts';

let z = new SortedSet(() => 0.5);
let steps = 0;
let consistent = true;
let expectedMembers: number = 0;

const observe = (): void => {
  const members = z.range(0, -1);
  if (members.length !== z.size) {
    consistent = false;
    return;
  }
  expectedMembers = members.length;
  for (let i = 0; i < members.length; i++) {
    const m = members[i]!;
    const byRank = z.byRank(i);
    if (!byRank || byRank.member !== m || z.score(m) !== byRank.score) {
      consistent = false;
      return;
    }
    if (i > 0) {
      const prev = members[i - 1]!;
      if (zcmp(z.score(prev)!, prev, z.score(m)!, m) >= 0) {
        consistent = false;
        return;
      }
    }
  }
  const rev = z.reverse();
  if (rev.length !== members.length) {
    consistent = false;
    return;
  }
  for (let i = 0; i < members.length; i++) {
    if (rev[i] !== members[members.length - 1 - i]) {
      consistent = false;
      return;
    }
  }
};

export const addA = () => {
  if (steps >= 4) return;
  z.add('a', 1);
  observe();
  steps += 1;
};

export const addB = () => {
  if (steps >= 4) return;
  z.add('b', 2);
  observe();
  steps += 1;
};

export const raiseA = () => {
  if (steps >= 4) return;
  z.add('a', 3);
  observe();
  steps += 1;
};

export const removeA = () => {
  if (steps >= 4) return;
  z.remove('a');
  observe();
  steps += 1;
};

export const removeB = () => {
  if (steps >= 4) return;
  z.remove('b');
  observe();
  steps += 1;
};

// Invariant: [Module 02 §3](../../../../modules/02-core-data-types-encodings-and-complexity.md#3-internal-encodings) — a sorted set orders members by (score, member bytes), and the span-augmented skiplist agrees with the member-to-score dictionary on size, rank, byRank and reverse traversal.
export const skiplistOrderAndSpans = (): boolean => consistent && expectedMembers >= 0;
