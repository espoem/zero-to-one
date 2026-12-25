import { z } from 'zod';

const schema = z.object({
  DATABASE_URL: z.url(),
  PORT: z.coerce.number().int().min(1).max(65_535).default(3000),
  TOKEN_KEY: z.string().min(32),
  MAIL_URL: z.url(),
  /** Longer than two checks of the router. */
  SHUTDOWN_DELAY_MS: z.coerce.number().int().min(0).default(5_000),
  /** How long a dead worker blocks its messages. */
  LEASE_MS: z.coerce.number().int().min(1).default(30_000),
});

/** The only place that reads the environment. A wrong value stops the start. */
export const settings = schema.parse(process.env);
