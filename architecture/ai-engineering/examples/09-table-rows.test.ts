import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { tableToRowSentences } from './lib/09-table-rows.ts';

const header = ['Plan', 'Requests per minute', 'Above the limit'];
const rows = [
  ['Starter', '60', 'rejected'],
  ['Team', '600', 'billed'],
  ['Scale', '6000', 'billed'],
];

describe('Module 02: tables before chunking', () => {
  it('a cut in the flat text separates the value from its row', () => {
    const flat = [header, ...rows].flat().join(' ');
    const secondChunk = flat.slice(flat.indexOf('600 billed'));
    assert.equal(secondChunk, '600 billed Scale 6000 billed');
    assert.ok(!secondChunk.includes('Team'));
  });

  it('each row sentence is complete without its neighbours', () => {
    assert.deepEqual(tableToRowSentences('API limits', header, rows), [
      'API limits. Plan: Starter. Requests per minute: 60. Above the limit: rejected.',
      'API limits. Plan: Team. Requests per minute: 600. Above the limit: billed.',
      'API limits. Plan: Scale. Requests per minute: 6000. Above the limit: billed.',
    ]);
  });

  it('a row with a missing cell is an error, not a shifted value', () => {
    assert.throws(() => tableToRowSentences('API limits', header, [['Team', 'billed']]), /2 cells/);
    assert.throws(() => tableToRowSentences('API limits', ['Plan'], []), RangeError);
  });
});
