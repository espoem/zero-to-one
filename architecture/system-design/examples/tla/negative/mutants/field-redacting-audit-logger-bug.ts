// Faithful copy of FieldRedactingAuditLogger from architecture/system-design/examples/lib/secure-by-design-core.ts
// with one seeded bug: log() bypasses redactValue on the fields payload.
import { maskSensitiveText, type AuditEvent } from '../../../lib/secure-by-design-core.ts';

export class FieldRedactingAuditLogger {
  readonly emitted: string[] = [];
  private readonly clock: () => number;
  constructor(clock: () => number) {
    this.clock = clock;
  }

  log(
    event: string,
    actor: string,
    tenant: string,
    outcome: AuditEvent['outcome'],
    fields: unknown,
  ): AuditEvent {
    const entry: AuditEvent = {
      ts: new Date(this.clock()).toISOString(),
      event,
      actor: maskSensitiveText(actor),
      tenant,
      outcome,
      fields, // Seeded bug: logs raw fields without redactValue.
    };
    this.emitted.push(JSON.stringify(entry));
    return entry;
  }
}
