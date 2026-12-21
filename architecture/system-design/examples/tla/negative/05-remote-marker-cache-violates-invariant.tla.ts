// Seeded-bug spec: mutant violates remoteMarkerRoutesUntilCurrent with a seeded bug, so exit 12 is expected.
// Bounds: one key 'k', master versions 1|2 with values v1|v2, replica delivery versions 0|1|2, at most 5 actions.
// Unmodeled: multiple keys, marker eviction, structured-value cloning/comparators, and concurrent updates.
// Implementation: architecture/system-design/examples/lib/system-design-models.ts (RemoteMarkerCache).
import { RemoteMarkerCache } from './mutants/remote-marker-cache-bug.ts';

const cache = new RemoteMarkerCache<string>();
cache.updateInMaster('k', 'v1');
cache.updateInMaster('k', 'v2');
const masterVersion = 2;
const masterValue = 'v2';
let replicaVersion = -1;
let steps = 0;
let violation = false;

export const replicate = (version: 0 | 1 | 2) => {
  if (steps >= 5) return;
  const value = version === 0 ? 'v0' : version === 1 ? 'v1' : 'v2';
  const caughtUp = cache.replicateToReplica('k', value, version);
  if (version > replicaVersion) replicaVersion = version;
  if (caughtUp !== (version === masterVersion)) violation = true;
  steps += 1;
};

export const read = () => {
  if (steps >= 5) return;
  const res = cache.read('k');
  const markerExpected = replicaVersion < masterVersion;
  if (markerExpected) {
    if (!res.routedToMaster || res.value !== masterValue) violation = true;
  } else if (res.routedToMaster || res.value !== masterValue) {
    violation = true;
  }
  steps += 1;
};

// Invariant: [Module 05 §3.2](../../../modules/05-caching-strategies-and-invalidation.md#32-cache-aside-stale-write-race-condition)
// While the replica lags the master version, reads route to the master and return the latest master value.
export const remoteMarkerRoutesUntilCurrent = (): boolean => !violation;
