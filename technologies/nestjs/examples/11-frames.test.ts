import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { frame, readFrames } from './lib/11-frames.ts';

test('messages survive any cut of the stream', () => {
  const text = fc.string({ unit: 'binary' });
  fc.assert(
    fc.property(fc.array(text), fc.array(fc.nat()), (sent, cuts) => {
      const stream = sent.map(frame).join('');
      const places = cuts.map((cut) => cut % (stream.length + 1)).toSorted((a, b) => a - b);
      const received: string[] = [];
      let rest = '';
      let from = 0;
      for (const to of [...places, stream.length]) {
        const next = readFrames(rest + stream.slice(from, to), 1_000);
        received.push(...next.messages);
        ({ rest } = next);
        from = to;
      }
      assert.deepEqual(received, sent);
      assert.equal(rest, '');
    }),
  );
});

test('the length counts UTF-16 units, not bytes and not letters', () => {
  assert.equal(frame('é'), '1#é'); // two bytes in UTF-8
  assert.equal(frame('🏠'), '2#🏠'); // one letter
});

test('a wrong or a huge length ends the connection', () => {
  assert.throws(() => readFrames('GET / HTTP/1.1', 100), /begin with its length/);
  assert.throws(() => readFrames('#', 100), /begin with its length/);
  assert.throws(() => readFrames('101', 100), /too long/);
});
