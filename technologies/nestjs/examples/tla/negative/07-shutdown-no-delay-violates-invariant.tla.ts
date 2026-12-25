// Seeded-bug spec: the mutant differs in that the port closes with the signal and not after the delay (exit 12).
// Bounds: one server, one router, at most two requests at once; signal, router check, end of the delay and requests in any order. Unmodeled: time itself (the delay ends only after the router has checked), a forced kill after the grace period.
// Implementation: technologies/nestjs/examples/lib/07-shutdown.ts (nextServerState).
import { nextServerState, running, type ServerState } from './mutants/07-shutdown-no-delay.ts';

let server: ServerState = running;
let routed = true;
let refused = false;

export const signal = () => {
  server = nextServerState(server, 'signal');
};

export const routerChecks = () => {
  routed = server.ready;
};

export const delayOver = () => {
  if (routed) return;
  server = nextServerState(server, 'delayOver');
};

export const requestStarts = () => {
  if (!routed || server.active === 2) return;
  if (!server.listening) refused = true;
  server = nextServerState(server, 'requestStarts');
};

export const requestEnds = () => {
  server = nextServerState(server, 'requestEnds');
};

// Invariant: [Module 07 §5](../../../modules/07-configuration-logging-and-lifecycle.md#5-stop-without-losing-requests) — no request loses its database.
export const requestsHaveTheirDatabase = (): boolean => server.active === 0 || server.database;

// Invariant: [Module 07 §5](../../../modules/07-configuration-logging-and-lifecycle.md#5-stop-without-losing-requests) — a router never sends a request to a closed port.
export const noRequestIsRefused = (): boolean => !refused;
