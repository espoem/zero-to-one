// Module 11: Cluster Security Hardening (CKS): RBAC, PSA, and CEL Admission
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateRbac,
  evaluatePodSecurity,
  evaluateAdmissionPolicy,
  evaluateCelExpression,
  type RbacRule,
  type AdmissionRequest,
  type ValidatingAdmissionPolicy,
} from './lib/kubernetes-model.ts';

test('RBAC evaluator enforces least privilege and handles wildcards', () => {
  const readOnlyRules: RbacRule[] = [
    {
      apiGroups: [''],
      resources: ['pods', 'services'],
      verbs: ['get', 'list', 'watch'],
    },
  ];

  assert.equal(evaluateRbac(readOnlyRules, { apiGroup: '', resource: 'pods', verb: 'get' }), true);
  assert.equal(
    evaluateRbac(readOnlyRules, { apiGroup: '', resource: 'pods', verb: 'delete' }),
    false,
  );
  assert.equal(
    evaluateRbac(readOnlyRules, { apiGroup: '', resource: 'secrets', verb: 'get' }),
    false,
  );

  const clusterAdminRules: RbacRule[] = [
    {
      apiGroups: ['*'],
      resources: ['*'],
      verbs: ['*'],
    },
  ];
  assert.equal(
    evaluateRbac(clusterAdminRules, { apiGroup: 'apps', resource: 'deployments', verb: 'delete' }),
    true,
  );
});

test('negative test: Pod Security Admission baseline level rejects privileged containers and host namespaces', () => {
  const privilegedPod = {
    spec: {
      hostPID: true,
      containers: [
        {
          securityContext: { privileged: true },
        },
      ],
    },
  };

  const baselineResult = evaluatePodSecurity(privilegedPod, 'baseline');
  assert.equal(baselineResult.allowed, false);
  assert.ok(baselineResult.violations.some((v) => v.includes('hostPID is forbidden')));
  assert.ok(baselineResult.violations.some((v) => v.includes('privileged container')));

  // Privileged level permits everything
  const privilegedResult = evaluatePodSecurity(privilegedPod, 'privileged');
  assert.equal(privilegedResult.allowed, true);
});

test('negative test: Pod Security Admission restricted level requires runAsNonRoot, dropped capabilities, and seccomp', () => {
  const nonCompliantPod = {
    spec: {
      hostPID: false,
      containers: [
        {
          securityContext: {
            privileged: false,
            allowPrivilegeEscalation: true, // Violation!
          },
        },
      ],
    },
  };

  const result = evaluatePodSecurity(nonCompliantPod, 'restricted');
  assert.equal(result.allowed, false);
  assert.ok(result.violations.some((v) => v.includes('runAsNonRoot must be true')));
  assert.ok(result.violations.some((v) => v.includes('allowPrivilegeEscalation must be false')));
  assert.ok(result.violations.some((v) => v.includes('capabilities.drop must contain ALL')));
  assert.ok(result.violations.some((v) => v.includes('seccompProfile must be RuntimeDefault')));

  // Fully hardened pod passes restricted
  const hardenedPod = {
    spec: {
      securityContext: {
        runAsNonRoot: true,
        seccompProfile: { type: 'RuntimeDefault' },
      },
      containers: [
        {
          securityContext: {
            privileged: false,
            allowPrivilegeEscalation: false,
            capabilities: { drop: ['ALL'], add: ['NET_BIND_SERVICE'] },
          },
        },
      ],
    },
  };

  const hardenedResult = evaluatePodSecurity(hardenedPod, 'restricted');
  assert.equal(hardenedResult.allowed, true);
  assert.equal(hardenedResult.violations.length, 0);
});

test('ValidatingAdmissionPolicy CEL evaluates container ports and capabilities with first-denial short circuit', () => {
  const request = (object: Record<string, unknown>): AdmissionRequest => ({
    operation: 'CREATE',
    resource: { group: '', version: 'v1', resource: 'pods' },
    namespace: 'production',
    object,
  });

  const portPolicy: ValidatingAdmissionPolicy = {
    spec: {
      failurePolicy: 'Fail',
      matchConstraints: {
        resourceRules: [
          {
            apiGroups: [''],
            apiVersions: ['v1'],
            operations: ['CREATE', 'UPDATE'],
            resources: ['pods'],
          },
        ],
      },
      validations: [
        {
          expression:
            'object.spec.containers.all(c, !has(c.ports) || c.ports.all(p, p.containerPort >= 1024))',
          message: 'Security Violation: Binding container ports below 1024 is prohibited.',
        },
      ],
    },
  };

  const privilegedPort = evaluateAdmissionPolicy(
    request({
      spec: { containers: [{ name: 'web', ports: [{ containerPort: 80 }] }] },
    }),
    portPolicy,
  );
  assert.equal(privilegedPort.decision, 'Deny');
  assert.equal(privilegedPort.failedValidationIndex, 0);
  assert.ok(privilegedPort.message?.includes('ports below 1024'));

  const highPort = evaluateAdmissionPolicy(
    request({
      spec: { containers: [{ name: 'web', ports: [{ containerPort: 8080 }] }] },
    }),
    portPolicy,
  );
  assert.equal(highPort.decision, 'Admit');

  const capabilityPolicy: ValidatingAdmissionPolicy = {
    spec: {
      failurePolicy: 'Fail',
      matchConstraints: { resourceRules: [{ resources: ['pods'] }] },
      validations: [
        {
          expression:
            "object.spec.containers.all(c, has(c.securityContext.capabilities.drop) && c.securityContext.capabilities.drop.exists(d, d == 'ALL'))",
          message: 'capabilities.drop must contain ALL',
        },
      ],
    },
  };
  const missingDrop = evaluateAdmissionPolicy(
    request({ spec: { containers: [{ name: 'worker', securityContext: {} }] } }),
    capabilityPolicy,
  );
  assert.equal(missingDrop.decision, 'Deny');
  const droppedAll = evaluateAdmissionPolicy(
    request({
      spec: {
        containers: [{ name: 'worker', securityContext: { capabilities: { drop: ['ALL'] } } }],
      },
    }),
    capabilityPolicy,
  );
  assert.equal(droppedAll.decision, 'Admit');

  const twoFailures: ValidatingAdmissionPolicy = {
    spec: {
      validations: [
        { expression: 'false', message: 'first failure' },
        { expression: 'false', message: 'second failure' },
      ],
    },
  };
  const firstDenial = evaluateAdmissionPolicy(request({ spec: { containers: [] } }), twoFailures);
  assert.equal(firstDenial.decision, 'Deny');
  assert.equal(firstDenial.failedValidationIndex, 0);
  assert.equal(firstDenial.message, 'first failure');
  assert.equal(evaluateCelExpression("drops.exists(c, c == 'ALL')", { drops: ['ALL'] }), true);
});
