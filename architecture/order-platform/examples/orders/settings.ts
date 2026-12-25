import { z } from 'zod';

const milliseconds = z.coerce.number().int().positive();

const schema = z
  .object({
    DATABASE_URL: z.url().default('postgres://postgres:postgres@127.0.0.1:5470/orders'),
    KAFKA: z.string().default('127.0.0.1:9470'),
    VALKEY_PORT: z.coerce.number().int().default(6470),
    PROVIDER_URL: z.url().default('http://127.0.0.1:4472'),
    PORT: z.coerce.number().int().default(4470),
    /** New orders that one address may send in ten seconds. */
    ORDERS_PER_10_SECONDS: z.coerce.number().int().positive().default(20),
    PROVIDER_TIMEOUT_MS: milliseconds.default(2_000),
    /** The wait before the next attempt to charge an order. It grows up to ten times. */
    CHARGE_AGAIN_MS: milliseconds.default(5_000),
  })
  .refine((s) => s.CHARGE_AGAIN_MS > s.PROVIDER_TIMEOUT_MS, {
    message: 'A second worker would charge the order while the first one still waits.',
  });

/** The only place that reads the environment. A wrong value stops the start. */
export const settings = schema.parse(process.env);
