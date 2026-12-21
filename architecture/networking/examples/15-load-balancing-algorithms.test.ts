import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ConsistentHashRing,
  IpHashBalancer,
  LeastConnectionsBalancer,
  LeastResponseTimeP2CBalancer,
  RoundRobinBalancer,
  SmoothWeightedRoundRobinBalancer,
  type WeightedBackend,
} from './lib/15-load-balancing.ts';

describe('Module 13: Load Balancing Distribution Algorithms (L4 & L7)', () => {
  it('RoundRobin cycles uniformly across backends', () => {
    const rr = new RoundRobinBalancer(['b0', 'b1', 'b2']);
    const seq = Array.from({ length: 6 }, () => rr.next());
    assert.deepEqual(seq, ['b0', 'b1', 'b2', 'b0', 'b1', 'b2']);
  });

  it('SmoothWeightedRoundRobin produces exact Nginx [5, 1, 1] interleaving without bursts', () => {
    const swrr = new SmoothWeightedRoundRobinBalancer([
      { id: 'a', weight: 5 },
      { id: 'b', weight: 1 },
      { id: 'c', weight: 1 },
    ]);

    const cycle = Array.from({ length: 7 }, () => swrr.next());
    assert.deepEqual(cycle, ['a', 'a', 'b', 'a', 'c', 'a', 'a']);
    assert.deepEqual(swrr.snapshotCurrentWeights(), [0, 0, 0]);

    // Verify no 5-in-a-row burst across 70 requests and exact 50:10:10 ratio
    const counts = new Map<string, number>();
    let maxRunA = 0;
    let runA = 0;
    for (let i = 0; i < 70; i++) {
      const picked = swrr.next();
      counts.set(picked, (counts.get(picked) ?? 0) + 1);
      if (picked === 'a') {
        runA++;
        if (runA > maxRunA) maxRunA = runA;
      } else {
        runA = 0;
      }
    }
    assert.equal(counts.get('a'), 50);
    assert.equal(counts.get('b'), 10);
    assert.equal(counts.get('c'), 10);
    assert.ok(maxRunA <= 4, `Expected smooth interleaving without 5-burst, got run=${maxRunA}`);
  });

  it('LeastConnections routes around stalled in-flight requests and respects weights', () => {
    const lc = new LeastConnectionsBalancer([
      { id: 'srv-0', weight: 1 },
      { id: 'srv-1', weight: 2 },
      { id: 'srv-2', weight: 1 },
    ]);

    // Simulate srv-0 holding 1 active connection while weighted srv-1 absorbs the next pick
    assert.equal(lc.acquire(), 'srv-0'); // srv-0: 1/1
    assert.equal(lc.acquire(), 'srv-1'); // srv-1: 1/2
    assert.equal(lc.acquire(), 'srv-2'); // srv-2: 1/1
    // srv-1 has score 0.5 < 1.0, so it gets the 4th connection
    assert.equal(lc.acquire(), 'srv-1'); // srv-1: 2/2 = 1.0

    // Release srv-2 so it becomes least loaded (0/1)
    lc.release('srv-2');
    assert.equal(lc.acquire(), 'srv-2');
  });

  it('LeastResponseTimeEWMA + P2C detects latency spike and drains degraded backend', () => {
    const backends: WeightedBackend[] = Array.from({ length: 6 }, (_, i) => ({
      id: `node-${i}`,
      weight: 1,
    }));
    const lrt = new LeastResponseTimeP2CBalancer(backends, {
      alpha: 0.25,
      initialEwmaMs: 5,
      seed: 42,
    });

    // Warmup: node-2 degrades to 250ms while others stay at 5ms
    for (let i = 0; i < 120; i++) {
      const picked = lrt.acquire();
      const latency = picked === 'node-2' ? 250 : 5;
      lrt.release(picked, latency);
    }

    assert.ok(
      lrt.getEwma('node-2') > 50,
      `Expected degraded EWMA > 50ms (10x healthy 5ms baseline), got ${lrt.getEwma('node-2').toFixed(1)}`,
    );

    // Measure traffic share over next 600 requests with steady-state latencies
    const postCounts = new Map<string, number>();
    for (let i = 0; i < 600; i++) {
      const picked = lrt.acquire();
      postCounts.set(picked, (postCounts.get(picked) ?? 0) + 1);
      lrt.release(picked, picked === 'node-2' ? 250 : 5);
    }

    const degradedShare = (postCounts.get('node-2') ?? 0) / 600;
    assert.ok(
      degradedShare < 0.05,
      `Expected P2C+EWMA to shed slow node-2 (<5% share), got ${(degradedShare * 100).toFixed(2)}%`,
    );
  });

  it('IpHash exhibits RFC 6598 CGNAT hotspot skew across subscribers sharing a /24 gateway', () => {
    const backends = ['edge-0', 'edge-1', 'edge-2', 'edge-3', 'edge-4'];
    const ipHash = new IpHashBalancer(backends, true);

    // 250 distinct CGNAT subscribers in 100.64.42.0/24 (RFC 6598)
    const hitCounts = new Map<string, number>();
    for (let host = 1; host <= 250; host++) {
      const target = ipHash.route(`100.64.42.${host}`);
      hitCounts.set(target, (hitCounts.get(target) ?? 0) + 1);
    }

    // All 250 subscribers collapse onto a single backend under /24 IP hash
    const entries = [...hitCounts.entries()];
    assert.equal(entries.length, 1);
    const [onlyTarget, hits] = entries[0]!;
    assert.equal(hits, 250);
    assert.ok(backends.includes(onlyTarget));
  });

  it('ConsistentHashRing remaps ~1/(N+1) keys on node removal vs ~N/(N+1) for modulo IpHash', () => {
    const initialNodes = Array.from({ length: 10 }, (_, i) => `srv-${i}`);
    const afterRemoval = initialNodes.slice(0, 9); // Remove srv-9 (N+1=10 -> N=9)

    const ringBefore = new ConsistentHashRing(initialNodes, 150);
    const ringAfter = new ConsistentHashRing(afterRemoval, 150);

    const modBefore = new IpHashBalancer(initialNodes, false);
    const modAfter = new IpHashBalancer(afterRemoval, false);

    const totalKeys = 10_000;
    let ringMoved = 0;
    let ringSurvivorMoved = 0;
    let modMoved = 0;

    for (let k = 0; k < totalKeys; k++) {
      const key = `10.20.${Math.floor(k / 250)}.${k % 250}`;
      const rb = ringBefore.route(key);
      const ra = ringAfter.route(key);
      if (rb !== ra) {
        ringMoved++;
        if (rb !== 'srv-9') ringSurvivorMoved++;
      }

      if (modBefore.route(key) !== modAfter.route(key)) {
        modMoved++;
      }
    }

    const ringChurn = ringMoved / totalKeys;
    const modChurn = modMoved / totalKeys;

    // Theoretical consistent hash churn = 1 / (N + 1) = 10%; surviving keys should not relocate
    assert.ok(
      ringChurn > 0.06 && ringChurn < 0.14,
      `Expected ~10% consistent hash churn, got ${(ringChurn * 100).toFixed(2)}%`,
    );
    assert.equal(
      ringSurvivorMoved,
      0,
      'Keys on surviving nodes must never relocate on node removal',
    );

    // Theoretical modulo hash churn = N / (N + 1) = 90%
    assert.ok(
      modChurn > 0.85,
      `Expected ~90% modulo IP hash churn, got ${(modChurn * 100).toFixed(2)}%`,
    );
  });
});
