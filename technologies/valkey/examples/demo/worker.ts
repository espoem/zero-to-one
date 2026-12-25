// Sends a mail for each order, and gives back the pieces of expired reservations.
import { setTimeout as sleep } from 'node:timers/promises';
import type { GlideClient } from '@valkey/valkey-glide';
import { type Job, work } from '../lib/06-worker.ts';
import { group, openClient, ordersOf, outsideUrl, product, saleKeys } from './config.ts';

const stopping = new AbortController();
process.once('SIGTERM', () => stopping.abort());
const { signal } = stopping;

async function sendMail({ id, fields }: Job): Promise<void> {
  // The ID of the order makes a repetition harmless.
  const response = await fetch(`${outsideUrl}/mails/${id}`, {
    method: 'PUT',
    body: fields.get('customer') ?? '',
  });
  if (!response.ok) throw new Error(`the mail service answered ${response.status}`);
}

/** Goes on after an error, for example when the server restarts. The client connects again itself. */
async function keepDoing(name: string, step: (client: GlideClient) => Promise<void>) {
  const client = await openClient(name);
  while (!signal.aborted) {
    try {
      await step(client);
    } catch (error) {
      console.error(`${name}: ${String(error)}`);
      await sleep(500);
    }
  }
  client.close();
}

async function releaseExpired(client: GlideClient): Promise<void> {
  await client.fcall('sale_release', saleKeys(product), []);
  await sleep(500);
}

const sendMails = (client: GlideClient): Promise<void> =>
  work(client, {
    stream: ordersOf(product),
    group,
    consumer: `worker-${process.pid}`,
    handle: sendMail,
    signal,
    takeOverAfterMs: 2000,
  });

const tasks = [keepDoing('release', releaseExpired), keepDoing('mail', sendMails)];
console.log('worker ready');
await Promise.all(tasks);
