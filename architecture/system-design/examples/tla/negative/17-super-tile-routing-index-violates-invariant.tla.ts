// Seeded-bug spec: mutant violates superTileIndexDiscoverable with a seeded bug, so exit 12 is expected.
// Bounds: one navigator u1, origin (2,1,1), dest (2,2,2), chain length 3 to root (0,0,0), edge 'e1', at most 2 actions.
// Unmodeled: >1 navigator, deeper zoom >2, route updates/cancellation, and supersegment ETAs.
// Implementation: architecture/system-design/examples/lib/maps-models.ts (SuperTileRoutingIndex).
import { SuperTileRoutingIndex } from './mutants/super-tile-routing-index-bug.ts';

const index = new SuperTileRoutingIndex();
let registered = false;
let chainLength = 0;
let checked = false;
let violation = false;

export const registerNavigator = () => {
  if (registered) return;
  const chain = index.registerNavigator('u1', { z: 2, x: 1, y: 1 }, { z: 2, x: 2, y: 2 }, ['e1']);
  chainLength = chain.length;
  registered = true;
  if (chainLength !== 3 || index.storedTilesForUser('u1') !== 3) violation = true;
};

export const checkIncident = () => {
  if (!registered || checked) return;
  const candidates = index.findCandidateUsers({ z: 2, x: 1, y: 1 });
  const impacted = index.findImpactedUsers({ z: 2, x: 1, y: 1 }, 'e1');
  if (candidates.length !== 1 || candidates[0] !== 'u1') violation = true;
  if (impacted.length !== 1 || impacted[0] !== 'u1') violation = true;
  checked = true;
};

// Invariant: [Module 17 §4.3](../../../modules/17-google-maps.md#43-adaptive-eta-hierarchical-super-tile-indexing-and-websocket-push)
// Registering a navigator stores the enclosing super-tile chain and makes the navigator discoverable by incident prefilter and edge matching.
export const superTileIndexDiscoverable = (): boolean => {
  if (violation) return false;
  if (!registered) return true;
  if (chainLength !== 3 || index.storedTilesForUser('u1') !== 3) return false;
  if (!checked) return true;
  const candidates = index.findCandidateUsers({ z: 2, x: 1, y: 1 });
  const impacted = index.findImpactedUsers({ z: 2, x: 1, y: 1 }, 'e1');
  return (
    candidates.length === 1 &&
    candidates[0] === 'u1' &&
    impacted.length === 1 &&
    impacted[0] === 'u1'
  );
};
