import test from 'node:test';
import assert from 'node:assert';
import { AlertmanagerRouter, RuleEvaluator } from './lib/observability-model.ts';

test('07 - Alertmanager routing tree and receiver matching', () => {
  const receiver = AlertmanagerRouter.route({ labels: { team: 'payment' }, severity: 'critical' }, [
    'default',
  ]);
  assert.strictEqual(receiver, 'pager-payment-team');
  assert.strictEqual(
    AlertmanagerRouter.route({ labels: { team: 'search' }, severity: 'warning' }, [
      'default',
      'slack',
    ]),
    'default',
  );
});

test('07 - PENDING to FIRING transition with for duration', () => {
  const evaluator = new RuleEvaluator(300);
  assert.strictEqual(evaluator.evaluate(true, 0), 'PENDING');
  assert.strictEqual(evaluator.evaluate(true, 299), 'PENDING');
  assert.strictEqual(evaluator.evaluate(true, 300), 'FIRING');
  assert.strictEqual(evaluator.evaluate(false, 301), 'INACTIVE');
});

test('07 - Alertmanager inhibition rule self-inhibition check (Gotcha #11)', () => {
  const identical = {
    sourceMatchers: { alertname: 'node_down' },
    targetMatchers: { alertname: 'node_down' },
    equalLabels: ['instance'],
  };
  assert.throws(() => AlertmanagerRouter.validateInhibitionRule(identical), /Self-inhibition/);
  const rule = {
    sourceMatchers: { alertname: 'node_down' },
    targetMatchers: { alertname: 'pod_unhealthy' },
    equalLabels: ['instance'],
  };
  assert.strictEqual(
    AlertmanagerRouter.inhibits(
      { alertname: 'node_down', instance: 'n1' },
      { alertname: 'pod_unhealthy', instance: 'n1' },
      rule,
    ),
    true,
  );
  assert.strictEqual(
    AlertmanagerRouter.inhibits(
      { alertname: 'node_down', instance: 'n1' },
      { alertname: 'pod_unhealthy', instance: 'n2' },
      rule,
    ),
    false,
  );
});

test('07 - Dead-man s-switch Watchdog alert simulation (Gotcha #16)', () => {
  assert.strictEqual(AlertmanagerRouter.deadManTriggered(null, 100, 60), true);
  assert.strictEqual(AlertmanagerRouter.deadManTriggered(30, 100, 60), true);
  assert.strictEqual(AlertmanagerRouter.deadManTriggered(60, 100, 60), false);
});
