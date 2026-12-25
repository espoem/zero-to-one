import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import {
  accept,
  afterFailure,
  newResponse,
  ProtocolError,
  type Message,
} from './lib/01-response-protocol.ts';

const messages = fc.array(
  fc.oneof(
    fc.record({ type: fc.constant('start' as const), length: fc.nat(4) }),
    fc.record({ type: fc.constant('start' as const) }),
    fc.record({ type: fc.constant('body' as const), size: fc.nat(3), more: fc.boolean() }),
  ),
  { maxLength: 6 },
);

/** The rule in one sentence: a start, then bodies, the last one without `more`. */
function isComplete([start, ...bodies]: Message[]): boolean {
  if (start?.type !== 'start') return false;
  const last = bodies.pop();
  if (last?.type !== 'body' || last.more) return false;
  if (!bodies.every((body) => body.type === 'body' && body.more)) return false;
  const size = [...bodies, last].reduce((sum, body) => sum + (body as { size: number }).size, 0);
  return start.length === undefined || start.length === size;
}

test('a response is complete exactly if its messages follow the protocol', () => {
  fc.assert(
    fc.property(messages, (sent) => {
      let complete: boolean;
      try {
        complete = sent.reduce(accept, newResponse).phase === 'complete';
      } catch (error) {
        assert.ok(error instanceof ProtocolError);
        complete = false;
      }
      assert.equal(complete, isComplete(sent));
    }),
    { numRuns: 2000 },
  );
});

test('only an application that fails before the start gets an error page', () => {
  assert.equal(afterFailure(newResponse), 'send 500');
  const started = accept(newResponse, { type: 'start' });
  assert.equal(afterFailure(started), 'close connection');
  assert.equal(afterFailure(accept(started, { type: 'body', size: 0, more: false })), 'nothing');
});
