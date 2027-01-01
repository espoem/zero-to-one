import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import fc from 'fast-check';
import {
  applySyncStep,
  indexRecord,
  planIndexSync,
  type IndexRecord,
  type PipelineVersion,
  type SourceDocument,
} from './lib/10-index-sync.ts';

const pipeline: PipelineVersion = { parser: 'p1', chunker: 'c1', embeddingModel: 'e1' };
const policy: SourceDocument = { id: 'policy', text: 'Notice: 30 days', readers: ['staff'] };

function records(docs: readonly SourceDocument[], version = pipeline): Map<string, IndexRecord> {
  return new Map(docs.map((doc) => [doc.id, indexRecord(doc, version)]));
}

const corpus = fc.uniqueArray(
  fc.record({
    id: fc.constantFrom('a', 'b', 'c', 'd', 'e'),
    text: fc.constantFrom('old', 'new'),
    readers: fc.subarray(['staff', 'legal', 'public']),
  }),
  { selector: (doc) => doc.id },
);

describe('Module 02: plan of an index sync', () => {
  it('after the plan, the index equals the sources and a second plan is empty', () => {
    fc.assert(
      fc.property(corpus, corpus, (before, after) => {
        const index = records(before);
        const sources = records(after);
        for (const step of planIndexSync(index, sources, 1)) applySyncStep(index, step);
        assert.deepEqual(new Map([...index].sort()), new Map([...sources].sort()));
        assert.deepEqual(planIndexSync(index, sources, 1), []);
      }),
    );
  });

  it('a run that stops after any step is finished by the next run', () => {
    fc.assert(
      fc.property(corpus, corpus, fc.nat(12), (before, after, stop) => {
        const index = records(before);
        const sources = records(after);
        const first = planIndexSync(index, sources, 1);
        for (const step of first.slice(0, stop)) applySyncStep(index, step);
        const second = planIndexSync(index, sources, 1);
        assert.deepEqual(second, first.slice(stop));
      }),
    );
  });

  it('a change of the readers is written without a new embedding', () => {
    const restricted = records([{ ...policy, readers: ['legal'] }]);
    const steps = planIndexSync(records([policy]), restricted, 0);
    assert.deepEqual(
      steps.map((step) => step.kind),
      ['update-access'],
    );
    assert.deepEqual(
      records([{ ...policy, readers: ['b', 'a', 'b'] }]),
      records([{ ...policy, readers: ['a', 'b'] }]),
    );
  });

  it('a new parser, chunker or model embeds an unchanged text again', () => {
    for (const part of ['parser', 'chunker', 'embeddingModel'] as const) {
      const sources = records([policy], { ...pipeline, [part]: 'v2' });
      const steps = planIndexSync(records([policy]), sources, 0);
      assert.deepEqual(
        steps.map((step) => step.kind),
        ['embed'],
      );
    }
  });

  it('an empty source list does not empty the index', () => {
    const stored = records([policy, { ...policy, id: 'handbook' }]);
    assert.throws(() => planIndexSync(stored, new Map(), 0.5), /refusing to delete 2 of 2/);
    assert.equal(planIndexSync(stored, records([policy]), 0.5).length, 1);
  });
});
