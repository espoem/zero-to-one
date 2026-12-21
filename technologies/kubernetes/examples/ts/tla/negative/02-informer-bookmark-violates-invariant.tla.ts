// Seeded-bug spec: the mutant lets a stale bookmark roll back the revision, so bookmarkRevisionIsMonotonic must fail (exit 12).
// Bounds: bookmarks resourceVersion in {99000, 105400}; at most 3 bookmark actions on one shared informer cache.
// Unmodeled: watch event deltas, LIST relists, DeltaFIFO compaction, multiple objects, and reconnect 410 handling.
// Implementation: technologies/kubernetes/examples/ts/lib/kubernetes-model.ts (InformerCache).
import { InformerCache, type K8sObject } from './mutants/informer-bookmark-bug.ts';

let cache = new InformerCache<K8sObject>([
  { apiVersion: 'v1', kind: 'Pod', metadata: { name: 'pod-1', namespace: 'default' } },
]);
let maxSeen: 0 | 99000 | 105400 = 0;
let steps: 0 | 1 | 2 | 3 = 0;

export const handleBookmark = (rv: 99000 | 105400) => {
  if (steps >= 3) return;
  cache.handleBookmark({ type: 'BOOKMARK', resourceVersion: String(rv) });
  if (rv > maxSeen) maxSeen = rv;
  steps = (steps + 1) as 0 | 1 | 2 | 3;
};

// Invariant: [Module 02 §3.3](../../../../modules/02-control-plane-internals.md#33-watch-bookmarks-kep-1040)
// The cached resourceVersion equals the highest bookmark revision observed and a stale bookmark never rolls it back, while cached objects remain present.
export const bookmarkRevisionIsMonotonic = (): boolean => {
  if (cache.currentResourceVersion !== maxSeen) return false;
  if (cache.size() !== 1) return false;
  return true;
};
