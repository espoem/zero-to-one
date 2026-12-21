// Seeded-bug spec: mutant violates auditLoggerRedactsSecrets with a seeded bug, so exit 12 is expected.
// Bounds: one audit log call with a password field 'p1' and safe field 'ok' at clock 0, at most 1 log call.
// Unmodeled: recursive nested structures, JWT/Bearer/card/email patterns, circular references, and WORM sink delivery.
// Implementation: architecture/system-design/examples/lib/secure-by-design-core.ts (FieldRedactingAuditLogger, redactValue, maskSensitiveText).
import { FieldRedactingAuditLogger } from './mutants/field-redacting-audit-logger-bug.ts';

const logger = new FieldRedactingAuditLogger(() => 0);
let logged = false;
let passwordField = '';
let safeField = '';
let emittedContainsSecret = false;
let emittedCount = 0;
let violation = false;

export const logSecret = () => {
  if (logged) return;
  const entry = logger.log('login', 'alice', 'tenant-a', 'success', {
    password: 'p1',
    safe: 'ok',
  });
  const fields = entry.fields as { password: string; safe: string };
  passwordField = fields.password;
  safeField = fields.safe;
  const serialized = logger.emitted[0] ?? '';
  emittedContainsSecret = serialized.includes('p1');
  emittedCount = logger.emitted.length;
  if (passwordField !== '[REDACTED]' || safeField !== 'ok' || emittedContainsSecret) {
    violation = true;
  }
  logged = true;
};

// Invariant: [Module 26 §5.3](../../../modules/26-secure-by-design-architecture.md#53-framework-level-structured-audit-logging-and-automated-piisecret-masking)
// Sensitive keys are replaced with [REDACTED], benign fields survive, and emitted JSON never contains the raw secret.
export const auditLoggerRedactsSecrets = (): boolean => {
  if (violation) return false;
  if (!logged) return true;
  return (
    passwordField === '[REDACTED]' &&
    safeField === 'ok' &&
    !emittedContainsSecret &&
    emittedCount === 1
  );
};
