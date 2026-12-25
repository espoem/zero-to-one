import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { enter, type Gate, leave, openGate, stop } from './lib/13-drain-gate.ts';

test('the gate closes exactly when it has to stop and nothing is running', () => {
  fc.assert(
    fc.property(fc.array(fc.constantFrom('enter', 'leave', 'stop')), (steps) => {
      let gate: Gate = openGate;
      let running = 0;
      let stopped = false;
      for (const step of steps) {
        if (step === 'enter') {
          const next = enter(gate);
          assert.equal(next === undefined, stopped);
          if (next) running += 1;
          gate = next ?? gate;
        } else if (step === 'leave' && running > 0) {
          running -= 1;
          gate = leave(gate);
        } else if (step === 'stop') {
          stopped = true;
          gate = stop(gate);
        }
        assert.equal(gate.active, running);
        assert.equal(gate.state === 'closed', stopped && running === 0);
      }
    }),
  );
});
