import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { AimdSimulator, CubicModel, TokenBucket } from './lib/07-congestion.ts';

describe('Module 07: Congestion Control Mathematics (AIMD & CUBIC)', () => {
  it('simulates Slow Start exponential doubling and Congestion Avoidance linear increase', () => {
    const sim = new AimdSimulator(1, 4, 1);

    // Initial cwnd = 1. Receive 1 ACK -> cwnd becomes 2
    sim.onAck();
    assert.equal(sim.cwnd, 2);

    // In Slow Start, receiving 2 ACKs for this RTT -> cwnd becomes 4 (reaches ssthresh)
    sim.onAck();
    sim.onAck();
    assert.equal(sim.cwnd, 4);

    // Now in Congestion Avoidance (cwnd >= ssthresh).
    // Receiving 4 ACKs across 1 full RTT should increment cwnd by ~1 MSS
    const cwndBefore = sim.cwnd;
    for (let i = 0; i < 4; i++) {
      sim.onAck();
    }
    const delta = sim.cwnd - cwndBefore;
    assert.ok(Math.abs(delta - 1.0) < 0.15, `Expected delta close to 1.0, got ${delta}`);
  });

  it('proves CUBIC (RFC 9438) reaches wMax at t = K and expands convexly beyond', () => {
    const wMax = 100;
    const cubic = new CubicModel(wMax, 0.4, 0.7);

    // At t = 0 (immediately after reduction)
    const w0 = cubic.computeWindow(0);
    assert.ok(w0 < wMax, `Window at t=0 (${w0}) should be less than wMax (${wMax})`);
    assert.ok(Math.abs(w0 - wMax * 0.7) < 1.0, `Expected w0 close to beta * wMax (70), got ${w0}`);

    // At t = K: window MUST equal wMax
    const wK = cubic.computeWindow(cubic.K);
    assert.ok(Math.abs(wK - wMax) < 1e-9, `Expected wK to equal wMax (100), got ${wK}`);

    // For t > K: window probes convexly above wMax
    const wProbing = cubic.computeWindow(cubic.K + 2.0);
    assert.ok(wProbing > wMax, `Expected wProbing (${wProbing}) > wMax (${wMax})`);
  });

  it('enforces bounded token-bucket burst and refill arithmetic', () => {
    const bucket = new TokenBucket(3, 2, 0); // capacity 3 tokens, refill 2 tokens/sec

    // Burst up to capacity is admitted immediately at t = 0
    assert.equal(bucket.allow(0), true);
    assert.equal(bucket.allow(0), true);
    assert.equal(bucket.allow(0), true);
    assert.equal(bucket.allow(0), false); // bucket empty: fourth packet is dropped

    // After 1s, exactly 2 tokens have refilled (capped at capacity 3)
    assert.equal(bucket.availableTokens(), 0);
    assert.equal(bucket.allow(1000), true);
    assert.equal(bucket.allow(1000), true);
    assert.equal(bucket.allow(1000), false);

    // After 0.5s, 1 token refills; idle for 10s cannot exceed capacity 3
    assert.equal(bucket.allow(1500), true);
    assert.equal(bucket.allow(1500), false);
    assert.equal(bucket.availableTokens(), 3 - 3 + 1 - 1 + 0); // bounded at 0 after consumption

    // Fill to capacity after long idle: no more than 3 consecutive admissions
    assert.equal(bucket.allow(20_000), true);
    assert.equal(bucket.availableTokens(), 2);
  });
});
