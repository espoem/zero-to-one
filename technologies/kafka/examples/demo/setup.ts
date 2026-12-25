// Creates the topics and the connector that sends the outbox. Safe to run again.
import { Admin } from '@platformatic/kafka';
import { setTimeout as sleep } from 'node:timers/promises';
import {
  bootstrapBrokers,
  connectUrl,
  deadLetterTopic,
  openDatabase,
  ordersTopic,
} from './config.ts';

const admin = new Admin({ clientId: 'setup', bootstrapBrokers });
const existing = await admin.listTopics();
const missing = [ordersTopic, deadLetterTopic].filter((topic) => !existing.includes(topic));
if (missing.length > 0) await admin.createTopics({ topics: missing, partitions: 3, replicas: 1 });
await admin.close();

const response = await fetch(`${connectUrl}/connectors/orders-outbox/config`, {
  method: 'PUT',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({
    'connector.class': 'io.debezium.connector.postgresql.PostgresConnector',
    'database.hostname': 'postgres',
    'database.user': 'postgres',
    'database.password': 'postgres',
    'database.dbname': 'orders',
    'plugin.name': 'pgoutput',
    'topic.prefix': 'orders',
    'slot.name': 'orders_outbox',
    'publication.name': 'orders_outbox',
    'publication.autocreate.mode': 'filtered',
    'table.include.list': 'public.outbox',
    transforms: 'outbox',
    'transforms.outbox.type': 'io.debezium.transforms.outbox.EventRouter',
    'transforms.outbox.route.topic.replacement': 'shop.${routedByValue}',
    'transforms.outbox.table.expand.json.payload': 'true',
    'transforms.outbox.table.fields.additional.placement': 'type:header:eventType',
    'key.converter': 'org.apache.kafka.connect.storage.StringConverter',
  }),
});
if (!response.ok) throw new Error(`Connect answered ${response.status}: ${await response.text()}`);

// The order service deletes each outbox row at once. Without a slot nobody would keep the
// insert in the log, and the event would be lost. So no order may come before the slot is in use.
const database = openDatabase('orders');
const deadline = Date.now() + 60_000;
const slotInUse = async () =>
  (
    await database.query(
      `select from pg_replication_slots where slot_name = 'orders_outbox' and active and confirmed_flush_lsn is not null`,
    )
  ).rowCount === 1;
while (!(await slotInUse())) {
  if (Date.now() > deadline) throw new Error('Debezium did not start to read the database');
  await sleep(200);
}
await database.end();
console.log('topics and connector are ready');
