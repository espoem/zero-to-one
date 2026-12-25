// Connects NestJS with Kafka: one class sends the outbox, the other one calls @EventPattern methods.
import { RpcException, Server, type CustomTransportStrategy } from '@nestjs/microservices';
import { OutboxTransport, type OutboxMessage } from '@nestjs/outbox';
import {
  Consumer,
  Producer,
  stringDeserializers,
  stringSerializers,
  type MessagesStream,
} from '@platformatic/kafka';
import { setTimeout as sleep } from 'node:timers/promises';
import { lastValueFrom } from 'rxjs';
import { settings } from './settings.ts';

const connection = {
  clientId: 'orders',
  bootstrapBrokers: settings.KAFKA.split(','),
  timeout: 3_000,
};
const createProducer = () =>
  new Producer({ ...connection, serializers: stringSerializers, idempotent: true, acks: -1 });

/** The relay calls publish() until it succeeds, so Kafka can get a message twice. */
export class KafkaTransport extends OutboxTransport {
  private readonly producer = createProducer();

  async publish({ topic, key, payload, headers }: OutboxMessage): Promise<void> {
    await this.producer.send({
      messages: [{ topic, key: key ?? '', value: JSON.stringify(payload), headers }],
    });
  }
  async onApplicationShutdown(): Promise<void> {
    await this.producer.close();
  }
}

/**
 * The record itself is wrong. The next attempt would fail as well, so it goes to the dead letters.
 * An exception that returns itself passes the exception filters of NestJS unchanged.
 */
export class WrongRecord extends RpcException {
  override getError(): this {
    return this;
  }
}

/** NestJS turns an unknown error of a handler into a plain object with a message. */
const describe = (error: unknown): string =>
  error instanceof Object && 'message' in error ? String(error.message) : String(error);

export interface Incoming {
  readonly text: string;
  readonly headers: ReadonlyMap<string, string>;
}
interface Options<T extends { type: string }> {
  readonly topic: string;
  readonly group: string;
  /** Returns null for an event that nobody here needs, and throws if the text is wrong. */
  readonly read: (text: string) => T | null;
}

export class KafkaServer<T extends { type: string }>
  extends Server
  implements CustomTransportStrategy
{
  /** handle() reports the error of a handler, so NestJS must not write it to the log as well. */
  override readonly propagatesEventHandlerErrors = true;
  private readonly stopping = new AbortController();
  private consumer: Consumer<string, string, string, string> | undefined;
  private stream: MessagesStream<string, string, string, string> | undefined;
  private running: Promise<void> | undefined;

  constructor(private readonly options: Options<T>) {
    super();
  }

  /** Resolves when the record is handled or does not matter. Rejects if it must come again. */
  async handle({ text, headers }: Incoming): Promise<void> {
    let event: T | null;
    try {
      event = this.options.read(text);
    } catch (cause) {
      throw new WrongRecord(`the record breaks the contract: ${String(cause)}`);
    }
    if (event === null) return;
    const handler = this.getHandlerByPattern(event.type);
    if (!handler) throw new Error(`no handler for ${event.type}`);
    const result = this.transformToObservable(await handler(event, headers));
    // Without this line, the error of a handler would go nowhere, and we would commit the record.
    await lastValueFrom(result, { defaultValue: undefined });
  }

  async listen(ready: (error?: unknown) => void): Promise<void> {
    try {
      this.consumer = new Consumer({
        ...connection,
        groupId: this.options.group,
        deserializers: stringDeserializers,
        maxWaitTime: 500,
        // KIP-848: the broker shares out the partitions. A program that dies while it joins does
        // not hold up the others, as it does with the old protocol.
        groupProtocol: 'consumer',
      });
      this.stream = await this.consumer.consume({
        topics: [this.options.topic],
        mode: 'committed',
        fallbackMode: 'earliest',
        autocommit: false,
      });
      this.running = this.run(this.stream);
      // The consumer cannot go on after such an error. A new process starts at the last commit.
      this.running.catch((error: unknown) => {
        console.error('the Kafka consumer failed:', error);
        process.exit(1);
      });
      ready();
    } catch (error) {
      ready(error);
    }
  }

  private async run(stream: MessagesStream<string, string, string, string>): Promise<void> {
    const deadLetters = createProducer();
    for await (const message of stream) {
      const incoming = { text: message.value ?? '', headers: message.headers };
      while (!this.stopping.signal.aborted) {
        try {
          await this.handle(incoming);
        } catch (error) {
          if (!(error instanceof WrongRecord)) {
            console.error('the record must wait:', describe(error));
            // The database is away, for example. All next records of this program must wait.
            await sleep(500, undefined, { signal: this.stopping.signal }).catch(() => undefined);
            continue;
          }
          await deadLetters.send({
            messages: [
              {
                topic: `${this.options.topic}.dead`,
                key: message.key ?? '',
                value: incoming.text,
                headers: { ...Object.fromEntries(message.headers), reason: error.message },
              },
            ],
          });
        }
        await message.commit();
        break;
      }
      if (this.stopping.signal.aborted) break;
    }
    await deadLetters.close();
  }

  async close(): Promise<void> {
    this.stopping.abort();
    await this.stream?.close();
    await this.running;
    await this.consumer?.close(true);
  }

  on(): never {
    throw new Error('This transport has no events.');
  }
  unwrap<U>(): U {
    return this.consumer as U;
  }
}
