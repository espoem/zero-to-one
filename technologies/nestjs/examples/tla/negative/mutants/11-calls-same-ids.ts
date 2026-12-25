/** The open calls of one client. All of them share one connection. */
export interface Calls {
  lastId: number;
  waiting: readonly number[];
}

export const noCalls: Calls = { lastId: 0, waiting: [] };

/** The ID travels with the request, and the answer brings it back. */
export function begin(calls: Calls): { calls: Calls; id: number } {
  const id = calls.lastId + 1;
  return { calls: { lastId: id, waiting: [...calls.waiting, id] }, id };
}

/** An answer or a timeout. `known` is false if the call has ended before: ignore the answer. */
export function finish(calls: Calls, id: number): { calls: Calls; known: boolean } {
  if (!calls.waiting.includes(id)) return { calls, known: false };
  return {
    calls: { ...calls, waiting: calls.waiting.filter((other) => other !== id) },
    known: true,
  };
}

/** The connection is gone. All `lost` calls end with an error. */
export function disconnect(calls: Calls): { calls: Calls; lost: readonly number[] } {
  return { calls: { lastId: 0, waiting: [] }, lost: calls.waiting };
}
