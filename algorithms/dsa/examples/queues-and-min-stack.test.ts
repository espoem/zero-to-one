import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { HeadIndexQueue, TwoStackQueue, MinStack } from './lib/queues-and-min-stack.ts';

describe('Module 02 (deep): head-index queue', () => {
  it('property: behaves like a naive queue and moves at most one element per dequeue', () => {
    fc.assert(
      fc.property(
        fc.array(fc.option(fc.integer(), { nil: undefined }), { maxLength: 600 }),
        (ops) => {
          const q = new HeadIndexQueue<number>();
          const model: number[] = [];
          let dequeues = 0;
          for (const op of ops) {
            if (op === undefined) {
              dequeues++;
              assert.equal(q.dequeue(), model.shift());
            } else {
              q.enqueue(op);
              model.push(op);
            }
            assert.equal(q.length, model.length);
          }
          assert.ok(q.moved <= dequeues, `moved ${q.moved} > dequeues ${dequeues}`);
        },
      ),
      { seed: 21, numRuns: 200 },
    );
  });
});

describe('Module 02 (deep): queue from two stacks, min-stack', () => {
  it('each element is transferred at most once, but a single dequeue can cost n', () => {
    const q = new TwoStackQueue<number>();
    for (let i = 0; i < 1000; i++) q.enqueue(i);
    assert.equal(q.dequeue(), 0);
    assert.equal(q.lastTransfer, 1000, 'one dequeue moved the whole inbox');
    for (let i = 1; i < 1000; i++) assert.equal(q.dequeue(), i);
    assert.equal(q.transfers, 1000);
  });

  it('property: FIFO order matches a model and transfers <= enqueues', () => {
    fc.assert(
      fc.property(
        fc.array(fc.option(fc.integer(), { nil: undefined }), { maxLength: 300 }),
        (ops) => {
          const q = new TwoStackQueue<number>();
          const model: number[] = [];
          let enq = 0;
          for (const op of ops) {
            if (op === undefined) assert.equal(q.dequeue(), model.shift());
            else {
              q.enqueue(op);
              model.push(op);
              enq++;
            }
          }
          assert.ok(q.transfers <= enq);
        },
      ),
      { seed: 5, numRuns: 200 },
    );
  });

  it('property: MinStack.min() equals the minimum of the live contents after every operation', () => {
    fc.assert(
      fc.property(
        fc.array(fc.option(fc.integer({ min: -20, max: 20 }), { nil: undefined }), {
          maxLength: 200,
        }),
        (ops) => {
          const s = new MinStack();
          const model: number[] = [];
          for (const op of ops) {
            if (op === undefined) assert.equal(s.pop(), model.pop());
            else {
              s.push(op);
              model.push(op);
            }
            assert.equal(s.min(), model.length === 0 ? undefined : Math.min(...model));
          }
        },
      ),
      { seed: 6, numRuns: 200 },
    );
  });
});
