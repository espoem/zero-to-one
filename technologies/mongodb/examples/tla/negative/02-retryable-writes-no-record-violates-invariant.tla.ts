// Seeded-bug spec: the mutant differs in that increment() does not look for a repeated number (exit 12).
// Bounds: two clients with one session each, at most two writes per client, at most two copies of a request on the way. Unmodeled: sessions that expire, failover to another member, and errors other than a lost reply.
// Implementation: technologies/mongodb/examples/lib/02-retryable-writes.ts (WriteServer).
import { WriteServerBug as WriteServer } from './mutants/02-retryable-writes-no-record.ts';

type Client = 0 | 1;

let server = new WriteServer();
let numbers: number[] = [0, 0];
let copies: number[] = [0, 0];
let confirmed: boolean[] = [true, true];
let arrived: boolean[] = [true, true];

export const startWrite = (client: Client) => {
  if (!confirmed[client] || numbers[client] === 2) return;
  numbers[client] = (numbers[client] as number) + 1;
  copies[client] = 1;
  confirmed[client] = false;
  arrived[client] = false;
};

// The client got no reply. It cannot know whether the request arrived.
export const retry = (client: Client) => {
  if (confirmed[client] || copies[client] === 2) return;
  copies[client] = (copies[client] as number) + 1;
};

export const arrive = (client: Client, replyIsLost: boolean) => {
  if (copies[client] === 0 || confirmed[client]) return;
  copies[client] = (copies[client] as number) - 1;
  server.increment(`${client}`, numbers[client] as number, 1);
  arrived[client] = true;
  if (!replyIsLost) confirmed[client] = true;
};

const count = (client: Client): number => (numbers[client] as number) - (arrived[client] ? 0 : 1);

// Invariant: [Module 02 §5](../../../modules/02-reading-and-writing.md#5-when-the-connection-breaks) — each write that arrived counts exactly once.
export const eachWriteCountsOnce = (): boolean => server.counter === count(0) + count(1);
