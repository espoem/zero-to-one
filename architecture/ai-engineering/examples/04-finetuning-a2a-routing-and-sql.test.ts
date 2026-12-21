import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  estimateLoraAndVram,
  dpoLoss,
  validateA2AAgentCard,
  parseMcpRfc9728Challenge,
  validateReadOnlySql,
  routeWithCascade,
  type ToolDef,
  dynamicToolSearch,
} from './lib/04-finetuning-routing.ts';

describe('Fine-Tuning Math, A2A/MCP Discovery, Text-to-SQL Gate & Cascading Routing', () => {
  it('proves LoRA parameter reduction and QLoRA NF4 VRAM savings vs full fine-tuning', () => {
    const est = estimateLoraAndVram({
      totalModelParamsB: 70,
      hiddenDim: 8192,
      adaptedMatricesCount: 80 * 4, // 80 layers x (Q, K, V, O)
      rank: 16,
    });

    assert.equal(est.fullParamsPerMatrix, 67_108_864);
    assert.equal(est.loraParamsPerMatrix, 262_144);
    assert.ok(est.trainableRatio < 0.002, 'LoRA trainable ratio should stay under 0.2%');
    assert.ok(est.fullFtVramGb > 1000, '70B full FT AdamW exceeds 1 TB VRAM');
    assert.ok(
      est.qloraVramGb < 45,
      '70B QLoRA base + adapters fits under 45 GB before activations',
    );
    assert.ok(est.qloraVramGb < est.loraVramGb && est.loraVramGb < est.fullFtVramGb);

    assert.throws(
      () =>
        estimateLoraAndVram({
          totalModelParamsB: 8,
          hiddenDim: 4096,
          adaptedMatricesCount: 128,
          rank: 0,
        }),
      /LoRA rank/,
    );
  });

  it('proves DPO loss strictly decreases as preferred log-ratio rises above rejected', () => {
    const inverted = dpoLoss({
      policyLogProbChosen: -12,
      refLogProbChosen: -10,
      policyLogProbRejected: -8,
      refLogProbRejected: -10,
      beta: 0.1,
    });
    const aligned = dpoLoss({
      policyLogProbChosen: -8,
      refLogProbChosen: -10,
      policyLogProbRejected: -12,
      refLogProbRejected: -10,
      beta: 0.1,
    });

    assert.ok(inverted.implicitRewardMargin < 0);
    assert.ok(aligned.implicitRewardMargin > 0);
    assert.ok(
      aligned.loss < inverted.loss,
      'Aligned policy must have lower DPO loss than inverted policy',
    );
    assert.ok(aligned.loss < Math.log(2), 'Positive margin must beat random-chance log(2) loss');
  });

  it('validates A2A Agent Cards and MCP RFC 9728 Protected Resource Metadata headers', () => {
    const validCard = validateA2AAgentCard({
      name: 'billing-specialist',
      description: 'Resolves invoice discrepancies and refund eligibility.',
      url: 'https://agents.example.com/a2a',
      version: '1.0.0',
      skills: [{ id: 'refund-check', name: 'Refund Eligibility Check' }],
      securitySchemes: { oauth2: { type: 'oauth2' } },
    });
    assert.equal(validCard.ok, true);

    const insecureCard = validateA2AAgentCard({
      name: 'spoofed-agent',
      description: 'Plain HTTP agent',
      url: 'http://agents.example.com/a2a',
      version: '1.0.0',
      skills: [{ id: 's1', name: 'S1' }],
    });
    assert.equal(insecureCard.ok, false);

    const validHeader = parseMcpRfc9728Challenge(
      'Bearer resource_metadata="https://mcp.example.com/.well-known/oauth-protected-resource", scope="tools:read"',
    );
    assert.equal(validHeader.ok, true);
    if (validHeader.ok) {
      assert.equal(validHeader.scope, 'tools:read');
    }

    const badHeader = parseMcpRfc9728Challenge(
      'Bearer resource_metadata="http://evil.example.com/metadata"',
    );
    assert.equal(badHeader.ok, false);
  });

  it('enforces Text-to-SQL read-only allow-lists and blocks DML, stacked queries, and comment smuggling', () => {
    const allowed = new Set(['orders', 'customers']);

    const safe = validateReadOnlySql(
      'SELECT c.region, COUNT(*) FROM orders o JOIN customers c ON o.customer_id = c.id GROUP BY c.region',
      allowed,
      200,
    );
    assert.equal(safe.ok, true);
    if (safe.ok) {
      assert.match(safe.normalizedSql, /LIMIT 200$/);
    }

    // Negative tests: stacked query, comment-smuggled DELETE, unauthorized table, excessive LIMIT
    assert.equal(validateReadOnlySql('SELECT * FROM orders; DROP TABLE orders', allowed).ok, false);
    assert.equal(
      validateReadOnlySql('/* harmless */ DELETE FROM orders WHERE id = 1', allowed).ok,
      false,
    );
    assert.equal(validateReadOnlySql('SELECT * FROM payroll_secrets LIMIT 10', allowed).ok, false);
    assert.equal(validateReadOnlySql('SELECT * FROM orders LIMIT 50000', allowed, 500).ok, false);
  });

  it('proves model cascading reduces expected cost and dynamic tool search bounds prompt tool count', () => {
    const confidences = [0.95, 0.91, 0.88, 0.92, 0.45, 0.96, 0.89, 0.3, 0.94, 0.9];
    const fastCost = 0.001;
    const frontierCost = 0.02;

    const cascadeTotal = confidences.reduce(
      (sum, c) =>
        sum +
        routeWithCascade({
          fastConfidence: c,
          threshold: 0.85,
          fastCostUsd: fastCost,
          frontierCostUsd: frontierCost,
        }).estimatedCostUsd,
      0,
    );
    const frontierOnlyTotal = confidences.length * frontierCost;
    assert.ok(
      cascadeTotal < frontierOnlyTotal * 0.3,
      'Cascading 80% to fast model cuts spend by >70%',
    );

    const registry: ToolDef[] = Array.from({ length: 60 }, (_, idx) => ({
      name: idx === 42 ? 'stripe_refund_invoice' : `internal_tool_${idx}`,
      description:
        idx === 42
          ? 'Issue a partial or full refund for a Stripe invoice'
          : 'Generic operational helper',
    }));
    const selected = dynamicToolSearch('refund stripe invoice', registry, 5);
    assert.equal(selected.length, 5);
    assert.equal(selected[0]?.name, 'stripe_refund_invoice');
  });
});
