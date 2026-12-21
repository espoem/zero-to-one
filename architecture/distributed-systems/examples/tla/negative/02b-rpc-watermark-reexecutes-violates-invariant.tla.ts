// Seeded failure: mutant drops the per-client GC watermark check, re-executing delayed duplicates after ack GC.
// Bounds: 1 client (id = 1); sequence numbers in {1, 2}; piggybacked acks in {0, 1, 2}; at most 4 RPC deliveries.
// Unmodeled: concurrent multi-client sessions, server crash-restart persistence, and payload variation checks.
import { CounterServer } from './mutants/02b-rpc-sessions-swim-no-watermark.ts';

let server = new CounterServer('dedupe-gc-watermark');
let steps = 0;
let seenFreshSeq1 = false;
let seenFreshSeq2 = false;
let distinctFreshCount = 0;

export function deliver(seq: 1 | 2, ack: 0 | 1 | 2): void {
  if (steps >= 4) return;
  if (ack >= seq) return;
  const beforeExec = server.executions;
  server.handle({ client: 1, seq, ack });
  if (server.executions > beforeExec) {
    if (seq === 1) seenFreshSeq1 = true;
    if (seq === 2) seenFreshSeq2 = true;
    distinctFreshCount = (seenFreshSeq1 ? 1 : 0) + (seenFreshSeq2 ? 1 : 0);
  }
  steps += 1;
}

// Invariant: [Module 02 §7](../../../modules/02-networks-rpc-and-failure-detection.md#7-at-most-once-execution-as-an-invariant)
// With a per-client GC watermark, delayed duplicates arriving after ack-driven GC never execute a
// second time; executions never exceed the count of distinct sequence numbers executed.
export function atMostOncePerSeq(): boolean {
  return server.executions === distinctFreshCount && server.counter === server.executions;
}
