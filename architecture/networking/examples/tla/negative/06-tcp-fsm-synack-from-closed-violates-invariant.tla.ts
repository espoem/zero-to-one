// Seeded bug: receiveSYNACK accepts the event in any state and jumps directly to ESTABLISHED.
// Bounds: one TCP endpoint, 10 FSM event actions, at most 6 steps; state space is (state, handshake flags, steps).
// Unmodeled: two-endpoint simultaneous handshakes, retransmission timers, sequence numbers, window scaling, and SYN cookies.
// Implementation: architecture/networking/examples/lib/06-tcp-fsm.ts (TCPStateMachine).
import { TCPStateMachine } from './mutants/06-tcp-fsm-unconditional-synack.ts';

const tcp = new TCPStateMachine();
let everSynSent = false;
let everSynRcvd = false;
let steps = 0;

function observe() {
  const state = tcp.getState();
  if (state === 'SYN_SENT') everSynSent = true;
  if (state === 'SYN_RCVD') everSynRcvd = true;
  steps += 1;
}

export const activeOpen = () => {
  if (steps >= 6) return;
  try {
    tcp.activeOpen();
  } catch {}
  observe();
};
export const passiveOpen = () => {
  if (steps >= 6) return;
  try {
    tcp.passiveOpen();
  } catch {}
  observe();
};
export const receiveSYN = () => {
  if (steps >= 6) return;
  try {
    tcp.receiveSYN();
  } catch {}
  observe();
};
export const receiveSYNACK = () => {
  if (steps >= 6) return;
  try {
    tcp.receiveSYNACK();
  } catch {}
  observe();
};
export const receiveACK = () => {
  if (steps >= 6) return;
  try {
    tcp.receiveACK();
  } catch {}
  observe();
};
export const activeClose = () => {
  if (steps >= 6) return;
  try {
    tcp.activeClose();
  } catch {}
  observe();
};
export const receiveFIN = () => {
  if (steps >= 6) return;
  try {
    tcp.receiveFIN();
  } catch {}
  observe();
};
export const passiveCloseAppEnd = () => {
  if (steps >= 6) return;
  try {
    tcp.passiveCloseAppEnd();
  } catch {}
  observe();
};
export const timeWaitTimeout = () => {
  if (steps >= 6) return;
  try {
    tcp.timeWaitTimeout();
  } catch {}
  observe();
};
export const rst = () => {
  if (steps >= 6) return;
  tcp.rst();
  observe();
};

// Invariant: [Module 06 §2](../../../modules/06-tcp-internals.md#2-the-11-state-tcp-finite-state-machine-fsm)
// ESTABLISHED is reachable only after the endpoint has passed through SYN_SENT (active open) or SYN_RCVD (passive open).
export const establishedRequiresHandshakeState = (): boolean => {
  if (tcp.getState() !== 'ESTABLISHED') return true;
  return everSynSent || everSynRcvd;
};
