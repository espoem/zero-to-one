import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import fc from 'fast-check';
import {
  BrokerageOmsRms,
  MultiSegmentTrainInventory,
  UpiPaymentSwitch,
  bidirectionalBfsDegree,
  centralizedTopK,
  conferencingCost,
  mutualConnections,
  naiveBfsDegree,
  scatterGatherTopK,
  segmentMask,
  type AdjacencyGraph,
  type ScoredDoc,
} from './lib/case-studies-iv-models.ts';

describe('Module 28 — Canonical Designs IV Invariants', () => {
  describe('1. IRCTC Multi-Segment Seat Inventory Bitmask & Waitlist Promotion', () => {
    it('co-locates non-overlapping legs on the same physical seat and rejects overlapping reuse', () => {
      const inv = new MultiSegmentTrainInventory(1, 5); // stops 0..4 (4 legs)
      const b1 = inv.book('PNR-1', 0, 2); // legs 0,1
      const b2 = inv.book('PNR-2', 2, 4); // legs 2,3 — shares stop 2 cleanly
      const b3 = inv.book('PNR-3', 1, 3); // overlaps both b1 and b2 -> waitlist

      assert.equal(b1.status, 'CONFIRMED');
      assert.equal(b2.status, 'CONFIRMED');
      assert.equal(b1.seatId, 0);
      assert.equal(b2.seatId, 0);
      assert.equal(b3.status, 'WAITLIST');
      assert.equal(inv.verifyNoOverlaps(), true);

      // Canceling only b1 frees [0,2), still blocked on [2,3) by b2 -> b3 stays waitlisted
      assert.deepEqual(inv.cancel('PNR-1'), []);
      assert.equal(b3.status, 'WAITLIST');

      // Canceling b2 frees [2,4) -> b3 [1,3) promotes automatically
      assert.deepEqual(inv.cancel('PNR-2'), ['PNR-3']);
      assert.equal(b3.status, 'CONFIRMED');
      assert.equal(b3.seatId, 0);
      assert.equal(inv.verifyNoOverlaps(), true);
    });

    it('negative: rejects invalid journey legs and conflicting PNR reuse', () => {
      assert.throws(() => segmentMask(2, 2, 5), RangeError);
      assert.throws(() => segmentMask(3, 1, 5), RangeError);
      assert.throws(() => segmentMask(0, 5, 5), RangeError);

      const inv = new MultiSegmentTrainInventory(2, 5);
      inv.book('PNR-X', 0, 2);
      assert.throws(() => inv.book('PNR-X', 0, 3), /different itinerary/);
    });

    it('property (1,000 cases): arbitrary book/cancel schedules never double-book any seat segment', () => {
      const opArb = fc.oneof(
        fc
          .tuple(fc.integer({ min: 0, max: 6 }), fc.integer({ min: 1, max: 7 }))
          .filter(([u, v]) => u < v)
          .map(([u, v]) => ({ kind: 'book' as const, u, v })),
        fc.integer({ min: 0, max: 20 }).map((idx) => ({ kind: 'cancel' as const, idx })),
      );

      fc.assert(
        fc.property(
          fc.integer({ min: 1, max: 4 }),
          fc.array(opArb, { minLength: 1, maxLength: 30 }),
          (seats, ops) => {
            const inv = new MultiSegmentTrainInventory(seats, 8);
            const pnrs: string[] = [];
            let seq = 0;
            for (const op of ops) {
              if (op.kind === 'book') {
                const pnr = `P${seq++}`;
                inv.book(pnr, op.u, op.v);
                pnrs.push(pnr);
              } else if (pnrs.length > 0) {
                inv.cancel(pnrs[op.idx % pnrs.length]!);
              }
              assert.equal(inv.verifyNoOverlaps(), true);
            }
          },
        ),
        { numRuns: 1000, seed: 2801 },
      );
    });
  });

  describe('2. UPI 4-Party Switch Conservation, Idempotency & ReqChkTxn Reconciliation', () => {
    it('reconciles lost-ACK credit vs uncredited timeout without double-debit or money creation', () => {
      const sw = new UpiPaymentSwitch({ 'alice@ok': 10_000n, 'bob@ybl': 5_000n });
      const initialTotal = sw.totalMoney();

      // Case A: Beneficiary credited, ACK lost -> PENDING_CREDIT -> reconcile -> SUCCESS
      const t1 = sw.initiatePay('TXN-1', 'alice@ok', 'bob@ybl', 2_000n, {
        beneficiaryTimeout: true,
        beneficiaryActualCreditOnTimeout: true,
      });
      assert.equal(t1.status, 'PENDING_CREDIT');
      // Retry with same txnId must be idempotent
      const t1Retry = sw.initiatePay('TXN-1', 'alice@ok', 'bob@ybl', 2_000n);
      assert.equal(t1Retry.status, 'PENDING_CREDIT');
      assert.equal(sw.reconcile('TXN-1').status, 'SUCCESS');
      assert.equal(sw.balances.get('alice@ok'), 8_000n);
      assert.equal(sw.balances.get('bob@ybl'), 7_000n);
      assert.equal(sw.totalMoney(), initialTotal);

      // Case B: Beneficiary never credited on timeout -> reconcile auto-reverses debit
      const t2 = sw.initiatePay('TXN-2', 'alice@ok', 'bob@ybl', 3_000n, {
        beneficiaryTimeout: true,
        beneficiaryActualCreditOnTimeout: false,
      });
      assert.equal(t2.status, 'PENDING_CREDIT');
      assert.equal(sw.reconcile('TXN-2').status, 'REVERSED');
      assert.equal(sw.balances.get('alice@ok'), 8_000n);
      assert.equal(sw.balances.get('bob@ybl'), 7_000n);
      assert.equal(sw.totalMoney(), initialTotal);
    });

    it('negative: rejects payload mismatch on idempotent txnId reuse', () => {
      const sw = new UpiPaymentSwitch({ 'a@ok': 1_000n, 'b@ok': 1_000n });
      sw.initiatePay('TXN-SAME', 'a@ok', 'b@ok', 100n);
      assert.throws(() => sw.initiatePay('TXN-SAME', 'a@ok', 'b@ok', 200n), /Idempotency conflict/);
    });

    it('property (1,000 cases): total money is strictly conserved after reconciliation under random faults and retries', () => {
      const vpas = ['u1@ok', 'u2@ok', 'u3@ok', 'u4@ok'] as const;
      const txnArb = fc
        .record({
          id: fc.integer({ min: 1, max: 12 }),
          pIdx: fc.integer({ min: 0, max: 3 }),
          rIdx: fc.integer({ min: 0, max: 3 }),
          amt: fc.bigInt({ min: 1n, max: 500n }),
          timeout: fc.boolean(),
          credited: fc.boolean(),
          decline: fc.boolean(),
        })
        .filter((t) => t.pIdx !== t.rIdx);

      fc.assert(
        fc.property(fc.array(txnArb, { minLength: 1, maxLength: 25 }), (txns) => {
          const sw = new UpiPaymentSwitch({
            'u1@ok': 5_000n,
            'u2@ok': 5_000n,
            'u3@ok': 5_000n,
            'u4@ok': 5_000n,
          });
          const initialTotal = sw.totalMoney();
          const seenIds = new Set<string>();

          for (const t of txns) {
            const txnId = `T-${t.id}`;
            if (seenIds.has(txnId)) {
              // Replay exact original payload to test idempotency
              const orig = sw.txns.get(txnId)!;
              sw.initiatePay(txnId, orig.payerVpa, orig.payeeVpa, orig.amountMinor);
            } else {
              sw.initiatePay(txnId, vpas[t.pIdx]!, vpas[t.rIdx]!, t.amt, {
                remitterDecline: t.decline,
                beneficiaryTimeout: t.timeout,
                beneficiaryActualCreditOnTimeout: t.credited,
              });
              seenIds.add(txnId);
            }
          }

          for (const id of seenIds) sw.reconcile(id);
          assert.equal(sw.totalMoney(), initialTotal);
          for (const bal of sw.balances.values()) {
            assert.equal(bal >= 0n, true);
          }
        }),
        { numRuns: 1000, seed: 2802 },
      );
    });
  });

  describe('3. Zoom WebRTC Topology Bandwidth & Transcoding Scaling', () => {
    it('proves P2P mesh upload collapse, SFU zero-transcode efficiency, Simulcast cap, and MCU compute cost', () => {
      const n = 50;
      const streamMbps = 2.0;
      const mesh = conferencingCost('mesh', n, streamMbps);
      const sfu = conferencingCost('sfu', n, streamMbps);
      const sim = conferencingCost('sfu-simulcast', n, streamMbps, 4);
      const mcu = conferencingCost('mcu', n, streamMbps);

      assert.equal(mesh.clientUploadMbps, 98); // 49 * 2 Mbps — saturates residential uplink
      assert.equal(sfu.clientUploadMbps, 2); // constant 1x uplink
      assert.equal(sfu.serverDecodes, 0);
      assert.equal(sim.clientDownloadMbps < sfu.clientDownloadMbps * 0.25, true);
      assert.equal(mcu.serverDecodes, 50);
      assert.equal(mcu.serverEncodes, 50);
      assert.equal(mcu.clientDownloadMbps, 2);
    });
  });

  describe('4. LinkedIn Bidirectional k-Hop BFS Differential Oracle', () => {
    it('property (1,000 graphs): bidirectional BFS matches naive BFS exact degree <= 3 and mutual connections', () => {
      const graphArb = fc
        .tuple(
          fc.integer({ min: 4, max: 14 }),
          fc.array(fc.tuple(fc.integer({ min: 0, max: 13 }), fc.integer({ min: 0, max: 13 })), {
            minLength: 0,
            maxLength: 35,
          }),
        )
        .map(([n, edges]) => {
          const g = new Map<string, Set<string>>();
          for (let i = 0; i < n; i++) g.set(`u${i}`, new Set());
          for (const [a, b] of edges) {
            const u = `u${a % n}`;
            const v = `u${b % n}`;
            if (u !== v) {
              g.get(u)!.add(v);
              g.get(v)!.add(u);
            }
          }
          return { n, graph: g as AdjacencyGraph };
        });

      fc.assert(
        fc.property(graphArb, ({ n, graph }) => {
          const src = 'u0';
          const dst = `u${n - 1}`;
          const naive = naiveBfsDegree(graph, src, dst, 3);
          const bidir = bidirectionalBfsDegree(graph, src, dst, 3);
          assert.equal(bidir.degree, naive.degree);

          const mutual = mutualConnections(graph, src, dst);
          const expectedMutual = [...(graph.get(src) ?? [])]
            .filter((x) => graph.get(dst)?.has(x))
            .sort();
          assert.deepEqual(mutual, expectedMutual);
        }),
        { numRuns: 1000, seed: 2804 },
      );
    });
  });

  describe('5. Zerodha Kite Pre-Trade RMS Margin & Order State Machine', () => {
    it('enforces atomic margin blocking, partial-fill cancel release, and forbids terminal resurrection', () => {
      const oms = new BrokerageOmsRms(10_000n);
      const o1 = oms.placeBuyOrder('ORD-1', 'INFY', 5, 1_500n); // blocks 7,500
      assert.equal(o1.state, 'OPEN');
      assert.equal(oms.availableMarginMinor, 2_500n);

      // Concurrent order exceeding remaining margin is rejected atomically
      const o2 = oms.placeBuyOrder('ORD-2', 'TCS', 2, 2_000n);
      assert.equal(o2.state, 'REJECTED');
      assert.equal(oms.availableMarginMinor, 2_500n);

      // Partial fill of 2 shares, then cancel remaining 3 shares -> releases 4,500
      oms.applyExchangeFill('ORD-1', 2);
      assert.equal(o1.state, 'PARTIAL');
      oms.cancelOrder('ORD-1');
      assert.equal(o1.state, 'CANCELLED');
      assert.equal(oms.availableMarginMinor, 7_000n);
      assert.equal(oms.blockedMarginMinor, 3_000n);

      // Terminal states cannot be mutated
      assert.throws(() => oms.applyExchangeFill('ORD-1', 1), /Illegal fill/);
      assert.throws(() => oms.cancelOrder('ORD-1'), /Cannot cancel terminal/);
    });
  });

  describe('6. Google Search Document-Partitioned Scatter-Gather Top-K Equivalence', () => {
    it('property (1,000 cases): shard-local Top-K + coordinator merge equals centralized global Top-K', () => {
      const docArb = fc.record({
        docId: fc.string({ minLength: 2, maxLength: 6 }),
        score: fc.integer({ min: 0, max: 10_000 }),
      });

      fc.assert(
        fc.property(
          fc.array(docArb, { minLength: 1, maxLength: 60 }),
          fc.integer({ min: 1, max: 8 }),
          fc.integer({ min: 1, max: 10 }),
          (rawDocs, shardCount, k) => {
            // Deduplicate docIds so tie-breaking is well-defined
            const unique = new Map<string, ScoredDoc>();
            for (const d of rawDocs) unique.set(d.docId, d);
            const docs = [...unique.values()];

            const shards: ScoredDoc[][] = Array.from({ length: shardCount }, () => []);
            docs.forEach((doc, idx) => shards[idx % shardCount]!.push(doc));

            assert.deepEqual(scatterGatherTopK(shards, k), centralizedTopK(docs, k));
          },
        ),
        { numRuns: 1000, seed: 2806 },
      );
    });
  });
});
