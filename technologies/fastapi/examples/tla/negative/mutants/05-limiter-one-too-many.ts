// Seeded bug: identical to ../../../lib/05-limiter.ts except that it lets one more task in than the limit allows.
/** Who works and who waits, in the order of arrival. */
export interface Limiter {
  readonly limit: number;
  readonly active: readonly number[];
  readonly waiting: readonly number[];
}

export const newLimiter = (limit: number): Limiter => ({ limit, active: [], waiting: [] });

/** A task asks for a place. It starts at once or goes to the end of the queue. */
export function enter(state: Limiter, task: number): Limiter {
  if (state.active.length <= state.limit) return { ...state, active: [...state.active, task] };
  return { ...state, waiting: [...state.waiting, task] };
}

/** A task is finished, or it gives up while it waits. A free place goes to the first in the queue. */
export function leave(state: Limiter, task: number): Limiter {
  const active = state.active.filter((other) => other !== task);
  const waiting = state.waiting.filter((other) => other !== task);
  const next = waiting.slice(0, state.limit - active.length);
  return { ...state, active: [...active, ...next], waiting: waiting.slice(next.length) };
}
