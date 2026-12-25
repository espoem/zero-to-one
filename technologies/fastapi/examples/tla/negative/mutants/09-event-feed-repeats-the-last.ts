// Seeded bug: identical to ../../../lib/09-event-feed.ts except that it sends the last known event again.
export interface FeedEvent<T> {
  readonly id: number;
  readonly data: T;
}

/** The last events, at most `size` of them. The ids are 1, 2, 3, … without a gap. */
export interface Feed<T> {
  readonly size: number;
  readonly newest: number;
  readonly events: readonly FeedEvent<T>[];
}

export const newFeed = <T>(size: number): Feed<T> => ({ size, newest: 0, events: [] });

export function publish<T>(feed: Feed<T>, data: T): Feed<T> {
  const newest = feed.newest + 1;
  const events = [...feed.events, { id: newest, data }].slice(-feed.size);
  return { ...feed, newest, events };
}

/**
 * Everything after the last event that a client has seen. `'reload'` means that the feed no longer
 * has all of it, or that the id is newer than the feed.
 */
export function after<T>(feed: Feed<T>, seen: number): readonly FeedEvent<T>[] | 'reload' {
  const oldest = feed.newest - feed.events.length + 1;
  if (seen < oldest - 1 || seen > feed.newest) return 'reload';
  return feed.events.slice(Math.max(0, seen - oldest));
}
