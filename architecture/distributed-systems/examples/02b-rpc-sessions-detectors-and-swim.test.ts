import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CounterServer,
  type Net,
  heartbeatRun,
  leafCalls,
  phiExponential,
  runRpc,
  swimFalsePositives,
} from './lib/02b-rpc-sessions-swim.ts';

export { CounterServer, heartbeatRun, leafCalls, phiExponential, runRpc, swimFalsePositives };

describe('Module 02: at-most-once RPC under loss, delay and duplication', () => {
  const net: Net = { loss: 0.3, dup: 0.2, maxDelay: 8 };

  test('without deduplication retries execute side effects more than once', () => {
    const r = runRpc('none', 50, net, 7);
    assert.equal(r.completed, 50);
    assert.ok(r.server.executions > 50, `executions ${r.server.executions}`);
  });

  test('with a dedupe table every logical operation executes exactly once (200 seeds)', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const r = runRpc('dedupe', 40, net, seed);
      assert.equal(r.completed, 40);
      assert.equal(r.server.executions, 40, `seed ${seed}`);
      assert.equal(r.server.counter, 40);
    }
  });

  test('negative: GC that forgets acked entries re-executes delayed duplicates', () => {
    let violations = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const r = runRpc('dedupe-gc-naive', 40, { loss: 0.2, dup: 0.5, maxDelay: 30 }, seed);
      if (r.server.executions > 40) violations++;
    }
    assert.ok(violations > 0, 'a duplicate delayed past its own ack must be able to run twice');
  });

  test('a per-client GC watermark bounds the table and still never re-executes', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const r = runRpc('dedupe-gc-watermark', 40, { loss: 0.2, dup: 0.5, maxDelay: 30 }, seed);
      assert.equal(r.server.executions, 40, `seed ${seed}`);
      assert.ok(r.server.tableSize() <= 2, `table size ${r.server.tableSize()}`);
    }
  });
});

describe('Module 02: retry amplification is multiplicative and a retry budget bounds it', () => {
  test('3 layers x 3 attempts turn 1 request into 27 leaf calls', () => {
    assert.equal(leafCalls(3, 1, 3, null), 27);
    assert.equal(leafCalls(3, 1000, 3, null), 27_000);
  });
  test('a 10% retry budget per layer caps amplification near 1.1^layers', () => {
    const n = 10_000;
    const calls = leafCalls(3, n, 3, 0.1);
    assert.ok(calls <= n * 1.1 ** 3 + 3, `calls ${calls}`);
    assert.ok(calls >= n * 1.1 ** 3 - 3, 'the budget is actually used when everything fails');
  });
});

describe('Module 02: heartbeat detector with adaptive timeout is eventually perfect (diamond-P) after GST', () => {
  const base = { crashAt: null, gst: 2000, delta: 20, horizon: 6000 };

  test('eventual strong accuracy: no false suspicions well after GST for 100 seeds', () => {
    for (let seed = 1; seed <= 100; seed++) {
      const r = heartbeatRun({ ...base, seed, adaptive: true });
      assert.equal(r.falseSuspicionsAfter, 0, `seed ${seed}`);
      assert.ok(r.timeout >= 15);
    }
  });

  test('negative: a fixed timeout smaller than period + delta keeps flapping forever', () => {
    let flapping = 0;
    for (let seed = 1; seed <= 100; seed++) {
      if (heartbeatRun({ ...base, seed, adaptive: false }).falseSuspicionsAfter > 0) flapping++;
    }
    assert.ok(flapping > 90, `flapping seeds ${flapping}`);
  });

  test('strong completeness: a crashed process is suspected permanently', () => {
    for (let seed = 1; seed <= 100; seed++) {
      const r = heartbeatRun({ ...base, seed, adaptive: true, crashAt: 3000 });
      assert.equal(r.finalSuspectedWhenCrashed, true);
    }
  });
});

describe('Module 02: exponential phi is -log10(P_later) and independent of variance', () => {
  test('phi = 8 exactly when the silence is 8 * ln(10) means long', () => {
    const mean = 1000;
    const t8 = 8 * Math.LN10 * mean;
    assert.ok(Math.abs(phiExponential(t8, mean) - 8) < 1e-9);
    assert.ok(Math.abs(Math.exp(-t8 / mean) - 1e-8) < 1e-12, 'P_later = exp(-t/mean) = 1e-8');
  });
  test('doubling the mean interval halves phi for the same silence', () => {
    assert.ok(Math.abs(phiExponential(5000, 1000) / phiExponential(5000, 2000) - 2) < 1e-12);
  });
});

describe('Module 02: SWIM indirect probes mask a single degraded link at constant message cost', () => {
  test('k = 0 (direct only) wrongly suspects a live node most periods; k = 3 almost never', () => {
    const direct = swimFalsePositives(50, 0, 2000, 1, 0.8, 0.02);
    const indirect = swimFalsePositives(50, 3, 2000, 1, 0.8, 0.02);
    assert.ok(direct.falseSuspects > 800, `direct ${direct.falseSuspects}`);
    assert.ok(indirect.falseSuspects < 40, `indirect ${indirect.falseSuspects}`);
  });
  test('per-period messages are bounded by 1 + 4k regardless of cluster size', () => {
    for (const n of [10, 100, 10_000]) {
      const r = swimFalsePositives(n, 3, 500, 2, 0.8, 0.02);
      assert.ok(
        r.maxMessagesPerNodePeriod <= 1 + 4 * 3,
        `n=${n} msgs=${r.maxMessagesPerNodePeriod}`,
      );
    }
  });
});
