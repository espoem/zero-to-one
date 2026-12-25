// Seeded bug: identical to ../../../lib/13-drain-gate.ts except that it lets work in while it is draining.
/** Counts the work of a process, so that it can stop without cutting anything. */
export interface Gate {
  readonly state: 'open' | 'draining' | 'closed';
  readonly active: number;
}

export const openGate: Gate = { state: 'open', active: 0 };

/** New work begins. `undefined` means that the process is about to stop. */
export function enter(gate: Gate): Gate | undefined {
  if (gate.state === 'closed') return undefined;
  return { ...gate, active: gate.active + 1 };
}

/** Some work has ended. The last one closes a gate that is draining. */
export function leave(gate: Gate): Gate {
  const active = gate.active - 1;
  return { active, state: gate.state === 'draining' && active === 0 ? 'closed' : gate.state };
}

/** The process has to stop. It closes at once if nothing is running. */
export function stop(gate: Gate): Gate {
  if (gate.state !== 'open') return gate;
  return { ...gate, state: gate.active === 0 ? 'closed' : 'draining' };
}
