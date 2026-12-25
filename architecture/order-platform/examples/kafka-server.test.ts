// The transport without Kafka: what happens to a record depends only on how handle() ends.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Controller, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { Ctx, EventPattern, Payload } from '@nestjs/microservices';
import { KafkaServer, WrongRecord } from './orders/kafka.ts';

interface Counted {
  readonly type: string;
  readonly pieces: number;
}
const handled: [Counted, unknown][] = [];

@Controller()
class Handlers {
  @EventPattern('counted')
  async count(@Payload() event: Counted, @Ctx() headers: unknown) {
    await Promise.resolve();
    if (event.pieces === 0) throw new Error('the database is away');
    if (event.pieces < 0) throw new WrongRecord('less than nothing');
    handled.push([event, (headers as ReadonlyMap<string, string>).get('traceparent')]);
  }
}
@Module({ controllers: [Handlers] })
class TestModule {}

class ServerWithoutKafka extends KafkaServer<Counted> {
  override async listen(ready: () => void): Promise<void> {
    ready();
  }
}

async function start() {
  const strategy = new ServerWithoutKafka({
    topic: 'stock',
    group: 'test',
    read(text) {
      const event = JSON.parse(text) as Counted;
      return event.type === 'unknown' ? null : event;
    },
  });
  const app = await NestFactory.createMicroservice(TestModule, { logger: false, strategy });
  await app.listen();
  const handle = (event: object) =>
    strategy.handle({
      text: JSON.stringify(event),
      headers: new Map([['traceparent', 'trace-1']]),
    });
  return { app, strategy, handle };
}

test('a handled record resolves only after the handler has finished', async () => {
  const { app, handle } = await start();
  await handle({ type: 'counted', pieces: 3 });
  assert.deepEqual(handled, [[{ type: 'counted', pieces: 3 }, 'trace-1']]);
  await handle({ type: 'unknown' });
  await app.close();
});

test('negative: the error of a handler reaches the transport, so nothing is committed', async () => {
  const { app, strategy, handle } = await start();
  await assert.rejects(handle({ type: 'counted', pieces: 0 }), (e) => !(e instanceof WrongRecord));
  await assert.rejects(handle({ type: 'counted', pieces: -1 }), WrongRecord);
  await assert.rejects(strategy.handle({ text: 'not JSON', headers: new Map() }), WrongRecord);
  await assert.rejects(handle({ type: 'nobody listens' }), /no handler/);
  await app.close();
});
