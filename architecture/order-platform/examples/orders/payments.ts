// Charges reserved orders. The order itself is the job, so a slow provider delays only payments.
import {
  Injectable,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { setTimeout as sleep } from 'node:timers/promises';
import { z } from 'zod';
import { stateToCharge } from '../lib/order-saga.ts';
import { Database } from './database.ts';
import { log } from './log.ts';
import { Orders } from './orders.ts';
import { settings } from './settings.ts';

interface Job {
  readonly id: string;
  readonly totalCents: number;
  readonly trace: string;
  readonly attempts: number;
}

const answer = z.object({ state: z.enum(['paid', 'declined']) });

@Injectable()
export class Payments implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly stopping = new AbortController();
  private running: Promise<void> | undefined;

  constructor(
    private readonly database: Database,
    private readonly orders: Orders,
  ) {}

  onApplicationBootstrap(): void {
    this.running = this.run();
  }

  private async run(): Promise<void> {
    const { signal } = this.stopping;
    while (!signal.aborted) {
      try {
        const jobs = await this.claim();
        await Promise.all(jobs.map((job) => this.charge(job)));
        if (jobs.length > 0) continue;
      } catch (error) {
        console.error('payments:', String(error));
      }
      await sleep(100, undefined, { signal }).catch(() => undefined);
    }
  }

  /**
   * Takes orders for this worker. `charge_at` moves before the call and not after it. If the
   * worker dies, the order comes again by itself.
   */
  private async claim(): Promise<Job[]> {
    const { rows } = await this.database.query<Job>(
      `UPDATE orders SET attempts = attempts + 1,
         charge_at = now() + least(attempts + 1, 10) * $1 * interval '1 ms'
       WHERE id IN (SELECT id FROM orders WHERE state = '${stateToCharge}' AND charge_at <= now()
                    ORDER BY charge_at LIMIT 10 FOR UPDATE SKIP LOCKED)
       RETURNING id, total_cents::float8 AS "totalCents", trace, attempts`,
      [settings.CHARGE_AGAIN_MS],
    );
    return rows;
  }

  /**
   * No answer means "unknown", not "declined". The provider may have taken the money. The order
   * stays reserved, and the next attempt asks again with the same key.
   */
  private async charge({ id, totalCents, trace, attempts }: Job): Promise<void> {
    try {
      const response = await fetch(`${settings.PROVIDER_URL}/charges`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'idempotency-key': id, traceparent: trace },
        body: JSON.stringify({ totalCents }),
        signal: AbortSignal.timeout(settings.PROVIDER_TIMEOUT_MS),
      });
      if (!response.ok) throw new Error(`status ${response.status}`);
      const { state } = answer.parse(await response.json());
      await this.orders.apply(id, state, state === 'declined' ? 'the payment was declined' : null);
    } catch (error) {
      log('charge again', trace, { order: id, attempts, error: String(error) });
    }
  }

  async onApplicationShutdown(): Promise<void> {
    this.stopping.abort();
    await this.running;
  }
}
