import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import {
  encodeCommand,
  parseReply,
  Push,
  type Reply,
  ReplyError,
  ReplyReader,
} from './lib/01-resp.ts';

const read = (text: string): Reply | undefined => parseReply(Buffer.from(text))?.value;

/** The server side of the protocol, for the tests. */
function encodeReply(value: Reply): string {
  if (value === null) return '_\r\n';
  if (typeof value === 'boolean') return `#${value ? 't' : 'f'}\r\n`;
  if (typeof value === 'number' || typeof value === 'bigint') return `:${value}\r\n`;
  if (typeof value === 'string') return `$${Buffer.byteLength(value)}\r\n${value}\r\n`;
  if (value instanceof ReplyError) return `-${value.message}\r\n`;
  if (value instanceof Push)
    return `>${value.items.length}\r\n${value.items.map(encodeReply).join('')}`;
  if (value instanceof Set) return `~${value.size}\r\n${[...value].map(encodeReply).join('')}`;
  if (value instanceof Map)
    return `%${value.size}\r\n${[...value].flat().map(encodeReply).join('')}`;
  return `*${value.length}\r\n${value.map(encodeReply).join('')}`;
}

test('a command is an array of bulk strings', () => {
  assert.equal(
    encodeCommand('SET', 'k', 'v').toString(),
    '*3\r\n$3\r\nSET\r\n$1\r\nk\r\n$1\r\nv\r\n',
  );
});

test('the length of a bulk string counts bytes, not characters', () => {
  assert.equal(encodeCommand('GET', 'žluť').toString().split('\r\n')[3], '$6');
  assert.equal('žluť'.length, 4);
});

test('reads every type of reply', () => {
  assert.equal(read('+OK\r\n'), 'OK');
  assert.deepEqual(read('-ERR no\r\n'), new ReplyError('ERR no'));
  assert.equal(read(':9223372036854775807\r\n'), 9223372036854775807n);
  assert.equal(read(',1.5\r\n'), 1.5);
  assert.equal(read(',-inf\r\n'), -Infinity);
  assert.deepEqual(read('%1\r\n+a\r\n:1\r\n'), new Map([['a', 1]]));
  assert.deepEqual(read('>2\r\n+message\r\n+hi\r\n'), new Push(['message', 'hi']));
  assert.throws(() => read('?1\r\n'), /unknown type/);
});

test('a missing value and an empty value are different', () => {
  assert.equal(read('$-1\r\n'), null);
  assert.equal(read('_\r\n'), null);
  assert.equal(read('$0\r\n\r\n'), '');
  assert.deepEqual(read('*0\r\n'), []);
});

test('an error inside an array does not end the array', () => {
  assert.deepEqual(read('*2\r\n-WRONGTYPE x\r\n:1\r\n'), [new ReplyError('WRONGTYPE x'), 1]);
});

test('replies survive any division into pieces', () => {
  const { value: replyArbitrary } = fc.letrec<{ value: Reply }>((tie) => ({
    value: fc.oneof(
      { maxDepth: 3 },
      fc.string({ unit: 'binary' }),
      fc.integer(),
      fc.boolean(),
      fc.constant(null),
      fc.array(tie('value'), { maxLength: 4 }),
    ),
  }));
  fc.assert(
    fc.property(
      fc.array(replyArbitrary, { maxLength: 5 }),
      fc.array(fc.integer({ min: 1, max: 9 }), { minLength: 1 }),
      (replies, sizes) => {
        const bytes = Buffer.from(replies.map(encodeReply).join(''));
        const reader = new ReplyReader();
        const seen: Reply[] = [];
        for (let at = 0, turn = 0; at < bytes.length; turn += 1) {
          const size = sizes[turn % sizes.length]!;
          seen.push(...reader.push(bytes.subarray(at, at + size)));
          at += size;
        }
        assert.deepEqual(seen, replies);
      },
    ),
  );
});
