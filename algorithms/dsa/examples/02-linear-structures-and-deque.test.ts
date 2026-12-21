import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import {
  CircularDeque,
  SentinelLinkedList,
  countSetBitsKernighan,
  lowestSetBit,
  isPowerOfTwo,
} from './lib/02-linear-structures-and-deque.ts';

describe('Module 02: Linear Data Structures, Ring Buffer Deque & Bitwise Math', () => {
  it('executes double-ended queue operations in O(1) time without array-shifting penalties', () => {
    const deque = new CircularDeque<number>(4);

    deque.pushBack(10);
    deque.pushBack(20);
    deque.pushFront(5);
    deque.pushFront(1);

    assert.equal(deque.length, 4);
    assert.equal(deque.peekFront(), 1);
    assert.equal(deque.peekBack(), 20);

    // Dynamic resize triggered
    deque.pushBack(30);
    assert.ok(deque.capacity >= 8);

    assert.equal(deque.popFront(), 1);
    assert.equal(deque.popFront(), 5);
    assert.equal(deque.popBack(), 30);
    assert.equal(deque.popBack(), 20);
    assert.equal(deque.popFront(), 10);
    assert.equal(deque.popFront(), undefined);
    assert.equal(deque.length, 0);
  });

  it('proves sentinel doubly linked list eliminates edge cases on head/tail insertions & deletions', () => {
    const list = new SentinelLinkedList<string>();

    list.pushBack('Alpha');
    list.pushBack('Beta');
    list.pushBack('Gamma');

    assert.equal(list.length, 3);
    assert.deepEqual(list.toArray(), ['Alpha', 'Beta', 'Gamma']);

    assert.equal(list.popFront(), 'Alpha');
    assert.equal(list.popFront(), 'Beta');
    assert.equal(list.popFront(), 'Gamma');
    assert.equal(list.popFront(), undefined);
    assert.equal(list.length, 0);
  });

  it('verifies bitwise Word-RAM primitives: Kernighan count, lowest set bit, and power of two', () => {
    assert.equal(countSetBitsKernighan(0), 0);
    assert.equal(countSetBitsKernighan(1), 1);
    assert.equal(countSetBitsKernighan(7), 3); // 0b111
    assert.equal(countSetBitsKernighan(0b10101010), 4);
    assert.equal(countSetBitsKernighan(0xffffffff), 32);

    assert.equal(lowestSetBit(12), 4); // 12 = 0b1100 -> lowest bit is 4 (0b0100)
    assert.equal(lowestSetBit(16), 16); // 16 = 0b10000 -> 16
    assert.equal(lowestSetBit(7), 1); // 7 = 0b0111 -> 1

    assert.equal(isPowerOfTwo(1), true);
    assert.equal(isPowerOfTwo(2), true);
    assert.equal(isPowerOfTwo(1024), true);
    assert.equal(isPowerOfTwo(1023), false);
    assert.equal(isPowerOfTwo(0), false);
    assert.equal(isPowerOfTwo(-8), false);
  });

  it('property test: CircularDeque behaves identically to a naive array-based queue model', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            op: fc.constantFrom('pushFront', 'pushBack', 'popFront', 'popBack'),
            val: fc.integer(),
          }),
        ),
        (operations) => {
          const deque = new CircularDeque<number>();
          const model: number[] = [];

          for (const { op, val } of operations) {
            if (op === 'pushFront') {
              deque.pushFront(val);
              model.unshift(val);
            } else if (op === 'pushBack') {
              deque.pushBack(val);
              model.push(val);
            } else if (op === 'popFront') {
              const res = deque.popFront();
              const exp = model.shift();
              assert.equal(res, exp);
            } else if (op === 'popBack') {
              const res = deque.popBack();
              const exp = model.pop();
              assert.equal(res, exp);
            }
            assert.equal(deque.length, model.length);
          }
        },
      ),
      { numRuns: 150 },
    );
  });
});
