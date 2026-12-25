import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { nextServerState, running, type ServerEvent } from './lib/07-shutdown.ts';

const events = fc.array(
  fc.constantFrom<ServerEvent>('signal', 'delayOver', 'requestStarts', 'requestEnds'),
  { maxLength: 30 },
);

test('no order of events takes the database away from a request', () => {
  fc.assert(
    fc.property(events, (all) => {
      let state = running;
      for (const event of all) {
        state = nextServerState(state, event);
        if (state.active > 0 || state.listening) assert.ok(state.database, event);
      }
    }),
  );
});

test('after signal, delay and the last request everything is closed', () => {
  fc.assert(
    fc.property(events, (all) => {
      const busy = all.reduce(nextServerState, running);
      const last = Array<ServerEvent>(busy.active).fill('requestEnds');
      const state = (['signal', 'delayOver', ...last] as const).reduce(nextServerState, busy);
      assert.deepEqual(state, { ready: false, listening: false, active: 0, database: false });
    }),
  );
});

test('during the delay new requests still get an answer', () => {
  const state = (['signal', 'requestStarts'] as const).reduce(nextServerState, running);
  assert.deepEqual(state, { ready: false, listening: true, active: 1, database: true });
});
