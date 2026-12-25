// Seeded-bug spec: the mutant differs in that a client that was away too long is not told (exit 12).
// Bounds: four events, a feed that keeps two of them, one client, at most two restarts of the server. Unmodeled: events that are on the way when the connection breaks, several servers with a feed of their own.
// Implementation: technologies/nestjs/examples/lib/12-event-feed.ts (startFeed, publish, resume).
import { publish, resume, startFeed, type Feed } from './mutants/12-event-feed-silent-gap.ts';

let feed: Feed<number> = startFeed(1);
// How many events there were in all runs, and how many of them the client knows.
let published = 0;
let known = 0;
let connected = true;
// What the client sends when it comes back.
let clientRun = 1;
let clientId = 0;

export const newEvent = () => {
  if (published === 4) return;
  published += 1;
  feed = publish(feed, published, 2);
  if (!connected) return;
  known += 1;
  clientId = feed.lastId;
};

export const connectionBreaks = () => {
  connected = false;
};

export const serverRestarts = () => {
  if (feed.run === 3) return;
  feed = startFeed(feed.run + 1);
  connected = false;
};

export const clientReturns = () => {
  if (connected) return;
  const missed = resume(feed, clientRun, clientId);
  // After "reload", the client asks for the whole state.
  known = missed === 'reload' ? published : known + missed.length;
  connected = true;
  clientRun = feed.run;
  clientId = feed.lastId;
};

// Invariant: [Module 12 §4](../../../modules/12-openapi-websockets-and-graphql.md#when-the-connection-breaks) — a connected client has every event, and none of them twice.
export const noGap = (): boolean => !connected || known === published;

// Invariant: [Module 12 §4](../../../modules/12-openapi-websockets-and-graphql.md#when-the-connection-breaks) — the feed keeps only the last events.
export const smallFeed = (): boolean => feed.events.length <= 2;
