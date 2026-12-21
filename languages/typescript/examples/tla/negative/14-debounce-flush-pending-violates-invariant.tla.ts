// Expected failure: exit 12 — mutant flush() clears the timer but keeps `pending` set on idle,
// Bounds: at most 3 invokes, 3 timer fires and 3 control actions (cancel/flush/dispose);
// payloads range over 'a' | 'b'; the edge is chosen once from 'trailing' | 'leading' | 'both'.
// Unmodeled: real timer durations and wall-clock ordering, multiple concurrent debounce
// instances, and return values of the debounced callback beyond the fired payload token.
// Implementation: languages/typescript/examples/lib/14-debounce-machine.ts (DebounceMachine).
import { DebounceMachine } from './mutants/14-debounce-flush-pending.ts';

let machine = new DebounceMachine('trailing');
let started = false;
let invokes = 0;
let fires = 0;
let controls = 0;
let sawDisposed = false;
let firedAfterDispose = false;

const record = (fired: string | null): void => {
  if (machine.state.status === 'disposed') sawDisposed = true;
  if (sawDisposed && fired !== null) firedAfterDispose = true;
};

export const start = (edge: 'trailing' | 'leading' | 'both') => {
  if (started) return;
  machine = new DebounceMachine(edge);
  started = true;
};

export const invoke = (payload: 'a' | 'b') => {
  if (!started || invokes >= 3) return;
  invokes += 1;
  record(machine.invoke(payload));
};

export const fireTimer = () => {
  if (!started || fires >= 3 || !machine.state.timerActive) return;
  fires += 1;
  record(machine.timerFires());
};

export const cancel = () => {
  if (!started || controls >= 3) return;
  controls += 1;
  machine.cancel();
  record(null);
};

export const flush = () => {
  if (!started || controls >= 3) return;
  controls += 1;
  record(machine.flush());
};

export const dispose = () => {
  if (!started || controls >= 3) return;
  controls += 1;
  machine.dispose();
  record(null);
};

// Invariant: [Module 14 §3](../../../modules/14-strict-fp-library-es2024-vs-es6.md#3-explicit-finite-state-machines--resource-disposal-once-debounce-throttle-trampoline) — each debounce state carries only its legal timer/pending payload fields.
export const debounceStateShape = (): boolean => {
  if (!started) return true;
  const s = machine.state;
  switch (s.status) {
    case 'idle':
      return s.timerActive === false && s.pending === null;
    case 'waitingTrailing':
      return s.timerActive === true && s.pending !== null;
    case 'coolingLeading':
      return s.timerActive === true && s.pending === null;
    case 'coolingWithPending':
      return s.timerActive === true && s.pending !== null;
    case 'disposed':
      return s.timerActive === false && s.pending === null;
  }
};

// Invariant: [Module 14 §3](../../../modules/14-strict-fp-library-es2024-vs-es6.md#3-explicit-finite-state-machines--resource-disposal-once-debounce-throttle-trampoline) — after disposal a debounced function never fires again.
export const noOutputAfterDispose = (): boolean => !firedAfterDispose;
