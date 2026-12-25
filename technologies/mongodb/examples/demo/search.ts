import type { Document } from 'mongodb';
import { type Collections, type Listing, searchIndex } from './config.ts';

export interface Question {
  readonly words: string | null;
  readonly brand: string | null;
  readonly colour: string | null;
  readonly maxPrice: number | null;
  /** The token of the last result of the page before. */
  readonly after: string | null;
}

export interface Page {
  readonly results: readonly Listing[];
  readonly counts: Readonly<Record<'brands' | 'kinds' | 'colours', Record<string, number>>>;
  readonly next: string | null;
}

const PAGE = 3;

/** Only `must` changes the order of the results. The conditions are filters. */
function conditions({ words, brand, colour, maxPrice }: Question): Document {
  const equal = (path: string, value: string | null): Document[] =>
    value === null ? [] : [{ equals: { path, value } }];
  const text = { path: 'name', query: words, fuzzy: { maxEdits: 1, prefixLength: 2 } };
  return {
    compound: {
      must: words === null ? [] : [{ text }],
      filter: [
        { equals: { path: 'available', value: true } },
        ...equal('brand', brand),
        ...equal('colours', colour),
        ...(maxPrice === null ? [] : [{ range: { path: 'priceFrom', lte: maxPrice } }]),
      ],
    },
  };
}

export async function search({ listings }: Collections, question: Question): Promise<Page> {
  const operator = conditions(question);
  const facets = Object.fromEntries(
    [
      ['brands', 'brand'],
      ['kinds', 'kind'],
      ['colours', 'colours'],
    ].map(([name, path]) => [name, { type: 'string', path }]),
  );
  const start = question.after === null ? {} : { searchAfter: question.after };
  const [rows, [meta]] = await Promise.all([
    listings
      .aggregate<Listing & { token: string }>([
        {
          $search: {
            index: searchIndex,
            ...operator,
            sort: { score: { $meta: 'searchScore' }, priceFrom: 1, _id: 1 },
            ...start,
          },
        },
        { $limit: PAGE },
        { $set: { token: { $meta: 'searchSequenceToken' } } },
      ])
      .toArray(),
    listings
      .aggregate([{ $searchMeta: { index: searchIndex, facet: { operator, facets } } }])
      .toArray(),
  ]);
  const countsOf = (name: string): Record<string, number> =>
    Object.fromEntries(
      (meta?.['facet'][name].buckets ?? []).map((bucket: Document) => [
        bucket['_id'],
        Number(bucket['count']),
      ]),
    );
  return {
    results: rows.map(({ token: _, ...listing }) => listing),
    counts: {
      brands: countsOf('brands'),
      kinds: countsOf('kinds'),
      colours: countsOf('colours'),
    },
    next: rows.length < PAGE ? null : rows.at(-1)!.token,
  };
}
