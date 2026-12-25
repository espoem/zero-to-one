/** What a server does when it has to stop. */
export interface ServerState {
  /** The answer to the readiness check. Routers send new requests only to ready servers. */
  ready: boolean;
  /** The port is open. */
  listening: boolean;
  /** Requests that wait for their answer. */
  active: number;
  /** The connection to the database is open. */
  database: boolean;
}

/** `delayOver` comes a while after `signal`, when all routers have seen that the server is not ready. */
export type ServerEvent = 'signal' | 'delayOver' | 'requestStarts' | 'requestEnds';

export const running: ServerState = { ready: true, listening: true, active: 0, database: true };

export function nextServerState(state: ServerState, event: ServerEvent): ServerState {
  const next = { ...state };
  switch (event) {
    case 'signal':
      next.ready = false;
      next.listening = false;
      break;
    case 'delayOver':
      if (!state.ready) next.listening = false;
      break;
    case 'requestStarts':
      if (state.listening) next.active += 1;
      break;
    case 'requestEnds':
      if (state.active > 0) next.active -= 1;
      break;
  }
  // The last request closes the door behind it.
  if (!next.listening && next.active === 0) next.database = false;
  return next;
}
