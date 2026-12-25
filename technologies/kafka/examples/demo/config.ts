import { Pool, type PoolClient } from 'pg';

const env = process.env;

export const bootstrapBrokers = [env.KAFKA_BOOTSTRAP ?? 'localhost:9092'];
export const connectUrl = env.KAFKA_CONNECT ?? 'http://localhost:8083';
export const providerUrl = env.PROVIDER_URL ?? 'http://localhost:4100';
export const ordersPort = Number(env.ORDERS_PORT ?? 4000);

export const ordersTopic = 'shop.order';
export const deadLetterTopic = 'shop.order.payments-dead';

export const openDatabase = (name: 'orders' | 'payments'): Pool =>
  new Pool({
    connectionString: `${env.DATABASE_SERVER ?? 'postgres://postgres:postgres@localhost:55432'}/${name}`,
  });

/** Runs `work` in one transaction. */
export async function transaction<T>(
  pool: Pool,
  work: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('begin');
    const result = await work(client);
    await client.query('commit');
    return result;
  } catch (error) {
    await client.query('rollback');
    throw error;
  } finally {
    client.release();
  }
}
