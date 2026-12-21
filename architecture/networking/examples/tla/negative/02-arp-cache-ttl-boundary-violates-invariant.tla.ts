// Seeded bug: expiry uses >= instead of >, evicting an entry exactly at its TTL boundary.
// Bounds: one ARP cache (ttl 1000 ms), one pending mapping 10.0.0.1 -> aa:bb:cc:dd:ee:ff, clock steps in {250, 500, 1000} ms, at most 4 actions.
// Unmodeled: multiple hosts, CAM/ARP table capacity pressure, packet loss, concurrent ARP replies, and real wall-clock drift.
// Implementation: architecture/networking/examples/lib/02-arp-vlan.ts (ArpCache).
import { ArpCache } from './mutants/02-arp-vlan-ttl-boundary.ts';

const cache = new ArpCache(1000);
const SENDER_MAC = 'aa:bb:cc:dd:ee:ff';
let nowMs = 0;
let learnedAtMs = -1;
let steps = 0;
let observed: string | null = null;
let observedFresh: boolean | null = null;

export const learn = () => {
  if (steps >= 4) return;
  cache.processArpPacket(
    {
      hardwareType: 1,
      protocolType: 0x0800,
      hardwareSize: 6,
      protocolSize: 4,
      opcode: 2,
      senderMac: SENDER_MAC,
      senderIp: '10.0.0.1',
      targetMac: '00:00:00:00:00:00',
      targetIp: '10.0.0.2',
    },
    nowMs,
  );
  learnedAtMs = nowMs;
  steps += 1;
};

export const advanceClock = (delta: 250 | 500 | 1000) => {
  if (steps >= 4) return;
  nowMs += delta;
  steps += 1;
};

export const probe = () => {
  if (steps >= 4) return;
  observed = cache.lookup('10.0.0.1', nowMs);
  observedFresh = learnedAtMs < 0 ? null : nowMs - learnedAtMs <= 1000;
  steps += 1;
};

// Invariant: [Module 02 §3](../../../modules/02-link-layer-and-switching.md#3-layer-2-transparent-bridging--cam-table-operations)
// An ARP cache entry stays resolvable while its age is <= the configured TTL and is evicted to null once age exceeds the TTL.
export const arpEntryResolvableUntilTtlExpiry = (): boolean => {
  if (observedFresh === null) return true;
  return observed === (observedFresh ? SENDER_MAC : null);
};
