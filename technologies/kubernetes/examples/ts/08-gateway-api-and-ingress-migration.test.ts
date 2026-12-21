// Module 08: Gateway API v1.6 and Ingress Migration
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateCrossNamespaceRouting,
  evaluateGatewayRouteMatch,
  auditIngressControllerMigration,
  type ReferenceGrant,
  type HTTPRouteBackendRef,
  type HTTPRouteResource,
} from './lib/kubernetes-model.ts';

test('negative test: retired k8s.io/ingress-nginx post-March 2026 retirement triggers Gateway API migration recommendation (Gotcha #17)', () => {
  const audit = auditIngressControllerMigration('nginx', true, false);
  assert.equal(audit.status, 'NonCompliant');
  assert.ok(audit.recommendation.includes('ingress-nginx'));
  assert.ok(audit.recommendation.includes('Gateway API v1.5'));

  const compliantAudit = auditIngressControllerMigration('custom', false, true);
  assert.equal(compliantAudit.status, 'Compliant');
});

test('negative test: cross-namespace HTTPRoute backend reference fails without ReferenceGrant', () => {
  const backend: HTTPRouteBackendRef = {
    name: 'order-service',
    namespace: 'inventory', // Cross-namespace backend!
    port: 8080,
  };

  const grants: ReferenceGrant[] = []; // No ReferenceGrant created in inventory namespace

  const result = evaluateCrossNamespaceRouting('frontend', backend, grants);

  assert.equal(result.allowed, false);
  assert.ok(result.condition.includes('ResolvedRefs: False'));
  assert.ok(result.condition.includes('ReferenceGrant missing in target namespace'));
});

test('cross-namespace routing succeeds when ReferenceGrant permits route namespace', () => {
  const backend: HTTPRouteBackendRef = {
    name: 'order-service',
    namespace: 'inventory',
    port: 8080,
  };

  const grants: ReferenceGrant[] = [
    {
      metadata: { name: 'allow-frontend-routes', namespace: 'inventory' },
      spec: {
        from: [{ group: 'gateway.networking.k8s.io', kind: 'HTTPRoute', namespace: 'frontend' }],
        to: [{ group: '', kind: 'Service', name: 'order-service' }],
      },
    },
  ];

  const result = evaluateCrossNamespaceRouting('frontend', backend, grants);

  assert.equal(result.allowed, true);
  assert.equal(result.condition, 'ResolvedRefs: True');
});

test('intra-namespace routing succeeds without ReferenceGrant', () => {
  const backend: HTTPRouteBackendRef = {
    name: 'user-service',
    namespace: 'frontend', // Same namespace
    port: 3000,
  };

  const result = evaluateCrossNamespaceRouting('frontend', backend, []);
  assert.equal(result.allowed, true);
  assert.equal(result.condition, 'ResolvedRefs: True');
});

test('Gateway API route precedence selects exact hostname, exact path, and earliest route deterministically', () => {
  const routes: HTTPRouteResource[] = [
    {
      metadata: {
        name: 'wildcard-long',
        namespace: 'edge',
        creationTimestamp: '2026-01-01T00:00:00Z',
      },
      spec: {
        hostnames: ['*.example.com'],
        rules: [
          {
            matches: [{ path: { type: 'PathPrefix', value: '/api/v1/users' } }],
            backendRefs: [{ name: 'wildcard-svc', port: 80 }],
          },
        ],
      },
    },
    {
      metadata: {
        name: 'exact-short',
        namespace: 'edge',
        creationTimestamp: '2026-01-02T00:00:00Z',
      },
      spec: {
        hostnames: ['api.example.com'],
        rules: [
          {
            matches: [{ path: { type: 'PathPrefix', value: '/api' } }],
            backendRefs: [{ name: 'exact-short-svc', port: 80 }],
          },
        ],
      },
    },
    {
      metadata: {
        name: 'exact-long',
        namespace: 'edge',
        creationTimestamp: '2026-01-03T00:00:00Z',
      },
      spec: {
        hostnames: ['api.example.com'],
        rules: [
          {
            matches: [{ path: { type: 'Exact', value: '/api/v1/users' } }],
            backendRefs: [{ name: 'exact-users-svc', port: 80 }],
          },
        ],
      },
    },
  ];

  const exact = evaluateGatewayRouteMatch(
    { host: 'api.example.com', path: '/api/v1/users' },
    routes,
  );
  assert.equal(exact.status, 200);
  if (exact.status === 200) {
    assert.equal(exact.winner.routeName, 'exact-long');
    assert.deepEqual(exact.backendRefs, [{ name: 'exact-users-svc', port: 80 }]);
  }

  const wildcard = evaluateGatewayRouteMatch(
    { host: 'shop.example.com', path: '/api/v1/users/42' },
    routes,
  );
  assert.equal(wildcard.status, 200);
  if (wildcard.status === 200) {
    assert.equal(wildcard.winner.routeName, 'wildcard-long');
  }

  const missing = evaluateGatewayRouteMatch(
    { host: 'api.other.com', path: '/api/v1/users' },
    routes,
  );
  assert.deepEqual(missing, { status: 404, reason: 'Not Found' });

  const earliestTie: HTTPRouteResource[] = [
    {
      metadata: { name: 'z-earlier', namespace: 'edge', creationTimestamp: '2026-01-01T00:00:00Z' },
      spec: {
        hostnames: ['tie.example.com'],
        rules: [
          {
            matches: [{ path: { type: 'PathPrefix', value: '/same' } }],
            backendRefs: [{ name: 'early', port: 80 }],
          },
        ],
      },
    },
    {
      metadata: { name: 'a-later', namespace: 'edge', creationTimestamp: '2026-01-02T00:00:00Z' },
      spec: {
        hostnames: ['tie.example.com'],
        rules: [
          {
            matches: [{ path: { type: 'PathPrefix', value: '/same' } }],
            backendRefs: [{ name: 'late', port: 80 }],
          },
        ],
      },
    },
  ];
  const tie = evaluateGatewayRouteMatch({ host: 'tie.example.com', path: '/same/x' }, earliestTie);
  assert.equal(tie.status, 200);
  if (tie.status === 200) {
    assert.equal(tie.winner.routeName, 'z-earlier');
  }
});
