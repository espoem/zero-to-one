import assert from 'node:assert/strict';
import { connect, createServer, type AddressInfo, type Server } from 'node:net';
import { once } from 'node:events';
import { test, type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  Controller,
  NotFoundException,
  ParseIntPipe,
  type INestMicroservice,
  type Type,
} from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import {
  ClientGrpcProxy,
  ClientProxyFactory,
  Ctx,
  EventPattern,
  GrpcExceptionFilter,
  GrpcMethod,
  GrpcNotFoundException,
  GrpcStatus,
  MessagePattern,
  Payload,
  RpcException,
  TcpContext,
  Transport,
  type ClientProxy,
  type MicroserviceOptions,
} from '@nestjs/microservices';
import { NodeAdapter } from '@nestjs/platform-node';
import { firstValueFrom, timeout, type Observable } from 'rxjs';
import { frame, readFrames } from './lib/11-frames.ts';

const tcp: MicroserviceOptions = { transport: Transport.TCP, options: { port: 0 } };

function portOf(service: INestMicroservice): number {
  return (service.unwrap<Server>().address() as AddressInfo).port;
}

function clientFor(t: TestContext, port: number): ClientProxy {
  const client = ClientProxyFactory.create({ transport: Transport.TCP, options: { port } });
  t.after(() => client.close());
  return client;
}

async function startService(
  t: TestContext,
  controller: Type,
): Promise<{ service: INestMicroservice; client: ClientProxy; port: number }> {
  class ServiceModule {}
  const service = await NestFactory.createMicroservice<MicroserviceOptions>(
    { module: ServiceModule, controllers: [controller] },
    { ...tcp, logger: false },
  );
  await service.listen();
  t.after(() => service.close());
  const port = portOf(service);
  return { service, client: clientFor(t, port), port };
}

test('only an RpcException tells the caller what went wrong', async (t) => {
  @Controller()
  class Rooms {
    @MessagePattern('rooms.find')
    find(@Payload('id') id: number): object {
      if (id === 1) return { id };
      if (id === 2) throw new RpcException({ code: 'ROOM_NOT_FOUND' });
      throw new NotFoundException('There is no such room.');
    }
  }
  const { client } = await startService(t, Rooms);
  const find = (id: number): Promise<object> => firstValueFrom(client.send('rooms.find', { id }));

  assert.deepEqual(await find(1), { id: 1 });
  await assert.rejects(find(2), { code: 'ROOM_NOT_FOUND' });
  await assert.rejects(find(3), { status: 'error', message: 'Internal server error' });
  await assert.rejects(
    firstValueFrom(client.send('rooms.lost', {})),
    /no matching message handler/,
  );
});

test('send does nothing without a subscriber, and emit starts at once', async (t) => {
  const received: string[] = [];
  const hasEvent = Promise.withResolvers<void>();
  @Controller()
  class Log {
    @MessagePattern('ask')
    ask(): void {
      received.push('request');
    }
    @EventPattern('tell')
    tell(_event: object): void {
      received.push('event');
      hasEvent.resolve();
      throw new Error('Nobody hears this.');
    }
  }
  const { client } = await startService(t, Log);
  client.send('ask', {});
  await firstValueFrom(client.emit('tell', {}), { defaultValue: undefined });
  await hasEvent.promise;
  assert.deepEqual(received, ['event']); // and no error reached the sender
});

test('a timeout ends the waiting and not the work', async (t) => {
  const mayFinish = Promise.withResolvers<void>();
  const finished = Promise.withResolvers<string>();
  @Controller()
  class Reports {
    @MessagePattern('report')
    async build(): Promise<void> {
      await mayFinish.promise;
      finished.resolve('done');
    }
  }
  const { client } = await startService(t, Reports);
  await assert.rejects(firstValueFrom(client.send('report', {}).pipe(timeout(30))), {
    name: 'TimeoutError',
  });
  mayFinish.resolve();
  assert.equal(await finished.promise, 'done');
});

test('all open calls fail when the connection breaks', async (t) => {
  let running = 0;
  const bothRun = Promise.withResolvers<void>();
  @Controller()
  class Endless {
    @MessagePattern('wait')
    wait(): Promise<never> {
      running += 1;
      if (running === 2) bothRun.resolve();
      return new Promise(() => {});
    }
  }
  const { client, service } = await startService(t, Endless);
  const calls = [1, 2].map(() => firstValueFrom(client.send('wait', {})));
  const results = Promise.allSettled(calls);
  await bothRun.promise;
  await service.close();
  for (const result of await results) {
    assert.equal(result.status, 'rejected');
    assert.match(String(result.reason), /Connection closed/);
  }
});

