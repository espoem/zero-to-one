import type { ClientSession, MongoClient } from 'mongodb';
import { collectionsOf, type Line, type Order } from './config.ts';

export class SoldOut extends Error {}

/**
 * Takes the pieces and stores the order in one transaction. The program that orders chooses the ID,
 * so a repeated request finds the first order.
 */
export async function placeOrder(
  client: MongoClient,
  id: string,
  customer: string,
  lines: readonly Line[],
): Promise<Order> {
  const { products, orders } = collectionsOf(client);

  /** The check and the change of the stock are one operation on one document. */
  async function take({ product, sku, count }: Line, session: ClientSession): Promise<number> {
    const found = await products.findOneAndUpdate(
      { _id: product, variants: { $elemMatch: { sku, stock: { $gte: count } } } },
      { $inc: { 'variants.$.stock': -count } },
      { session },
    );
    const variant = found?.variants.find((each) => each.sku === sku);
    if (variant === undefined) throw new SoldOut(sku);
    return variant.price;
  }

  return client.withSession((session) =>
    session.withTransaction(async () => {
      const earlier = await orders.findOne({ _id: id }, { session });
      if (earlier !== null) return earlier;
      const priced = [];
      for (const line of lines) priced.push({ ...line, price: await take(line, session) });
      const total = priced.reduce((sum, { price, count }) => sum + price * count, 0);
      const order = { _id: id, customer, lines: priced, total, at: new Date() };
      await orders.insertOne(order, { session });
      return order;
    }),
  );
}
