import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { analyze, TextIndex } from './lib/11-text-index.ts';

function indexOf(texts: Record<string, string>): TextIndex {
  const index = new TextIndex();
  for (const [id, text] of Object.entries(texts)) index.add(id, text);
  return index;
}

const ids = (index: TextIndex, query: string): string[] =>
  index.search(query, 10).map(({ id }) => id);

test('text becomes words without case and punctuation', () => {
  assert.deepEqual(analyze('Red RUNNING-shoes, čt. 42!'), ['red', 'running', 'shoes', 'čt', '42']);
});

test('another form of a word is not found without a language analyzer', () => {
  const index = indexOf({ a: 'one shoe', b: 'two shoes' });
  assert.deepEqual(ids(index, 'shoes'), ['b']);
});

test('a rare word counts more than a frequent one', () => {
  const index = indexOf({ a: 'red shoes', b: 'blue shoes', c: 'green shoes', d: 'red lamp' });
  assert.equal(ids(index, 'blue shoes')[0], 'b');
  const [first, second] = index.search('green shoes', 2);
  assert.ok(first!.score > 2 * second!.score);
});

test('a short text wins if both contain the word once', () => {
  const index = indexOf({ long: 'a lamp for the desk in your office', short: 'desk lamp' });
  assert.deepEqual(ids(index, 'lamp'), ['short', 'long']);
});

test('repeating a word helps less and less', () => {
  const texts = {
    one: 'lamp x x x',
    two: 'lamp lamp x x',
    four: 'lamp lamp lamp lamp',
    none: 'x x x x',
  };
  const score = new Map(
    indexOf(texts)
      .search('lamp', 3)
      .map((hit) => [hit.id, hit.score]),
  );
  const firstStep = score.get('two')! - score.get('one')!;
  const nextSteps = score.get('four')! - score.get('two')!;
  assert.ok(firstStep > nextSteps && nextSteps > 0);
});

test('the index finds the same documents as a look at every text', () => {
  const word = fc.constantFrom('red', 'blue', 'shoe', 'lamp', 'desk');
  const text = fc.array(word, { minLength: 1, maxLength: 6 }).map((words) => words.join(' '));
  fc.assert(
    fc.property(fc.array(text, { minLength: 1, maxLength: 12 }), word, (texts, query) => {
      const index = new TextIndex();
      for (const [n, each] of texts.entries()) index.add(String(n), each);
      const expected = texts.flatMap((each, n) => (each.includes(query) ? [String(n)] : []));
      const found = index.search(query, texts.length).map(({ id }) => id);
      assert.deepEqual(found.toSorted(), expected.toSorted());
    }),
  );
});
