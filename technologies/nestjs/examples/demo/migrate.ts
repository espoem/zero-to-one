// Runs once before each release, never in the API or in the worker.
import { PasswordHasher } from '@nestjs/authentication';
import { migrate } from '../apps/08-migrate.ts';
import { connect, outboxStore, rooms, steps, users } from './database.ts';

const database = connect();
const count = await migrate(database, steps);
await outboxStore(database).migrate();

// Example data. Real users choose their own passwords.
const passwordHash = await new PasswordHasher().hash('correct horse');
await database
  .insert(users)
  .values([
    { email: 'ada@example.com', role: 'guest', passwordHash },
    { email: 'bob@example.com', role: 'guest', passwordHash },
    { email: 'eve@example.com', role: 'manager', passwordHash },
  ])
  .onConflictDoNothing();
await database
  .insert(rooms)
  .values([{ name: 'Oak' }, { name: 'Elm' }, { name: 'Fir' }])
  .onConflictDoNothing();
await database.$client.end();
console.log(`${count} new steps`);
