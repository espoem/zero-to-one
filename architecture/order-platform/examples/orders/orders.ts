// Everything that changes an order. Each method is one transaction.
import {
  Injectable,
  Module,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Outbox } from '@nestjs/outbox';
import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import { z } from 'zod';
import { advance, type OrderEvent, type OrderState } from '../lib/order-saga.ts';
import { item, text, type Item, type OrderMessage } from './contract.ts';
import { Database, transaction } from './database.ts';
import { log } from './log.ts';

export const newOrder = z.object({
  customer: text(100),
  items: z
    .array(item)
    .min(1)
    .max(20)
    .refine((items) => new Set(items.map(({ sku }) => sku)).size === items.length, {
      message: 'Send each product once, with its whole quantity.',
    }),
});
export type NewOrder = z.infer<typeof newOrder>;

export interface Order {
  readonly id: string;
  readonly state: OrderState;
  readonly reason: string | null;
  readonly items: readonly Item[];
  readonly totalCents: number;
}

const columns = `id, state, reason, items, total_cents::float8 AS "totalCents"`;

@Injectable()
export class Orders {
  constructor(
    private readonly database: Database,
    private readonly outbox: Outbox<pg.PoolClient>,
  ) {}

  /** The same key gives the same order, however often the request comes. */
  async place(input: NewOrder, requestKey: string, trace: string): Promise<Order> {
    const { customer, items } = input;
    const total = items.reduce((sum, { quantity, priceCents }) => sum + quantity * priceCents, 0);
    const { order, isNew } = await transaction(this.database, async (client) => {
      const { rows } = await client.query<Order>(
        `INSERT INTO orders (id, customer, request_key, items, total_cents, trace)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (customer, request_key) DO NOTHING RETURNING ${columns}`,
        [randomUUID(), customer, requestKey, JSON.stringify(items), total, trace],
      );
      const [order] = rows;
      if (order === undefined) {
        return { order: await this.findEarlier(client, input, requestKey), isNew: false };
      }
      await this.announce(client, { type: 'order.placed', orderId: order.id, items }, trace);
      return { order, isNew: true };
    });
    if (isNew) log('placed', trace, { order: order.id });
    return order;
  }

  private async findEarlier(
    client: pg.PoolClient,
    { customer, items }: NewOrder,
    requestKey: string,
  ): Promise<Order> {
    const { rows } = await client.query<Order & { same: boolean }>(
      `SELECT ${columns}, items = $3::jsonb AS same FROM orders
       WHERE customer = $1 AND request_key = $2`,
      [customer, requestKey, JSON.stringify(items)],
    );
    const { same, ...order } = rows[0]!;
    if (!same) throw new UnprocessableEntityException('This key belongs to another order.');
    return order;
  }

  async find(id: string): Promise<Order> {
    const { rows } = await this.database.query<Order>(
      `SELECT ${columns} FROM orders WHERE id = $1`,
      [id],
    );
    if (rows[0] === undefined) throw new NotFoundException();
    return rows[0];
  }

  /**
   * Applies an answer of the stock service or of the payment provider. The state itself shows
   * whether the event is a repetition, so no table of processed events is necessary.
   */
  async apply(id: string, event: OrderEvent, reason: string | null = null): Promise<void> {
    const { step, trace } = await transaction(this.database, async (client) => {
      const { rows } = await client.query<{ state: OrderState; trace: string }>(
        'SELECT state, trace FROM orders WHERE id = $1 FOR UPDATE',
        [id],
      );
      if (rows[0] === undefined) throw new UnknownOrder(id);
      const { state, trace } = rows[0];
      const step = advance(state, event);
      if (step === null) return { step, trace };
      await client.query(
        'UPDATE orders SET state = $2, reason = $3, charge_at = now() WHERE id = $1',
        [id, step.state, reason],
      );
      if (step.announce !== null) {
        await this.announce(client, { type: step.announce, orderId: id }, trace);
      }
      return { step, trace };
    });
    log(step?.state ?? 'repeated', trace, { order: id, event });
  }

  /** The key keeps the messages of one order in their order. */
  private async announce(client: pg.PoolClient, message: OrderMessage, trace: string) {
    const headers = { traceparent: trace };
    await this.outbox.add(client, {
      topic: 'orders',
      key: message.orderId,
      payload: message,
      headers,
    });
  }
}

/** An answer for an order that this database has never had. */
export class UnknownOrder extends Error {}

@Module({ providers: [Orders], exports: [Orders] })
export class OrdersModule {}
