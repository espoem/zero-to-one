// Creates the collections, the rules for products, the search index and some products.
import { setTimeout as sleep } from 'node:timers/promises';
import type { Product } from './config.ts';
import { collectionsOf, databaseOf, openClient, searchIndex } from './config.ts';

const text = { bsonType: 'string', minLength: 1 };
const whole = { bsonType: ['int', 'long'], minimum: 0 };
const productRules = {
  $jsonSchema: {
    required: ['name', 'brand', 'kind', 'variants'],
    additionalProperties: false,
    properties: {
      _id: text,
      name: text,
      brand: text,
      kind: text,
      variants: {
        bsonType: 'array',
        minItems: 1,
        maxItems: 100,
        items: {
          required: ['sku', 'colour', 'price', 'stock'],
          additionalProperties: false,
          properties: { sku: text, colour: text, price: whole, stock: whole },
        },
      },
    },
  },
};

const searchDefinition = {
  mappings: {
    dynamic: false,
    fields: {
      name: { type: 'string', analyzer: 'lucene.english' },
      _id: { type: 'token' },
      brand: { type: 'token' },
      kind: { type: 'token' },
      colours: { type: 'token' },
      priceFrom: { type: 'number' },
      available: { type: 'boolean' },
    },
  },
};

const product = (
  id: string,
  name: string,
  brand: string,
  kind: string,
  price: number,
  colours: readonly string[],
): Product => ({
  _id: id,
  name,
  brand,
  kind,
  variants: colours.map((colour) => ({ sku: `${id}-${colour}`, colour, price, stock: 10 })),
});
const products = [
  product('oslo', 'Desk lamp Oslo', 'Nord', 'lamps', 4900, ['black', 'white']),
  product('bergen', 'Floor lamp Bergen', 'Nord', 'lamps', 12900, ['black']),
  product('luna', 'Reading lamp Luna', 'Selene', 'lamps', 3500, ['white', 'red']),
  product('trail', 'Running shoes Trail', 'Hare', 'shoes', 8900, ['red', 'blue']),
  product('road', 'Running shoes Road', 'Hare', 'shoes', 9900, ['black', 'blue']),
  product('walk', 'Leather shoe Walk', 'Nord', 'shoes', 14900, ['black']),
];

const client = openClient('setup');
try {
  const db = databaseOf(client);
  const { listings } = collectionsOf(client);
  await db.createCollection('products', { validator: productRules });
  await db.createCollection('listings');
  await collectionsOf(client).products.insertMany(products);
  const create = async (): Promise<boolean> => {
    await listings.createSearchIndex({ name: searchIndex, definition: searchDefinition });
    return true;
  };
  // The search process may still be starting.
  while (!(await create().catch(() => false))) await sleep(500);
  const ready = async (): Promise<boolean> => {
    const index = await listings.listSearchIndexes(searchIndex).next();
    return index !== null && 'queryable' in index && index.queryable === true;
  };
  while (!(await ready())) await sleep(200);
} finally {
  await client.close();
}
