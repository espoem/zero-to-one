// Seeded-bug spec: the mutant near cache ignores pending invalidations, so pendingRulePreventsStaleInstall must fail (exit 12).
// Bounds: one key 'k', one cached value 'v1', at most 4 actions per run. Unmodeled: multiple keys, multiple in-flight reads, RESP2 redirect vs RESP3 push transport details, and a reply that is lost with the connection.
// Implementation: technologies/redis/examples/ts/lib/nearcache.ts (NearCache).
import { NearCache } from './mutants/04-nearcache-bug.ts';

let client = new NearCache(true);
let seq = 0;
let invalidatedWhilePending = false;
let replyGot = false;
let staleCached = false;
let cacheHas = false;
let steps = 0;

export const beginRead = () => {
  if (steps >= 4 || seq !== 0) return;
  seq = client.beginRead('k');
  invalidatedWhilePending = false;
  steps += 1;
};

export const invalidate = () => {
  if (steps >= 4) return;
  client.onMessage({ kind: 'invalidate', keys: ['k'] });
  if (seq !== 0 && !replyGot) invalidatedWhilePending = true;
  cacheHas = client.cache.has('k');
  steps += 1;
};

/** After a loss of the connection, invalidations may be missing, so an open read counts as stale. */
export const disconnect = () => {
  if (steps >= 4) return;
  client.onDisconnect();
  if (seq !== 0 && !replyGot) invalidatedWhilePending = true;
  cacheHas = client.cache.has('k');
  if (cacheHas) staleCached = true;
  steps += 1;
};

export const deliverReply = () => {
  if (steps >= 4 || seq === 0 || replyGot) return;
  client.onMessage({ kind: 'reply', key: 'k', value: 'v1', seq });
  replyGot = true;
  cacheHas = client.cache.has('k');
  if (cacheHas && invalidatedWhilePending) staleCached = true;
  steps += 1;
};

// Invariant: [Module 04 §5](../../../../modules/04-caching-patterns.md#5-server-assisted-client-side-caching) — with the pending rule, an invalidation received before the matching reply arrives prevents that stale reply from being installed, so an invalidated key is never present in the near cache.
export const pendingRulePreventsStaleInstall = (): boolean =>
  !staleCached && !(invalidatedWhilePending && cacheHas);
