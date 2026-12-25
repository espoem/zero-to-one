// Creates the tables and the topics. Runs before a release, never inside the API or the worker.
import { Admin } from '@platformatic/kafka';
import { migrate } from './database.ts';
import { settings } from './settings.ts';

await migrate();
const admin = new Admin({ clientId: 'migrate', bootstrapBrokers: settings.KAFKA.split(',') });
const existing = await admin.listTopics();
const topics = ['orders', 'stock', 'orders.dead', 'stock.dead'].filter(
  (topic) => !existing.includes(topic),
);
if (topics.length > 0) await admin.createTopics({ topics, partitions: 3, replicas: 1 });
await admin.close();
