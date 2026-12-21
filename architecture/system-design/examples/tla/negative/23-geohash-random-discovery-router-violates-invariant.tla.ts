// Seeded-bug spec: mutant violates randomDiscoveryNineCellBoundary with a seeded bug, so exit 12 is expected.
// Bounds: precision 5, radius 1000 m, recipient at (0.042,0.042) cell s0000, sender (0.044,0.044) cell s0003, one register+broadcast.
// Unmodeled: >1 recipient, opt-out changes, large radius, and many geohash cells.
// Implementation: architecture/system-design/examples/lib/nearby-friends-models.ts (GeohashRandomDiscoveryRouter).
import { GeohashRandomDiscoveryRouter } from './mutants/geohash-random-discovery-router-bug.ts';

const router = new GeohashRandomDiscoveryRouter({ precision: 5, radiusMeters: 1000 });
let registered = false;
let broadcasted = false;
let recipientMode: 'nine' | 'center' = 'center';
let deliveredToRecipient = false;
let violation = false;

export const registerRecipient = (mode: 'nine' | 'center') => {
  if (registered) return;
  router.registerOptInUser('rec', 0.042, 0.042, {
    subscribeNineCellNeighbors: mode === 'nine',
  });
  recipientMode = mode;
  registered = true;
};

export const broadcastSender = () => {
  if (!registered || broadcasted) return;
  const delivered = router.broadcastRandomLocation('send', 0.044, 0.044);
  let found = false;
  for (const match of delivered) {
    if (match.recipientId === 'rec' && match.distanceMeters <= 1000) found = true;
  }
  deliveredToRecipient = found;
  if (modeExpected() !== found) violation = true;
  broadcasted = true;
};

const modeExpected = (): boolean => recipientMode === 'nine';

// Invariant: [Module 23 §5.2](../../../modules/23-nearby-friends.md#52-nearby-random-person-discovery-via-9-cell-geohash-pubsub-pools)
// Nine-cell subscription receives the in-radius cross-border sender; center-only subscription does not.
export const randomDiscoveryNineCellBoundary = (): boolean => {
  if (violation) return false;
  if (!broadcasted) return true;
  return deliveredToRecipient === (recipientMode === 'nine');
};
