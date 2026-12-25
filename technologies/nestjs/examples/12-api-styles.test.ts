import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test, type TestContext } from 'node:test';
import {
  Body,
  Controller,
  Get,
  Headers,
  Injectable,
  Module,
  NotFoundException,
  Post,
  Scope,
  Sse,
  UseGuards,
  type CanActivate,
  type MessageEvent,
} from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ApolloDriver, type ApolloDriverConfig } from '@nestjs/apollo';
import {
  Field,
  GraphQLModule,
  Int,
  ObjectType,
  Parent,
  Query,
  ResolveField,
  Resolver,
} from '@nestjs/graphql';
import { WsAdapter } from '@nestjs/platform-ws';
import { ApiOkResponse, ApiProperty, DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { MessageBody, SubscribeMessage, WebSocketGateway, WsException } from '@nestjs/websockets';
import { from, map, of, type Observable } from 'rxjs';
import { WebSocket } from 'ws';
import { z } from 'zod';
import { publish, resume, startFeed } from './lib/12-event-feed.ts';
import { createLoader } from './lib/12-loader.ts';
import { listen, startApp } from './support.ts';

@Injectable()
class NobodyMayPass implements CanActivate {
  canActivate(): boolean {
    return false;
  }
}

test('one schema checks the request and describes it, and guards do not hide the document', async (t) => {
  const bookingInput = z.object({ room: z.string().min(1), seats: z.int().positive().optional() });
  class Booking {
    @ApiProperty()
    id!: number;
    room!: string; // no decorator, so it is not in the document
  }
  @Controller('bookings')
  class Bookings {
    @Post()
    create(@Body({ schema: bookingInput }) body: z.infer<typeof bookingInput>): object {
      return body;
    }
    @Get()
    @ApiOkResponse({ type: Booking })
    find(): Booking {
      return { id: 1, room: 'Oak' };
    }
  }
  const module = {
    controllers: [Bookings],
    providers: [{ provide: APP_GUARD, useClass: NobodyMayPass }],
  };
  const app = await startApp(t, module, (instance) => {
    const config = new DocumentBuilder().setTitle('Bookings').setVersion('1').build();
    SwaggerModule.setup('docs', instance, () => SwaggerModule.createDocument(instance, config));
  });

  assert.equal((await app.inject('/bookings')).statusCode, 403);
  const answer = await app.inject('/docs-json');
  assert.equal(answer.statusCode, 200);
  const document = answer.json();
  const { schema } = document.paths['/bookings'].post.requestBody.content['application/json'];
  assert.deepEqual(schema.required, ['room']);
  assert.equal(schema.properties.room.minLength, 1);
  assert.deepEqual(Object.keys(document.components.schemas.Booking.properties), ['id']);
});

interface Reply {
  event: string;
  data: unknown;
}

function openSocket(t: TestContext, url: string, origin: string): WebSocket {
  const socket = new WebSocket(`${url.replace('http', 'ws')}/live`, { origin });
  t.after(() => socket.terminate());
  return socket;
}

test('a gateway answers with events, hides errors and is silent about unknown messages', async (t) => {
  @WebSocketGateway({ path: '/live' })
  class Live {
    @SubscribeMessage('echo')
    echo(@MessageBody() data: string): Reply {
      return { event: 'echo', data };
    }
    @SubscribeMessage('wrong')
    wrong(): void {
      throw new WsException('Choose another room.');
    }
    @SubscribeMessage('broken')
    broken(): void {
      throw new Error('password=1234');
    }
    @SubscribeMessage('secret')
    @UseGuards(NobodyMayPass)
    secret(): Reply {
      return { event: 'secret', data: 'never' };
    }
  }
  const app = await startApp(t, { providers: [Live] }, (instance) =>
    instance.useWebSocketAdapter(new WsAdapter(instance)),
  );
  const socket = openSocket(t, await listen(app), 'https://example.com');
  await once(socket, 'open');
  const ask = async (event: string): Promise<{ event: string; data: { message?: string } }> => {
    const reply = once(socket, 'message');
    socket.send(JSON.stringify({ event, data: 'hello' }));
    return JSON.parse(String((await reply)[0]));
  };
  assert.equal((await ask('wrong')).data.message, 'Choose another room.');
  assert.equal((await ask('broken')).data.message, 'Internal server error');
  assert.equal((await ask('secret')).data.message, 'Forbidden resource');
  socket.send(JSON.stringify({ event: 'unknown', data: 'hello' }));
  assert.deepEqual(await ask('echo'), { event: 'echo', data: 'hello' }); // no reply to "unknown"
});

test('a socket opens for every website until the gateway checks the origin', async (t) => {
  @WebSocketGateway({ path: '/live' })
  class Open {}
  @WebSocketGateway({
    path: '/live',
    verifyClient: ({ origin }: { origin: string }) => origin === 'https://example.com',
  })
  class Checked {}
  const urlOf = async (gateway: typeof Open | typeof Checked): Promise<string> =>
    listen(
      await startApp(t, { providers: [gateway] }, (instance) =>
        instance.useWebSocketAdapter(new WsAdapter(instance)),
      ),
    );
  await once(openSocket(t, await urlOf(Open), 'https://evil.example'), 'open');

  const url = await urlOf(Checked);
  await once(openSocket(t, url, 'https://example.com'), 'open');
  const [error] = await once(openSocket(t, url, 'https://evil.example'), 'error');
  assert.match(String(error), /401/);
});

test('a client comes back and gets only the events that it has missed', async (t) => {
  let feed = startFeed<string>(1);
  for (const data of ['a', 'b', 'c']) feed = publish(feed, data, 10);
  @Controller()
  class Live {
    @Sse('live')
    live(@Headers('last-event-id') last = '1-0'): Observable<MessageEvent> {
      const [run = 0, seen = 0] = last.split('-').map(Number);
      const missed = resume(feed, run, seen);
      if (missed === 'reload') return of({ type: 'reload', data: '' });
      return from(missed).pipe(map(({ id, data }) => ({ id: `${feed.run}-${id}`, data })));
    }
  }
  const url = await listen(await startApp(t, { controllers: [Live] }));
  const read = async (last: string): Promise<string> =>
    (await fetch(`${url}/live`, { headers: { 'last-event-id': last } })).text();
  assert.deepEqual((await read('1-1')).match(/^(id|data): .*$/gm), [
    'id: 1-2',
    'data: b',
    'id: 1-3',
    'data: c',
  ]);
  assert.match(await read('0-9'), /^event: reload$/m);
});

test('a loader turns many queries for a nested field into one', async (t) => {
  const queries: number[][] = [];
  const findRooms = async (ids: number[]): Promise<Map<number, Room>> => {
    queries.push(ids);
    return new Map(ids.map((id) => [id, { id, name: `Room ${id}` }]));
  };

  @ObjectType()
  class Room {
    @Field(() => Int)
    id!: number;
    @Field()
    name!: string;
  }
  @ObjectType()
  class Booking {
    @Field(() => Int)
    id!: number;
    roomId!: number;
  }
  @Injectable({ scope: Scope.REQUEST })
  class RoomLoader {
    readonly load = createLoader(findRooms);
  }
  @Resolver(() => Booking)
  class BookingsResolver {
    constructor(private readonly rooms: RoomLoader) {}
    @Query(() => [Booking])
    bookings(): Booking[] {
      return Array.from({ length: 50 }, (_, id) => ({ id, roomId: id % 3 }));
    }
    @Query(() => Booking)
    booking(): Booking {
      throw new NotFoundException('There is no such booking.');
    }
    @ResolveField(() => Room, { nullable: true })
    room(@Parent() booking: Booking): Promise<Room | undefined> {
      return this.rooms.load(booking.roomId);
    }
    @ResolveField(() => Room, { nullable: true })
    async slowRoom(@Parent() booking: Booking): Promise<Room | undefined> {
      return (await findRooms([booking.roomId])).get(booking.roomId);
    }
  }
  @Module({
    imports: [
      GraphQLModule.forRoot<ApolloDriverConfig>({ driver: ApolloDriver, autoSchemaFile: true }),
    ],
    providers: [RoomLoader, BookingsResolver],
  })
  class AppModule {}
  const app = await startApp(t, AppModule);
  const ask = (query: string) =>
    app.inject({ method: 'POST', url: '/graphql', payload: { query } });

  const { data } = (await ask('{ bookings { id room { name } } }')).json();
  assert.equal(data.bookings[49].room.name, 'Room 1');
  assert.deepEqual(queries, [[0, 1, 2]]);
  await ask('{ bookings { slowRoom { name } } }');
  assert.equal(queries.length, 1 + 50);

  const failed = await ask('{ booking { id } }');
  assert.equal(failed.statusCode, 200); // an error, and the status is still 200
  assert.equal(failed.json().errors[0].message, 'There is no such booking.');
});

test('a guard on a nested field does nothing by default', async (t) => {
  @ObjectType()
  class Guest {
    @Field()
    name!: string;
  }
  @Resolver(() => Guest)
  class GuestResolver {
    @Query(() => Guest)
    guest(): Guest {
      return { name: 'Ada' };
    }
    @ResolveField(() => String)
    @UseGuards(NobodyMayPass)
    phone(): string {
      return '555-0100';
    }
  }
  const askFor = async (options: Partial<ApolloDriverConfig>) => {
    const app = await startApp(t, {
      imports: [
        GraphQLModule.forRoot<ApolloDriverConfig>({
          driver: ApolloDriver,
          autoSchemaFile: true,
          ...options,
        }),
      ],
      providers: [GuestResolver],
    });
    const payload = { query: '{ guest { name phone } }' };
    return (await app.inject({ method: 'POST', url: '/graphql', payload })).json();
  };
  assert.equal((await askFor({})).data.guest.phone, '555-0100');
  const guarded = await askFor({ fieldResolverEnhancers: ['guards'] });
  assert.equal(guarded.errors[0].message, 'Forbidden resource');
});
