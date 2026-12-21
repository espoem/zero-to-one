// Seeded-bug spec: mutant violates pubsubExitNotifiedOnce with a seeded bug, so exit 12 is expected.
// Bounds: two users u1 (viewer at 0,0) and u2 (friend), radius/exit 1000 m, near lon 0.001, far lon 0.02, at most 3 route actions.
// Unmodeled: >2 users, TTL expiry during updates, dynamic friend add/remove, history persistence, and clock skew.
// Implementation: architecture/system-design/examples/lib/nearby-friends-models.ts (NearbyFriendsPubSubRouter).
import { NearbyFriendsPubSubRouter } from './mutants/nearby-friends-pubsub-router-bug.ts';

const router = new NearbyFriendsPubSubRouter({
  radiusMeters: 1000,
  exitRadiusMeters: 1000,
  ttlMs: 600000,
});
let connected = false;
let movedFar = false;
let farNotifiedAgain = false;
let violation = false;

export const connectBoth = () => {
  if (connected) return;
  router.connectClient({ userId: 'u2', lat: 0, lon: 0.001, friendIds: [], nowMs: 0 });
  const initial = router.connectClient({
    userId: 'u1',
    lat: 0,
    lon: 0,
    friendIds: ['u2'],
    nowMs: 0,
  });
  if (
    initial.length !== 1 ||
    initial[0]!.friendId !== 'u2' ||
    initial[0]!.type !== 'NEARBY_UPDATE'
  ) {
    violation = true;
  }
  connected = true;
};

export const moveFriendFar = () => {
  if (!connected || movedFar) return;
  const delivered = router.publishLocationUpdate('u2', 0, 0.02, 0);
  let left = 0;
  for (const msg of delivered) {
    if (msg.recipientUserId === 'u1' && msg.friendId === 'u2' && msg.type === 'LEFT_RADIUS') {
      left += 1;
    }
  }
  if (left !== 1) violation = true;
  movedFar = true;
};

export const moveFriendFarAgain = () => {
  if (!connected || !movedFar || farNotifiedAgain) return;
  const delivered = router.publishLocationUpdate('u2', 0, 0.02, 0);
  if (delivered.length > 0) violation = true;
  farNotifiedAgain = true;
};

// Invariant: [Module 23 §3.1](../../../modules/23-nearby-friends.md#31-websocket-client-initialization--periodic-30-second-update-flow)
// A visible friend receives one LEFT_RADIUS exit notice and is not re-notified while already outside the radius.
export const pubsubExitNotifiedOnce = (): boolean => !violation;
