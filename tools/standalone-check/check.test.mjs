import assert from 'node:assert/strict';
import test from 'node:test';
import { findUncitedAnswers, findUnmarkedLinks } from './check.mjs';

const find = (markdown) =>
  findUnmarkedLinks(markdown, '/repo/technologies/kafka/modules/01.md', '/repo/technologies/kafka');

test('reports a link that leaves the track without the words optional reading', () => {
  assert.deepEqual(find('a\n[x](../../../architecture/a.md#b)'), [
    { line: 2, target: '../../../architecture/a.md#b' },
  ]);
});

test('accepts marked links, links inside the track, anchors, URLs and code', () => {
  assert.deepEqual(find('Optional reading: [x](../../../architecture/a.md)'), []);
  assert.deepEqual(find('[x](02.md) [y](../README.md) [z](#a) [w](https://kafka.apache.org/)'), []);
  assert.deepEqual(find('```text\n[x](../../../a.md)\n```'), []);
});

test('reports a drill answer without a link to a section of the track', () => {
  const answer = (text) => `<details><summary>${text}</summary>\n\n${text}\n</details>\n`;
  const markdown = `## Interview Drill\n\n${answer('see [§ 1](#1-a)')}${answer('nothing')}${answer('see [x](../../other/m.md#a)')}`;
  assert.deepEqual(findUncitedAnswers(markdown, '/r/track/modules/01.md', '/r/track'), [
    'nothing',
    'see [x](../../other/m.md#a)',
  ]);
});
