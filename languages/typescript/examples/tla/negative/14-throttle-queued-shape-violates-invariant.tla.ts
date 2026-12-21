// Expected failure: exit 12 — mutant leaves the fired payload in `queued` while reporting
// Bounds: at most 3 invokes, 3 timer fires and 3 control actions (cancel/dispose);
// payloads range over 'a' | 'b'.
// Unmodeled: real cooldown duration and wall-clock ordering, multiple throttle instances,
// and callback return values beyond the fired payload token.
// Implementation: languages/typescript/examples/lib/14-throttle-machine.ts (ThrottleMachine).
import { ThrottleMachine } from './mutants/14-throttle-queued-shape.ts';

let machine = new ThrottleMachine();
let invokes = 0;
let fires = 0;
let controls = 0;
let sawDisposed = false;
let firedAfterDispose = false;

const record = (fired: string | null): void => {
  if (machine.state.status === 'disposed') sawDisposed = true;
  if (sawDisposed && fired !== null) firedAfterDispose = true;
};

export const invoke = (payload: 'a' | 'b') => {
  if (invokes >= 3) return;
  invokes += 1;
  record(machine.invoke(payload));
};

export const fireTimer = () => {
  if (fires >= 3 || !machine.state.timerActive) return;
  fires += 1;
  record(machine.timerFires());
};

export const cancel = () => {
  if (controls >= 3) return;
  controls += 1;
  machine.cancel();
  record(null);
};

export const dispose = () => {
  if (controls >= 3) return;
  controls += 1;
  machine.dispose();
  record(null);
};

// Invariant: [Module 14 §3](../../../modules/14-strict-fp-library-es2024-vs-es6.md#3-explicit-finite-state-machines--resource-disposal-once-debounce-throttle-trampoline) — each throttle state carries only its legal timer/queued payload fields.
export const throttleStateShape = (): boolean => {
  const s = machine.state;
  switch (s.status) {
    case 'idle':
      return s.timerActive === false && s.queued === null;
    case 'cooling':
      return s.timerActive === true && s.queued === null;
    case 'coolingWithQueued':
      return s.timerActive === true && s.queued !== null;
    case 'disposed':
      return s.timerActive === false && s.queued === null;
  }
};

// Invariant: [Module 14 §3](../../../modules/14-strict-fp-library-es2024-vs-es6.md#3-explicit-finite-state-machines--resource-disposal-once-debounce-throttle-trampoline) — after disposal a throttled function never fires again.
export const noOutputAfterDispose = (): boolean => !firedAfterDispose;
