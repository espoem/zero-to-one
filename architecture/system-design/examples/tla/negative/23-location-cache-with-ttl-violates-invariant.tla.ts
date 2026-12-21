// Seeded-bug spec: mutant violates locationTtlHonoured with a seeded bug, so exit 12 is expected.
// Bounds: one user 'u1', TTL 1000 ms, clock advance 500|1000 ms, at most 5 steps.
// Unmodeled: multi-user MGET ordering, clock skew, Redis lazy expiration internals, and memory limits.
// Implementation: architecture/system-design/examples/lib/nearby-friends-models.ts (LocationCacheWithTtl).
import { FakeClock } from '../../lib/system-design-models.ts';
import { LocationCacheWithTtl } from './mutants/location-cache-with-ttl-bug.ts';

const clock = new FakeClock(0);
const cache = new LocationCacheWithTtl(1000);
let steps = 0;
let hasEntry = false;
let lastSetAt = 0;
let violation = false;

export const setLocation = () => {
  if (steps >= 5) return;
  cache.setLocation('u1', 0, 0, clock.now());
  hasEntry = true;
  lastSetAt = clock.now();
  steps += 1;
};

export const getLocation = () => {
  if (steps >= 5) return;
  const loc = cache.getLocation('u1', clock.now());
  if (!hasEntry) {
    if (loc !== null) violation = true;
  } else if (clock.now() >= lastSetAt + 1000) {
    if (loc !== null) violation = true;
  } else if (loc === null) {
    violation = true;
  }
  steps += 1;
};

export const advanceClock = (ms: 500 | 1000) => {
  if (steps >= 5) return;
  clock.advance(ms);
  steps += 1;
};

// Invariant: [Module 23 §2.2](../../../modules/23-nearby-friends.md#22-component-responsibilities-and-data-models)
// Entries are visible before expiresAt and lazily expire to null at or after updatedAt + ttlMs.
export const locationTtlHonoured = (): boolean => !violation;
