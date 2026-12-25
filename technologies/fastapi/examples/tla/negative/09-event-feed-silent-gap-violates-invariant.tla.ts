// Seeded-bug spec: the mutant differs in that it does not notice that old events are gone (exit 12).
// Bounds: the feed keeps two events; at most five events; one client that reads at any moment and may lose an answer. Unmodeled: several clients, the content of a snapshot.
// Implementation: technologies/fastapi/examples/lib/09-event-feed.ts (publish, after).
import { after, newFeed, publish, type Feed } from './mutants/09-event-feed-silent-gap.ts';

let feed: Feed<number> = newFeed(2);
let seen = 0;
let known: number[] = [];

export const write = () => {
  if (feed.newest < 5) feed = publish(feed, feed.newest + 1);
};

/** The client asks for everything after its last id. With `lost`, the answer never arrives. */
export const read = (lost: boolean) => {
  const answer = after(feed, seen);
  if (lost) return;
  if (answer === 'reload') {
    // The snapshot contains the effect of all events up to now.
    known = Array.from({ length: feed.newest }, (_, i) => i + 1);
    seen = feed.newest;
    return;
  }
  for (const event of answer) {
    known = [...known, event.data];
    seen = event.id;
  }
};

// Invariant: [Module 09 §3](../../../modules/09-streaming-sse-and-websockets.md#3-continue-after-a-lost-connection) — the client knows every event up to its last id, each one once and in order.
export const nothingIsMissing = (): boolean =>
  known.length === seen && known.every((data, i) => data === i + 1);
