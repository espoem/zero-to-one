import { GlideClient } from '@valkey/valkey-glide';

const env = process.env;

export const shopPort = Number(env.SHOP_PORT ?? 4000);
export const outsideUrl = env.OUTSIDE_URL ?? 'http://localhost:4100';
export const reservationSeconds = Number(env.RESERVATION_SECONDS ?? 60);

export const product = 'lamp';
export const pieces = 50;

/** The braces put all keys of one sale into the same slot of a cluster. */
export const saleKeys = (id: string): string[] =>
  ['stock', 'reservations', 'buyers', 'orders'].map((name) => `sale:{${id}}:${name}`);
export const ordersOf = (id: string): string => `sale:{${id}}:orders`;
export const group = 'mail';

export const openClient = (clientName: string): Promise<GlideClient> =>
  GlideClient.createClient({
    addresses: [{ host: env.VALKEY_HOST ?? 'localhost', port: Number(env.VALKEY_PORT ?? 6399) }],
    clientName,
    requestTimeout: 2000,
  });
