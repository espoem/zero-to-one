// Seeded-bug spec: mutant violates semanticCacheRevocationBlocksHit with a seeded bug, so exit 12 is expected.
// Bounds: one tenant 'a' query and embedding [1,0], TTL 1000 ms at clock 0, one put, one provenance revoke, one lookup.
// Unmodeled: SHA-256 key hashing (core uses injective payload key), cosine similarity thresholds, other tenants, and read guards.
// Implementation: architecture/system-design/examples/lib/reliable-ai-core.ts (SemanticCacheGuard; SHA-256 adapter in reliable-ai-models.ts).
import { SemanticCacheGuard } from './mutants/semantic-cache-guard-bug.ts';

const cache = new SemanticCacheGuard<string>({
  similarityThreshold: 0.9,
  defaultTtlMs: 1000,
  nowMs: () => 0,
});
const request = {
  queryText: 'cancel order 1',
  embedding: [1, 0],
  provenance: {
    tenantId: 'a',
    promptVersion: 'p1',
    modelId: 'm1',
    schemaHash: 's1',
    locale: 'en',
  },
};
let putDone = false;
let revokedCount = 0;
let lookedUp = false;
let violation = false;

export const putEntry = () => {
  if (putDone) return;
  cache.put(request, 'v1');
  putDone = true;
};

export const revoke = () => {
  if (!putDone || revokedCount > 0) return;
  revokedCount = cache.revokeByProvenance({ tenantId: 'a' });
  if (revokedCount !== 1) violation = true;
};

export const lookup = () => {
  if (!putDone || revokedCount === 0 || lookedUp) return;
  const res = cache.lookup(request);
  if (res.hit) violation = true;
  lookedUp = true;
};

// Invariant: [Module 25 §4.2](../../../modules/25-reliable-ai-systems.md#42-exact-caching-provider-prefix-caching-and-the-semantic-cache-false-hit--poisoning-trap)
// Provenance revocation poisons the entry so guarded exact and semantic lookups both miss.
export const semanticCacheRevocationBlocksHit = (): boolean => {
  if (violation) return false;
  if (!lookedUp) return revokedCount === 0 || revokedCount === 1;
  return revokedCount === 1;
};