test('a hook sends the request ID with each message', async (t) => {
  @Controller()
  class Echo {
    @MessagePattern('echo')
    echo(@Ctx() context: TcpContext): string | undefined {
      return context.getMetadata()?.['x-request-id'];
    }
  }
  const { client } = await startService(t, Echo);
  client.setOnDispatchHook((packet) => {
    packet.metadata = { 'x-request-id': 'r-1' };
  });
  assert.equal(await firstValueFrom(client.send('echo', {})), 'r-1');
});

test('a connected microservice does not have the global pipes of the application', async (t) => {
  @Controller()
  class Types {
    @MessagePattern('type')
    type(@Payload() value: unknown): string {
      return typeof value;
    }
  }
  const typeFor = async (inheritAppConfig: boolean): Promise<string> => {
    class AppModule {}
    const module = { module: AppModule, controllers: [Types] };
    const app = await NestFactory.create(module, new NodeAdapter(), { logger: false });
    app.useGlobalPipes(new ParseIntPipe());
    const service = app.connectMicroservice<MicroserviceOptions>(tcp, { inheritAppConfig });
    await app.init();
    await app.startAllMicroservices();
    t.after(() => app.close());
    return firstValueFrom(clientFor(t, portOf(service)).send<string>('type', '7'));
  };
  assert.equal(await typeFor(false), 'string');
  assert.equal(await typeFor(true), 'number');
});

test('a program without Nest can call a service', async (t) => {
  @Controller()
  class Greeter {
    @MessagePattern('greet')
    greet(@Payload() name: string): string {
      return `Hello ${name}`;
    }
  }
  const { port } = await startService(t, Greeter);
  const socket = connect(port, 'localhost').setEncoding('utf8');
  t.after(() => socket.destroy());
  const request = Buffer.from(
    frame(JSON.stringify({ pattern: 'greet', data: 'Žofie 🏠', id: '1' })),
  );
  // Cut in the middle of the emoji: the last bytes are the emoji, a quote, the ID and so on.
  const cut = request.indexOf('🏠') + 2;
  socket.write(request.subarray(0, cut));
  setImmediate(() => socket.write(request.subarray(cut)));

  let buffer = '';
  for await (const chunk of socket) {
    const { messages, rest } = readFrames(buffer + String(chunk), 10_000);
    buffer = rest;
    if (messages.length === 0) continue;
    const [answer] = messages.map((text) => JSON.parse(text));
    assert.deepEqual(answer, { id: '1', response: 'Hello Žofie 🏠', isDisposed: true });
    return;
  }
  assert.fail('The connection ended without an answer.');
});

interface Bookings {
  find(request: { id: number }): Observable<{ id: number; room: string }>;
}

test('gRPC has typed messages and status codes', async (t) => {
  @Controller()
  class BookingsController {
    @GrpcMethod('Bookings', 'Find')
    find({ id }: { id: number }): object {
      if (id !== 7) throw new GrpcNotFoundException('There is no such booking.');
      return { id, room: 'Oak', secret: 'not in the contract' };
    }
  }
  // Nest does not tell which port gRPC has got, so the test looks for a free one first.
  const probe = createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const { port } = probe.address() as AddressInfo;
  await new Promise((resolve) => probe.close(resolve));
  const options = {
    url: `127.0.0.1:${port}`,
    package: 'bookings',
    protoPath: fileURLToPath(new URL('../examples/apps/11-bookings.proto', import.meta.url)),
  };
  class ServiceModule {}
  const service = await NestFactory.createMicroservice<MicroserviceOptions>(
    { module: ServiceModule, controllers: [BookingsController] },
    { transport: Transport.GRPC, options, logger: false },
  );
  service.useGlobalFilters(new GrpcExceptionFilter());
  await service.listen();
  t.after(() => service.close());
  const client = ClientProxyFactory.create({
    transport: Transport.GRPC,
    options,
  }) as ClientGrpcProxy;
  t.after(() => client.close());

  const bookings = client.getService<Bookings>('Bookings');
  assert.deepEqual({ ...(await firstValueFrom(bookings.find({ id: 7 }))) }, { id: 7, room: 'Oak' });
  await assert.rejects(firstValueFrom(bookings.find({ id: 8 })), { code: GrpcStatus.NOT_FOUND });
});
