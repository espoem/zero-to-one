// Sends the dead letters back to the topic of the orders, after the cause has been repaired.
import {
  Consumer,
  ListOffsetTimestamps,
  Producer,
  stringDeserializers,
  stringSerializers,
} from '@platformatic/kafka';
import { bootstrapBrokers, deadLetterTopic, ordersTopic } from './config.ts';

const producer = new Producer({
  clientId: 'replay',
  bootstrapBrokers,
  serializers: stringSerializers,
  idempotent: true,
});
const consumer = new Consumer({
  clientId: 'replay',
  groupId: 'payments-replay',
  bootstrapBrokers,
  deserializers: stringDeserializers,
});

// Stops at the end that the topic has now. An event that is rejected again would otherwise
// come back at once, and the replay would never end.
const offsets = async (timestamp: bigint) =>
  (await consumer.listOffsets({ topics: [deadLetterTopic], timestamp })).get(deadLetterTopic) ?? [];
const starts = await offsets(ListOffsetTimestamps.EARLIEST);
const ends = await offsets(ListOffsetTimestamps.LATEST);
const partitions = ends.map((_, partition) => partition);
const done =
  (await consumer.listCommittedOffsets({ topics: [{ topic: deadLetterTopic, partitions }] })).get(
    deadLetterTopic,
  ) ?? [];
// A partition without a commit reports -1, and retention can remove records that nobody replayed.
const open = new Set(
  partitions.filter(
    (partition) =>
      ends[partition]! > (done[partition] ?? -1n) && ends[partition]! > starts[partition]!,
  ),
);

let count = 0;
if (open.size > 0) {
  const stream = await consumer.consume({
    topics: [deadLetterTopic],
    mode: 'committed',
    fallbackMode: 'earliest',
    autocommit: false,
  });
  for await (const message of stream) {
    const { partition, offset, key, value } = message;
    if (!open.has(partition)) continue;
    // The ID stays the same, so an event that took effect after all is recognized.
    const { id = '', eventType = '' } = Object.fromEntries(message.headers);
    await producer.send({
      messages: [{ topic: ordersTopic, key, value, headers: { id, eventType } }],
    });
    await message.commit();
    count += 1;
    if (offset + 1n >= ends[partition]!) open.delete(partition);
    if (open.size === 0) break;
  }
}
console.log(`replayed ${count}`);
await Promise.all([consumer.close(true), producer.close()]);
