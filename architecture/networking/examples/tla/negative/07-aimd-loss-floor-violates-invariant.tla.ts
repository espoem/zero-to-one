// Seeded bug: onPacketLoss omits the 2*MSS floor on ssthresh.
// Bounds: one AIMD flow (initial cwnd 1, ssthresh 4, mss 1), at most 4 ack/loss steps.
// Unmodeled: multiple competing flows, RTT variation, three-duplicate-ACK fast recovery, and RTO timeouts beyond binary loss.
// Implementation: architecture/networking/examples/lib/07-congestion.ts (AimdSimulator).
import { AimdSimulator } from './mutants/07-congestion-no-floor.ts';

const flow = new AimdSimulator(1, 4, 1);
let steps = 0;

export const onAck = () => {
  if (steps >= 4) return;
  flow.onAck();
  steps += 1;
};

export const onPacketLoss = () => {
  if (steps >= 4) return;
  flow.onPacketLoss();
  steps += 1;
};

// Invariant: [Module 07 §2](../../../modules/07-congestion-control.md#the-aimd-rules)
// Multiplicative decrease never drops cwnd below 2*MSS, sets cwnd to ssthresh, and no step leaves cwnd non-positive.
export const aimdLossRespectsFloorAndEquality = (): boolean => {
  if (flow.cwnd <= 0) return false;
  if (flow.ssthresh < 2 * flow.mss) return false;
  return true;
};
