// The HTTP program. Any number of copies can run.
import {
  BadRequestException,
  Body,
  Catch,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpException,
  Module,
  Param,
  ParseUUIDPipe,
  Post,
  ServiceUnavailableException,
  StandardSchemaValidationPipe,
  UseGuards,
  type ArgumentsHost,
} from '@nestjs/common';
import { APP_FILTER, APP_PIPE, BaseExceptionFilter, NestFactory } from '@nestjs/core';
import { NodeAdapter } from '@nestjs/platform-node';
import { randomBytes } from 'node:crypto';
import { Database, DatabaseModule } from './database.ts';
import { newOrder, Orders, OrdersModule, type NewOrder, type Order } from './orders.ts';
import { OrderLimit } from './order-limit.ts';
import { settings } from './settings.ts';

const isTrace = /^00-[\da-f]{32}-[\da-f]{16}-[\da-f]{2}$/;
const newTrace = () => `00-${randomBytes(16).toString('hex')}-${randomBytes(8).toString('hex')}-01`;

@Controller('orders')
export class OrdersController {
  constructor(private readonly orders: Orders) {}

  /** 202: the order is safe, but nobody has looked at the shelf yet. */
  @Post()
  @HttpCode(202)
  @UseGuards(OrderLimit)
  place(
    @Body({ schema: newOrder }) body: NewOrder,
    @Headers('idempotency-key') key: string | undefined,
    @Headers('traceparent') trace = '',
  ): Promise<Order> {
    if (key === undefined || key.length < 8 || key.length > 100) {
      throw new BadRequestException('Send an Idempotency-Key with 8 to 100 characters.');
    }
    return this.orders.place(body, key, isTrace.test(trace) ? trace : newTrace());
  }

  @Get(':id')
  find(@Param('id', ParseUUIDPipe) id: string): Promise<Order> {
    return this.orders.find(id);
  }
}

@Controller('health')
export class HealthController {
  constructor(private readonly database: Database) {}

  @Get('ready')
  async ready(): Promise<string> {
    await this.database.query('SELECT FROM orders LIMIT 1');
    return 'ok';
  }
}

/** The database is away, or a program is wrong. The caller has a key and can safely try again. */
@Catch()
export class TryAgain extends BaseExceptionFilter {
  override catch(error: unknown, host: ArgumentsHost): void {
    if (error instanceof HttpException) return super.catch(error, host);
    console.error(String(error));
    super.catch(new ServiceUnavailableException('Try again later.'), host);
  }
}

@Module({
  imports: [DatabaseModule.forRoot(), OrdersModule],
  controllers: [OrdersController, HealthController],
  providers: [
    OrderLimit,
    { provide: APP_PIPE, useValue: new StandardSchemaValidationPipe() },
    { provide: APP_FILTER, useClass: TryAgain },
  ],
})
class ApiModule {}

const app = await NestFactory.create(ApiModule, new NodeAdapter(), { logger: ['error', 'warn'] });
app.enableShutdownHooks();
await app.listen(settings.PORT, '127.0.0.1');
console.log('ready');
