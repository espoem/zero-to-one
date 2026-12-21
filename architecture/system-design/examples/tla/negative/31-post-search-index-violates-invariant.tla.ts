// Seeded-bug spec: mutant violates postIndexWritesOnlyOnMilestones with a seeded bug, so exit 12 is expected.
// Bounds: one post p1 with keyword 'hello', up to 3 likes, one top-K query, at most 5 steps.
// Unmodeled: multi-keyword phrase queries, deletion/edits, concurrent like writes, and cold keyword storage.
// Implementation: architecture/system-design/examples/lib/hello-interview-models.ts (PostSearchIndex).
import { PostSearchIndex } from './mutants/post-search-index-bug.ts';

const index = new PostSearchIndex();
let steps = 0;
let added = false;
let likes = 0;
let queried = false;
let violation = false;

export const addPost = () => {
  if (added || steps >= 5) return;
  index.addPost('p1', 'hello world');
  added = true;
  steps += 1;
};

export const likePost = () => {
  if (!added || likes >= 3 || steps >= 5) return;
  index.like('p1');
  likes += 1;
  steps += 1;
};

export const queryTop = () => {
  if (!added || queried || steps >= 5) return;
  const res = index.queryTopK('hello', 1);
  if (res.length !== 1 || res[0] !== 'p1') violation = true;
  queried = true;
  steps += 1;
};

// Invariant: [Module 31 §5.1](../../../modules/31-canonical-designs-v-production-deltas.md#51-dual-ordering-and-the-like-update-problem)
// Exact likes are tracked and index writes occur only on power-of-two milestone crossings (0->1->2->4...), not every like.
export const postIndexWritesOnlyOnMilestones = (): boolean => {
  if (violation) return false;
  if (!added) return true;
  const expectedWrites = likes === 0 ? 0 : likes === 1 ? 1 : 2;
  return index.likesOf('p1') === likes && index.indexWriteCount() === expectedWrites;
};
