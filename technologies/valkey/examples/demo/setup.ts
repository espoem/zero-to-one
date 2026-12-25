// Loads the functions and opens the sale. Running it again does not change a sale that has begun.
import { readFile } from 'node:fs/promises';
import { group, openClient, ordersOf, pieces, product, saleKeys } from './config.ts';

const client = await openClient('setup');
for (const file of ['sale.lua', '../functions/coordination.lua']) {
  const code = await readFile(new URL(file, import.meta.url), 'utf8');
  await client.functionLoad(code, { replace: true });
}
const [stock = ''] = saleKeys(product);
await client.set(stock, String(pieces), { conditionalSet: 'onlyIfDoesNotExist' });
await client
  .xgroupCreate(ordersOf(product), group, '0', { mkStream: true })
  .catch((error: Error) => {
    if (!error.message.includes('already exists')) throw error;
  });
client.close();
