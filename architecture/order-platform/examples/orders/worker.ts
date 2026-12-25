// The background program: sends the outbox to Kafka, reads the answers of the stock service, charges.
import { Controller, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { EventPattern, Payload } from '@nestjs/microservices';
import { ImpossibleEvent } from '../lib/order-saga.ts';
import { readStockMessage, type StockMessage } from './contract.ts';
import { DatabaseModule } from './database.ts';
import { KafkaServer, KafkaTransport, WrongRecord } from './kafka.ts';
import { Orders, OrdersModule, UnknownOrder } from './orders.ts';
import { Payments } from './payments.ts';

@Controller()
export class StockAnswers {
  constructor(private readonly orders: Orders) {}

  @EventPattern(['stock.reserved', 'stock.refused'])
  async apply(@Payload() message: StockMessage): Promise<void> {
    const reason = message.type === 'stock.refused' ? message.reason : null;
    try {
      await this.orders.apply(message.orderId, message.type, reason);
    } catch (error) {
      const isWrong = error instanceof ImpossibleEvent || error instanceof UnknownOrder;
      throw isWrong ? new WrongRecord(`${error.constructor.name}: ${error.message}`) : error;
    }
  }
}

@Module({
  imports: [DatabaseModule.forRoot(KafkaTransport), OrdersModule],
  controllers: [StockAnswers],
  providers: [Payments],
})
class WorkerModule {}

const worker = await NestFactory.createMicroservice(WorkerModule, {
  logger: ['error', 'warn'],
  strategy: new KafkaServer({ topic: 'stock', group: 'orders', read: readStockMessage }),
});
worker.enableShutdownHooks();
await worker.listen();
console.log('ready');
