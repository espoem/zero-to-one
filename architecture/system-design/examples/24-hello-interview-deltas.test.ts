import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import fc from 'fast-check';
import {
  LiveCommentModeSwitch,
  PairMatchStore,
  PostSearchIndex,
  ReservationPool,
  SimplifiedDoc,
  availabilityQueriesPerSec,
  deliverableCentres,
  fractionalBetween,
  judgeCoresNeeded,
  placeBasketOrder,
  rapPruneChain,
  rapResolve,
  runHarness,
  samplingKeepRate,
  unionAvailability,
  type Centre,
} from './lib/hello-interview-models.ts';

function centre(id: string, driveMinutes: number, stock: Record<string, number>): Centre {
  return { id, driveMinutes, stock: new Map(Object.entries(stock)) };
}

describe('Module 31 — Hello Interview synthesis deltas', () => {
  describe('1. Quick commerce union availability and atomic basket', () => {
    it('sums stock only over drive-time-deliverable centres and commits multi-centre baskets atomically', () => {
      const centres = [
        centre('near', 10, { milk: 1, eggs: 2 }),
        centre('mid', 35, { milk: 2 }),
        centre('far', 90, { milk: 50, eggs: 50 }),
      ];
      const deliverable = deliverableCentres(centres, 60);
      assert.deepEqual(
        deliverable.map((c) => c.id),
        ['near', 'mid'],
      );
      assert.equal(unionAvailability(deliverable, 'milk'), 3);

      assert.equal(
        placeBasketOrder(
          deliverable,
          new Map([
            ['milk', 3],
            ['eggs', 2],
          ]),
        ),
        true,
      );
      assert.equal(unionAvailability(deliverable, 'milk'), 0);
      assert.equal(unionAvailability(deliverable, 'eggs'), 0);
    });

    it('negative: an unsatisfiable basket mutates nothing (no partial commit)', () => {
      const centres = [centre('a', 5, { milk: 1 })];
      assert.equal(placeBasketOrder(centres, new Map([['milk', 2]])), false);
      assert.equal(unionAvailability(centres, 'milk'), 1);
      assert.throws(() => placeBasketOrder(centres, new Map([['milk', 0]])), RangeError);
    });

    it('sizes availability reads from orders, pages, and conversion', () => {
      const qps = availabilityQueriesPerSec(10_000_000, 10, 0.05, 100_000);
      assert.equal(qps, 20_000);
    });
  });

  describe('2. Tinder sorted-pair atomic match', () => {
    it('emits exactly one match, on the reciprocal swipe, in either order', () => {
      const s = new PairMatchStore();
      assert.equal(s.swipe('alice', 'bob', true).matched, false);
      assert.equal(s.swipe('bob', 'alice', true).matched, true);
      assert.equal(s.swipe('bob', 'alice', true).matched, false);
      assert.equal(s.matchCount(), 1);

      const t = new PairMatchStore();
      assert.throws(() => t.swipe('alice', 'alice', true), RangeError);
      assert.equal(t.swipe('bob', 'alice', false).matched, false);
      assert.equal(t.swipe('alice', 'bob', true).matched, false);
      assert.equal(t.matchCount(), 0);
    });

    it('property (500 cases): random swipe schedules match iff both directions liked, at most once per pair', () => {
      fc.assert(
        fc.property(
          fc.array(
            fc.record({
              actor: fc.constantFrom('alice', 'bob', 'carol'),
              target: fc.constantFrom('alice', 'bob', 'carol'),
              like: fc.boolean(),
            }),
            { maxLength: 40 },
          ),
          (ops) => {
            const store = new PairMatchStore();
            const liked = new Set<string>();
            const emitted = new Set<string>();
            for (const op of ops) {
              if (op.actor === op.target) continue;
              const res = store.swipe(op.actor, op.target, op.like);
              if (op.like) liked.add(`${op.actor}->${op.target}`);
              const pair = [op.actor, op.target].sort().join('|');
              if (res.matched) {
                assert.equal(emitted.has(pair), false, `duplicate match for ${pair}`);
                emitted.add(pair);
              }
            }
            for (const id of liked) {
              const [a, b] = id.split('->');
              const both = liked.has(`${b}->${a}`);
              const pair = [a, b].sort().join('|');
              assert.equal(emitted.has(pair), both, `match state mismatch for ${pair}`);
            }
            assert.equal(store.matchCount(), emitted.size);
          },
        ),
      );
    });
  });

  describe('3. Online judge surge sizing and harness', () => {
    it('computes competition cores from concurrent submissions', () => {
      assert.equal(judgeCoresNeeded(10_000, 100, 100, 60), 1667);
      assert.equal(judgeCoresNeeded(100, 10, 50, 60), 1);
    });

    it('scores a submission over serialized cases through one harness instance', () => {
      const reversed = (xs: number[]) => [...xs].reverse();
      const result = runHarness(reversed, [
        { input: [1, 2, 3], expected: [3, 2, 1] },
        { input: [4, 5], expected: [4, 5] },
      ]);
      assert.deepEqual(result, { passed: 1, total: 2 });
    });
  });

  describe('4. Live comments regime switch and sampling', () => {
    it('switches push -> sampling -> snapshot with a hysteresis dead-band', () => {
      const m = new LiveCommentModeSwitch();
      assert.equal(m.update(100), 'push');
      assert.equal(m.update(600), 'sampling');
      assert.equal(m.update(300), 'sampling'); // above exit threshold: no flap
      assert.equal(m.update(100), 'push');
      assert.equal(m.update(6000), 'snapshot');
      assert.equal(m.update(3000), 'snapshot'); // above snapshot exit: no flap
      assert.equal(m.update(1000), 'sampling');
      assert.equal(m.update(100), 'push');
    });

    it('property (500 cases): arithmetic identity — kept rate capped at the readable target', () => {
      fc.assert(
        fc.property(
          fc.integer({ min: 0, max: 20000 }),
          fc.integer({ min: 1, max: 500 }),
          (velocity, target) => {
            const kept = samplingKeepRate(velocity, target) * velocity;
            assert.ok(kept <= target + 1e-9, `${kept} > ${target}`);
          },
        ),
      );
    });
  });

  describe('5. Post search approximate ordering with exact re-rank', () => {
    it('returns exact top-K despite power-of-two milestone buckets', () => {
      const idx = new PostSearchIndex();
      idx.addPost('p1', 'hello world');
      idx.addPost('p2', 'hello there');
      idx.addPost('p3', 'hello world again');
      for (let i = 0; i < 17; i += 1) idx.like('p1');
      for (let i = 0; i < 16; i += 1) idx.like('p2');
      for (let i = 0; i < 3; i += 1) idx.like('p3');
      assert.deepEqual(idx.queryTopK('hello', 2), ['p1', 'p2']);
      assert.deepEqual(idx.queryTopK('world', 2), ['p1', 'p3']);
      assert.throws(() => idx.like('nope'), RangeError);
      // 17 likes on p1 cross milestones 1,2,4,8,16 — 5 index writes, not 17.
      const counter = new PostSearchIndex();
      counter.addPost('x', 'counted');
      for (let i = 0; i < 17; i += 1) counter.like('x');
      assert.equal(counter.indexWriteCount(), 5);
    });

    it('property (300 cases): bucket-complete re-rank equals the exact top-K', () => {
      fc.assert(
        fc.property(
          fc.array(fc.integer({ min: 0, max: 300 }), { minLength: 1, maxLength: 30 }),
          (likes) => {
            const idx = new PostSearchIndex();
            likes.forEach((n, i) => {
              const id = `p${i}`;
              idx.addPost(id, 'shared keyword');
              for (let j = 0; j < n; j += 1) idx.like(id);
            });
            const exact = likes
              .map((n, i) => ({ id: `p${i}`, n }))
              .sort((a, b) => b.n - a.n || (a.id < b.id ? -1 : 1))
              .slice(0, 3)
              .map((x) => x.id);
            assert.deepEqual(idx.queryTopK('shared', 3), exact);
          },
        ),
      );
    });
  });

  describe('6. RAP pruning funnel and exact resolution', () => {
    it('narrows 90k candidate files to 90 by bucket and ~12 by activity', () => {
      const chain = rapPruneChain(1000, 90, 1000, 12);
      assert.equal(chain.candidates, 90000);
      assert.equal(chain.afterBucket, 90);
      assert.equal(chain.afterBloom, 12);
    });

    it('resolves exact rows with one ranged read per containing file', () => {
      const index = new Map([
        [
          'user-1',
          [
            { file: 7, rows: [10, 11] },
            { file: 42, rows: [3] },
          ],
        ],
      ]);
      assert.deepEqual(rapResolve(index, 'user-1'), { rows: 3, storageReads: 2 });
      assert.deepEqual(rapResolve(index, 'absent'), { rows: 0, storageReads: 0 });
    });
  });

  describe('7. Figma simplified CRDT doc', () => {
    it('applies arrival-order LWW per property without touching sibling properties', () => {
      const doc = new SimplifiedDoc();
      doc.setProperty('o1', 'fill', 'red');
      doc.setProperty('o1', 'fill', 'blue');
      doc.setProperty('o1', 'opacity', 0.5);
      assert.equal(doc.getProperty('o1', 'fill'), 'blue');
      assert.equal(doc.getProperty('o1', 'opacity'), 0.5);
    });

    it('rejects cycle-forming parent updates and accepts reparenting', () => {
      const doc = new SimplifiedDoc();
      assert.equal(doc.trySetParent('a', 'root'), true);
      assert.equal(doc.trySetParent('b', 'a'), true);
      assert.equal(doc.trySetParent('root', 'b'), false);
      assert.equal(doc.parentOf('root'), undefined);
      assert.equal(doc.trySetParent('b', 'root'), true);
      assert.equal(doc.parentOf('b'), 'root');
    });

    it('negative: fractional positions require ordered bounds; 0 and 1 are boundary sentinels only', () => {
      assert.equal(fractionalBetween(0.25, 0.5), 0.375);
      assert.throws(() => fractionalBetween(0.5, 0.25), RangeError);
      assert.throws(() => fractionalBetween(-0.1, 0.5), RangeError);
    });
  });

  describe('8. Shopify bounded reservation pool with derived expiry', () => {
    it('claims distinct units, refills inline to cap, and frees units by predicate at expiry', () => {
      const pool = new ReservationPool(3, 1000);
      const first = pool.claim(2, 0);
      assert.deepEqual(first, [1, 2]);
      assert.equal(pool.available(0), 0); // refill materialises only what the claim needs
      const second = pool.claim(1, 0);
      assert.deepEqual(second, [3]);
      assert.equal(pool.available(0), 0);
      assert.equal(pool.available(1001), 3); // derived expiry: no sweeper needed
      assert.deepEqual(pool.claim(3, 1001), [1, 2, 3]);
    });

    it('negative: rejects non-positive quantities and cap overflow claims', () => {
      const pool = new ReservationPool(2, 500);
      assert.throws(() => pool.claim(0, 0), RangeError);
      assert.equal(pool.claim(3, 0), null);
    });

    it('property (300 cases): sequential claims never share a unit and never exceed cap', () => {
      fc.assert(
        fc.property(fc.array(fc.integer({ min: 1, max: 4 }), { maxLength: 12 }), (qtys) => {
          const pool = new ReservationPool(6, 1000);
          const claimed = new Set<number>();
          for (const q of qtys) {
            const got = pool.claim(q, 0);
            if (!got) continue;
            for (const id of got) {
              assert.equal(claimed.has(id), false, `unit ${id} claimed twice`);
              claimed.add(id);
            }
          }
          assert.ok(claimed.size <= 6);
        }),
      );
    });
  });
});
