import { type Collection, type Db, MongoClient, type ResumeToken, type Timestamp } from 'mongodb';

/** Prices are whole cents, so that sums are exact. */
export interface Variant {
  readonly sku: string;
  readonly colour: string;
  readonly price: number;
  readonly stock: number;
}

export interface Product {
  readonly _id: string;
  readonly name: string;
  readonly brand: string;
  readonly kind: string;
  readonly variants: readonly Variant[];
}

export interface Line {
  readonly product: string;
  readonly sku: string;
  readonly count: number;
}

export interface Order {
  readonly _id: string;
  readonly customer: string;
  readonly lines: readonly (Line & { readonly price: number })[];
  readonly total: number;
  readonly at: Date;
}

/** One row of the search page. It is calculated from a product. */
export interface Listing {
  readonly _id: string;
  readonly name: string;
  readonly brand: string;
  readonly kind: string;
  readonly colours: readonly string[];
  readonly priceFrom: number;
  readonly available: boolean;
}

/** How far the projector is: a moment after the first copy, then the token of the last change. */
export interface Position {
  readonly _id: 'listings';
  readonly startAt?: Timestamp;
  readonly token?: ResumeToken;
}

export interface Collections {
  readonly products: Collection<Product>;
  readonly orders: Collection<Order>;
  readonly listings: Collection<Listing>;
  readonly positions: Collection<Position>;
}

export const shopPort = Number(process.env['SHOP_PORT'] ?? 4000);
export const searchIndex = 'listings';

export function openClient(appName: string): MongoClient {
  const uri =
    process.env['MONGODB_URI'] ??
    'mongodb://127.0.0.1:27400,127.0.0.1:27401,127.0.0.1:27402/?replicaSet=shop';
  return new MongoClient(uri, {
    appName,
    writeConcern: { w: 'majority' },
    // A change stream first waits this long for a dead server, and only then asks the new primary.
    serverSelectionTimeoutMS: 5000,
  });
}

export const databaseOf = (client: MongoClient): Db => client.db('shop');

export function collectionsOf(client: MongoClient): Collections {
  const db = databaseOf(client);
  return {
    products: db.collection('products'),
    orders: db.collection('orders'),
    listings: db.collection('listings'),
    positions: db.collection('positions'),
  };
}
