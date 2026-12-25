// The events that this service sends and reads. contracts/events.json has examples of all of them.
import { z } from 'zod';

const orderId = z.uuid();
/** PostgreSQL cannot store the character U+0000 or half of a surrogate pair. */
export const text = (longest: number) =>
  z
    .string()
    .min(1)
    .max(longest)
    .refine((value) => value.isWellFormed() && !value.includes('\0'), {
      message: 'The text has a character that nobody can store.',
    });
/** A price in cents. The customer has seen it, so the stock service must not change it silently. */
export const item = z.object({
  sku: text(50),
  quantity: z.int().min(1).max(100),
  priceCents: z.int().min(0).max(10_000_000),
});
export type Item = z.infer<typeof item>;

export const orderMessage = z.discriminatedUnion('type', [
  z.object({ type: z.literal('order.placed'), orderId, items: z.array(item).min(1) }),
  z.object({ type: z.literal('order.confirmed'), orderId }),
  z.object({ type: z.literal('order.cancelled'), orderId }),
]);
export type OrderMessage = z.infer<typeof orderMessage>;

const stockMessage = z.discriminatedUnion('type', [
  z.object({ type: z.literal('stock.reserved'), orderId }),
  z.object({ type: z.literal('stock.refused'), orderId, reason: z.string() }),
]);
export type StockMessage = z.infer<typeof stockMessage>;

const known: ReadonlySet<string> = new Set(['stock.reserved', 'stock.refused']);

/**
 * Returns null for a type that this version does not know. A newer stock service may send it, and
 * it is not for us. Throws if the text breaks the contract.
 */
export function readStockMessage(text: string): StockMessage | null {
  const value: unknown = JSON.parse(text);
  const { type } = z.looseObject({ type: z.string() }).parse(value);
  return known.has(type) ? stockMessage.parse(value) : null;
}
