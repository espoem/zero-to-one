// Seeded-bug spec: the entry of a crashed consumer is never transferred, so it stays pending forever (exit 13).
// Bounds: one entry, two consumers, consumer-1 may crash at any time, one jump of the clock past the idle limit.
// Unmodeled: several entries, trimming, a crash of consumer-2, a limit of deliveries, and a slow consumer-1 that acknowledges after the transfer.
// Fairness: consumer-2 keeps polling and claiming, and time passes. A crash is possible, but never required.
// Implementation: technologies/redis/examples/ts/lib/streams.ts (Stream).
import { Stream } from './mutants/06-stream-claim-bug.ts';

let s = new Stream();
s.xadd({ n: '1' });
s.xgroupCreate('g', '0');
let crashed = false;
let holder: 'none' | 'consumer-1' | 'consumer-2' = 'none';
let acknowledged = false;

export const readByFirst = () => {
  if (crashed || holder !== 'none') return;
  if (s.readNew('g', 'consumer-1', 1).length === 1) holder = 'consumer-1';
};

export const crashFirst = () => {
  crashed = true;
};

/** @fair */
export const readBySecond = () => {
  if (holder !== 'none') return;
  if (s.readNew('g', 'consumer-2', 1).length === 1) holder = 'consumer-2';
};

/** @fair */
export const passIdleTime = () => {
  s.now = 60;
};

/** @fair */
export const claimBySecond = () => {
  if (!crashed || holder !== 'consumer-1' || s.now < 60) return;
  s.now = 120;
  if (s.xautoclaim('g', 'consumer-2', 60).claimed.length === 1) holder = 'consumer-2';
};

/** @fair */
export const acknowledge = () => {
  if (acknowledged || holder === 'none' || (holder === 'consumer-1' && crashed)) return;
  acknowledged = s.xack('g', '0-1') === 1;
};

// Invariant: [Module 06 §2](../../../../modules/06-messaging-pubsub-streams-and-queues.md#2-streams) — each entry is acknowledged at some time, also if the first consumer crashes after the read.
/** @eventually */
export const entryIsHandled = (): boolean => acknowledged;
