// Seeded-bug spec: the mutant accepts the write of a holder whose lock has expired (exit 12).
// Bounds: two clients, each takes the lock at most twice, times 0..4, a lifetime of 1. Unmodeled: a server that loses the lock in a failover, clocks that jump, and more than one resource.
// Implementation: technologies/valkey/examples/lib/07-fenced-lock.ts (FencedLock, FencedResource).
import {
  FencedLock,
  FencedResourceBug as FencedResource,
} from './mutants/07-fenced-lock-no-fence.ts';

type Client = 0 | 1;

let lock = new FencedLock();
let resource = new FencedResource<number>();
let now = 0;
let tokens: number[] = [0, 0];
let turns: number[] = [0, 0];
let newestWriter = 0;

export const timePasses = () => {
  if (now < 4) now += 1;
};

export const acquire = (client: Client) => {
  if (tokens[client] !== 0 || (turns[client] as number) >= 2) return;
  const token = lock.acquire(now, 1);
  if (token === undefined) return;
  tokens[client] = token;
  turns[client] = (turns[client] as number) + 1;
};

// The client does not look at the time: it may have slept between the check and the write.
export const write = (client: Client) => {
  const token = tokens[client] as number;
  if (token === 0) return;
  resource.write(token, token);
  if (token > newestWriter) newestWriter = token;
};

export const release = (client: Client) => {
  const token = tokens[client] as number;
  if (token === 0) return;
  lock.release(token, now);
  tokens[client] = 0;
};

// Invariant: [Module 07 §2](../../../modules/07-locks-rate-limits-and-idempotency.md#2-the-holder-that-sleeps) — the value comes from the newest holder that has written.
export const noOldHolderOverwrites = (): boolean => (resource.value ?? 0) === newestWriter;
