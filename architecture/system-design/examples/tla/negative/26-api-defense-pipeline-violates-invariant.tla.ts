// Seeded-bug spec: mutant violates apiDefenseGlobalCapShortCircuits with a seeded bug, so exit 12 is expected.
// Bounds: global limit 1 per 1000 ms window, one allowed origin, one authorized same-tenant reader, clock 0, at most 2 requests.
// Unmodeled: WAF signatures, CORS preflight, CSRF/NoSQL injection payloads, SPIFFE workloads, and response CSP nonces.
// Implementation: architecture/system-design/examples/lib/secure-by-design-core.ts (ApiDefensePipeline, PolicyEngine; constant-time CSRF adapter in secure-by-design-models.ts).
import {
  ApiDefensePipeline,
  TENANT_ISOLATION_FORBID,
  rbacPermit,
} from './mutants/api-defense-pipeline-bug.ts';

const pipeline = new ApiDefensePipeline({
  cors: { allowedOrigins: ['https://app.example.com'], allowCredentials: false },
  sessionCookie: { sameSite: 'Strict', httpOnly: true, secure: true },
  windowMs: 1000,
  globalLimitPerWindow: 1,
  perClientLimitPerWindow: 10,
  perTenantLimitPerWindow: 10,
  maxBodyBytes: 1000,
  internalPathPrefix: '/internal',
  allowedWorkloads: [],
  policies: [TENANT_ISOLATION_FORBID, rbacPermit('allow-reader', 'reader', ['read'])],
  nonceSource: () => 'n1',
});
let requests = 0;
let allowedCount = 0;
let secondShed = false;
let violation = false;

export const handleRequest = () => {
  if (requests >= 2) return;
  const res = pipeline.handle({
    method: 'GET',
    path: '/v1/items',
    nowMs: 0,
    headers: {},
    principal: {
      subject: 'alice',
      tenantId: 'tenant-a',
      roles: ['reader'],
      authAgeSeconds: 0,
    },
    action: 'read',
    resource: {
      id: 'res-1',
      tenantId: 'tenant-a',
      ownerSubject: 'alice',
      classification: 'public',
    },
  });
  if (requests === 0) {
    if (!res.allowed || res.status !== 200 || res.trace.length !== 9) violation = true;
    if (res.allowed) allowedCount += 1;
  } else {
    if (res.allowed || res.status !== 503 || res.stage !== 'EDGE_GLOBAL_CAP') violation = true;
    if (res.trace.length !== 1 || res.trace[0] !== 'EDGE_GLOBAL_CAP') violation = true;
    secondShed = !res.allowed;
  }
  requests += 1;
};

// Invariant: [Module 26 §4.2](../../../modules/26-secure-by-design-architecture.md#42-verified-fail-closed-pipeline-startup-and-policy-algebra)
// The first authorized request traverses all 9 layers; the second is short-circuited at EDGE_GLOBAL_CAP with status 503.
export const apiDefenseGlobalCapShortCircuits = (): boolean => {
  if (violation) return false;
  if (requests === 0) return true;
  if (requests === 1) return allowedCount === 1;
  return allowedCount === 1 && secondShed;
};
