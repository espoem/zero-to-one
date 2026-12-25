import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { problems, type Shape } from './lib/11-contract.ts';

const shapes: fc.Arbitrary<Shape> = fc.dictionary(
  fc.constantFrom('a', 'b', 'c'),
  fc.record({
    required: fc.boolean(),
    values: fc.uniqueArray(fc.constantFrom('1', '2', '3'), { minLength: 1 }),
  }),
);

/** All messages that a writer of this shape can send. */
function messages(shape: Shape): Record<string, string>[] {
  let all: Record<string, string>[] = [{}];
  for (const [name, { required, values }] of Object.entries(shape))
    all = all.flatMap((message) => [
      ...(required ? [] : [message]),
      ...values.map((value) => ({ ...message, [name]: value })),
    ]);
  return all;
}

const reads = (shape: Shape, message: Record<string, string>): boolean =>
  Object.entries(shape).every(([name, { required, values }]) => {
    const value = message[name];
    return value === undefined ? !required : values.includes(value);
  });

test('there are no problems exactly if the reader understands every possible message', () => {
  fc.assert(
    fc.property(shapes, shapes, (writer, reader) => {
      const understood = messages(writer).every((message) => reads(reader, message));
      assert.equal(problems(writer, reader).length === 0, understood);
    }),
  );
});

test('the same change can be harmless in an answer and a break in a request', () => {
  const old: Shape = { title: { required: true, values: ['string'] } };
  const next: Shape = { ...old, tag: { required: true, values: ['string'] } };
  assert.deepEqual(problems(next, old), []); // the answer has one more field
  assert.deepEqual(problems(old, next), ['tag can be missing']); // the request needs one more
});
