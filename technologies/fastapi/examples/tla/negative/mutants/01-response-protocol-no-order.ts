// Seeded bug: identical to ../../../lib/01-response-protocol.ts except that a body before the start is accepted.
/** What a server remembers about one response. */
export interface ResponseState {
  phase: 'waiting' | 'started' | 'complete';
  /** The bytes that `content-length` still promises; `undefined` without this header. */
  left: number | undefined;
}

export type Message =
  | { type: 'start'; length?: number }
  | { type: 'body'; size: number; more: boolean };

export const newResponse: ResponseState = { phase: 'waiting', left: undefined };

export class ProtocolError extends Error {}

/** Checks one message of the application and returns the next state. */
export function accept(state: ResponseState, message: Message): ResponseState {
  if (state.phase === 'complete') throw new ProtocolError('the response is already complete');
  if (state.phase === 'waiting') {
    if (message.type !== 'start') return { phase: 'waiting', left: undefined };
    return { phase: 'started', left: message.length };
  }
  if (message.type !== 'body') throw new ProtocolError('the response has already started');
  const left = state.left === undefined ? undefined : state.left - message.size;
  if (left !== undefined && left < 0) throw new ProtocolError('more bytes than promised');
  if (message.more) return { phase: 'started', left };
  if (left !== undefined && left > 0) throw new ProtocolError('fewer bytes than promised');
  return { phase: 'complete', left };
}

/** What the server can still do for the client after the application has failed. */
export function afterFailure(state: ResponseState): 'send 500' | 'close connection' | 'nothing' {
  if (state.phase === 'waiting') return 'send 500';
  return state.phase === 'started' ? 'close connection' : 'nothing';
}
