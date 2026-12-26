// Seeded-bug spec: a removed friend still gets the location (exit 12).
// Bounds: a viewer u1 and a moving user u2 who stay close to each other, at most 5 actions.
// Unmodeled: a removal that a gateway learns too late, several gateways, the TTL of the location cache, and distances (see 23-nearby-friends-pubsub-router).
// Implementation: architecture/system-design/examples/lib/nearby-friends-models.ts (NearbyFriendsPubSubRouter).
import { NearbyFriendsPubSubRouter } from './mutants/nearby-friends-keeps-subscription.ts';

let router = new NearbyFriendsPubSubRouter({ radiusMeters: 1000 });
router.connectClient({ userId: 'u2', lat: 0, lon: 0.001, friendIds: [], nowMs: 0 });
router.connectClient({ userId: 'u1', lat: 0, lon: 0, friendIds: [], nowMs: 0 });
let areFriends = false;
let steps = 0;
let wrongAudience = false;

export const addFriend = () => {
  if (steps >= 5) return;
  steps += 1;
  router.addFriend('u1', 'u2');
  areFriends = true;
};

export const removeFriend = () => {
  if (steps >= 5) return;
  steps += 1;
  router.removeFriend('u1', 'u2');
  areFriends = false;
};

/** The client was offline. The friend list may have changed in the meantime. */
export const reconnect = (withFriend: boolean) => {
  if (steps >= 5) return;
  steps += 1;
  const friendIds = withFriend ? ['u2'] : [];
  router.connectClient({ userId: 'u1', lat: 0, lon: 0, friendIds, nowMs: 0 });
  areFriends = withFriend;
};

export const move = () => {
  if (steps >= 5) return;
  steps += 1;
  const seen = router.publishLocationUpdate('u2', 0, 0.001, 0).length > 0;
  if (seen !== areFriends) wrongAudience = true;
};

// Invariant: [Module 23 §3.2](../../../modules/23-nearby-friends.md#32-dynamic-add--remove-friend-mutations)
// Exactly the current friends get the location, also after a removal and after a new connection with a shorter friend list.
export const onlyFriendsSeeTheLocation = (): boolean => !wrongAudience;
