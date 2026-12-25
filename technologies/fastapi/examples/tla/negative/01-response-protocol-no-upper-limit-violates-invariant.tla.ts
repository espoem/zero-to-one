// Seeded-bug spec: the mutant differs in that nobody checks for too many bytes (exit 12).
// Bounds: one response; the promised length is 0 to 2 or missing; each body has 0 to 2 bytes; at most three bytes are sent. Unmodeled: header values, trailers, HEAD requests, a client that goes away.
// Implementation: technologies/fastapi/examples/lib/01-response-protocol.ts (accept).
import {
  accept,
  newResponse,
  ProtocolError,
  type Message,
  type ResponseState,
} from './mutants/01-response-protocol-no-upper-limit.ts';

let state: ResponseState = newResponse;
let promised: number | 'none' = 'none';
let starts = 0;
let sent = 0;

function send(message: Message): boolean {
  try {
    state = accept(state, message);
    return true;
  } catch (error) {
    if (error instanceof ProtocolError) return false;
    throw error;
  }
}

export const start = (length: 0 | 1 | 2 | undefined) => {
  if (starts === 2) return;
  if (!send(length === undefined ? { type: 'start' } : { type: 'start', length })) return;
  starts += 1;
  promised = length ?? 'none';
};

export const body = (size: 0 | 1 | 2, more: boolean) => {
  if (sent + size > 3) return;
  if (send({ type: 'body', size, more })) sent += size;
};

// Invariant: [Module 01 §4](../../../modules/01-asgi-and-the-request-path.md#4-the-order-of-messages) — the status and the headers go out at most once, and no byte goes out before them.
export const startsOnce = (): boolean => starts <= 1 && (sent === 0 || starts === 1);

// Invariant: [Module 01 §4](../../../modules/01-asgi-and-the-request-path.md#4-the-order-of-messages) — the client never gets more bytes than the header promises.
export const neverTooLong = (): boolean => promised === 'none' || sent <= promised;

// Invariant: [Module 01 §4](../../../modules/01-asgi-and-the-request-path.md#4-the-order-of-messages) — a complete response has as many bytes as the header promises.
export const completeMeansWhole = (): boolean =>
  state.phase !== 'complete' || promised === 'none' || sent === promised;
