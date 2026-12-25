/** The last events of a feed, for clients that lose the connection for a moment. */
export interface Feed<T> {
  /** A new number after each start of the server, because the IDs begin again. */
  run: number;
  lastId: number;
  events: ReadonlyArray<{ id: number; data: T }>;
}

export function startFeed<T>(run: number): Feed<T> {
  return { run, lastId: 0, events: [] };
}

export function publish<T>(feed: Feed<T>, data: T, keep: number): Feed<T> {
  const id = feed.lastId + 1;
  return { ...feed, lastId: id, events: [...feed.events, { id, data }].slice(-keep * 2) };
}

/** The events that a client has missed. `reload` means: the feed does not know them any more. */
export function resume<T>(feed: Feed<T>, run: number, seen: number): Feed<T>['events'] | 'reload' {
  const oldest = feed.lastId - feed.events.length + 1;
  if (run !== feed.run || seen + 1 < oldest) return 'reload';
  return feed.events.filter((event) => event.id > seen);
}
