/** One message in the outbox table. */
export interface OutboxRow {
  state: 'waiting' | 'leased' | 'done';
  /** Grows with each claim. Only the owner of the newest token may write the result. */
  token: number;
  leaseEnds: number;
}

/** What a consumer keeps in its own database. */
export interface Consumer {
  /** The IDs of all messages that it has processed. */
  inbox: number[];
  /** Counts the effects, for example the rows in a calendar. */
  effects: number;
}

export const newRow: OutboxRow = { state: 'waiting', token: 0, leaseEnds: 0 };

/** A relay takes the message for a while. The result is `undefined` if somebody else has it. */
export function claim(row: OutboxRow, now: number, lease: number): OutboxRow | undefined {
  const free = row.state === 'waiting' || (row.state === 'leased' && row.leaseEnds <= now);
  if (!free) return undefined;
  return { state: 'leased', token: row.token + 1, leaseEnds: now + lease };
}

/** A relay reports the result of the delivery. Reports of an old claim change nothing. */
export function settle(row: OutboxRow, token: number, delivered: boolean): OutboxRow {
  if (row.state !== 'leased' || row.token !== token) return row;
  return { ...row, state: delivered ? 'done' : 'waiting' };
}

/** The inbox entry and the effect are written in one transaction. */
export function consume(consumer: Consumer, id: number): Consumer {
  if (consumer.inbox.includes(id)) return consumer;
  return { inbox: [...consumer.inbox, id], effects: consumer.effects + 1 };
}
