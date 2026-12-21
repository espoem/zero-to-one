// Seeded-bug spec: mutant violates quadtreePreservesPoints with a seeded bug, so exit 12 is expected.
// Bounds: maxLeafCapacity 1, maxDepth 2, two points p1/p2, one k=2 nearest query, at most 3 steps.
// Unmodeled: >2 points, default capacity 100, geographic world wrap, and concurrent inserts.
// Implementation: architecture/system-design/examples/lib/proximity-models.ts (PointQuadtree).
import { PointQuadtree } from './mutants/point-quadtree-bug.ts';

let tree = new PointQuadtree({ maxLeafCapacity: 1, maxDepth: 2 });
let hasP1 = false;
let hasP2 = false;
let insertedCount = 0;
let queried = false;
let observedCount = 0;
let violation = false;

export const insert = (id: 'p1' | 'p2') => {
  if (insertedCount >= 2) return;
  if (id === 'p1') {
    if (hasP1) return;
    hasP1 = true;
  } else {
    if (hasP2) return;
    hasP2 = true;
  }
  tree.insert({
    id,
    name: id,
    lat: id === 'p1' ? 0 : 0.02,
    lon: id === 'p1' ? 0 : 0.02,
    category: 'c',
  });
  insertedCount += 1;
};

export const queryNearest = () => {
  if (insertedCount < 2 || queried) return;
  const res = tree.kNearest(0, 0, 2);
  observedCount = res.length;
  if (res.length > 2 || res.length !== insertedCount) violation = true;
  queried = true;
};

// Invariant: [Module 22 §3.4](../../../modules/22-proximity-service.md#34-option-4-in-memory-adaptive-point-quadtree-leaf--100-pois)
// Subdividing a leaf preserves every inserted point, so k=2 nearest returns both inserted points.
export const quadtreePreservesPoints = (): boolean => {
  if (violation) return false;
  if (!queried) return true;
  return observedCount === 2;
};
