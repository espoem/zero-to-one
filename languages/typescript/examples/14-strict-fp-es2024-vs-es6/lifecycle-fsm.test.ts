/**
 * Module 14 — executable proof of the pure debounce/throttle state machines that the
 * bounded TLA-ts specs model (`examples/tla/`). Exercises the same transition logic as
 * the `#strata` library without real timers.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DebounceMachine } from '../lib/14-debounce-machine.ts';
import { ThrottleMachine } from '../lib/14-throttle-machine.ts';

test('debounce trailing coalesces invocations until the timer fires', () => {
  const m = new DebounceMachine('trailing');
  assert.equal(m.invoke('first'), null);
  assert.equal(m.invoke('second'), null);
  assert.deepEqual(m.state, { status: 'waitingTrailing', pending: 'second', timerActive: true });
  assert.equal(m.timerFires(), 'second');
  assert.deepEqual(m.state, { status: 'idle', pending: null, timerActive: false });
});

test('debounce both fires leading, queues trailing, flushes or disposes deterministically', () => {
  const m = new DebounceMachine('both');
  assert.equal(m.invoke('first'), 'first');
  assert.deepEqual(m.state, { status: 'coolingLeading', pending: null, timerActive: true });
  assert.equal(m.invoke('second'), null);
  assert.equal(m.state.status, 'coolingWithPending');
  assert.equal(m.flush(), 'second');
  assert.equal(m.state.status, 'idle');
  m.invoke('third');
  m.dispose();
  assert.deepEqual(m.state, { status: 'disposed', pending: null, timerActive: false });
  assert.equal(m.invoke('ignored'), null);
  assert.equal(m.timerFires(), null);
});

test('throttle fires immediately, queues the latest call, and stops on dispose', () => {
  const m = new ThrottleMachine();
  assert.equal(m.invoke('one'), 'one');
  assert.deepEqual(m.state, { status: 'cooling', queued: null, timerActive: true });
  assert.equal(m.invoke('two'), null);
  assert.equal(m.invoke('three'), null);
  assert.deepEqual(m.state, { status: 'coolingWithQueued', queued: 'three', timerActive: true });
  assert.equal(m.timerFires(), 'three');
  assert.deepEqual(m.state, { status: 'cooling', queued: null, timerActive: true });
  assert.equal(m.timerFires(), null);
  assert.deepEqual(m.state, { status: 'idle', queued: null, timerActive: false });
  m.dispose();
  assert.equal(m.invoke('four'), null);
  assert.deepEqual(m.state, { status: 'disposed', queued: null, timerActive: false });
});
