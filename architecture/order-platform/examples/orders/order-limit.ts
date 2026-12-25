// Limits new orders of one address. All copies of the API count together in Valkey.
import {
  HttpException,
  Injectable,
  type CanActivate,
  type ExecutionContext,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { Batch, GlideClient } from '@valkey/valkey-glide';
import { settings } from './settings.ts';

@Injectable()
export class OrderLimit implements CanActivate, OnApplicationShutdown {
  private readonly client = GlideClient.createClient({
    addresses: [{ host: '127.0.0.1', port: settings.VALKEY_PORT }],
    // The program must start and answer without Valkey, so nothing here waits long.
    lazyConnect: true,
    requestTimeout: 100,
    advancedConfiguration: { connectionTimeout: 200 },
  });

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const { socket } = context.switchToHttp().getRequest<{ socket: { remoteAddress?: string } }>();
    const window = Math.floor(Date.now() / 10_000);
    const key = `orders:limit:${socket.remoteAddress}:${window}`;
    try {
      const count = new Batch(true).incr(key).expire(key, 20);
      const [orders] = (await (await this.client).exec(count, true)) ?? [];
      if (Number(orders) <= settings.ORDERS_PER_10_SECONDS) return true;
    } catch (error) {
      // A shop that sells without a limit is better than a shop that is closed.
      console.error('the order limit is off:', String(error));
      return true;
    }
    throw new HttpException('Too many orders. Try again in ten seconds.', 429);
  }

  async onApplicationShutdown(): Promise<void> {
    (await this.client).close();
  }
}
