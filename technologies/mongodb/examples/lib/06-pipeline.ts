import type { Document, Value } from './01-bson-format.ts';
import { compareValues } from './01-value-order.ts';

/** The value under a field name, `'$field'`, or a number. */
type Expression = `$${string}` | number;
type Filter = Readonly<Record<string, Value>>;
type Sort = Readonly<Record<string, 1 | -1>>;

export type Stage =
  | { readonly $match: Filter }
  | { readonly $set: Readonly<Record<string, Expression>> }
  | { readonly $unwind: `$${string}` }
  | { readonly $sort: Sort }
  | { readonly $limit: number };

const valueOf = (document: Document, expression: Expression): Value =>
  typeof expression === 'number' ? expression : (document[expression.slice(1)] ?? null);

const matches = (document: Document, filter: Filter): boolean =>
  Object.entries(filter).every(
    ([name, value]) => compareValues(document[name] ?? null, value) === 0,
  );

function compareBy(sort: Sort): (a: Document, b: Document) => number {
  return (a, b) => {
    for (const [name, direction] of Object.entries(sort)) {
      const order = compareValues(a[name] ?? null, b[name] ?? null) * direction;
      if (order !== 0) return order;
    }
    return 0;
  };
}

/** One document for each item. A missing field or an empty array gives none. */
function unwind(document: Document, name: string): Document[] {
  const value = document[name] ?? [];
  const items = Array.isArray(value) ? value : [value];
  return items.map((item) => ({ ...document, [name]: item }));
}

function runStage(documents: IteratorObject<Document>, stage: Stage): IteratorObject<Document> {
  if ('$match' in stage) return documents.filter((document) => matches(document, stage.$match));
  if ('$unwind' in stage) return documents.flatMap((d) => unwind(d, stage.$unwind.slice(1)));
  if ('$limit' in stage) return documents.take(stage.$limit);
  if ('$sort' in stage) return [...documents].toSorted(compareBy(stage.$sort)).values();
  return documents.map((document) => {
    const added = Object.entries(stage.$set).map(([name, e]) => [name, valueOf(document, e)]);
    return { ...document, ...Object.fromEntries(added) };
  });
}

/** Each stage takes documents from the stage before it, one at a time. Only `$sort` waits for all. */
export function run(documents: Iterable<Document>, pipeline: readonly Stage[]): Document[] {
  // invariant: each stage sees exactly the documents that all earlier stages let through
  return [...pipeline.reduce(runStage, Iterator.from(documents))];
}

/** True if the filter gives the same answer before and after the stage. */
function canPass(filter: Filter, stage: Stage): boolean {
  if ('$sort' in stage) return true;
  if ('$set' in stage) return Object.keys(filter).every((name) => !(name in stage.$set));
  if ('$unwind' in stage) return !(stage.$unwind.slice(1) in filter);
  return false;
}

/** Moves each `$match` as far to the front as possible. */
export function optimize(pipeline: readonly Stage[]): Stage[] {
  const result: Stage[] = [];
  for (const stage of pipeline) {
    let at = result.length;
    // invariant: result gives the same documents as the stages read so far
    while ('$match' in stage && at > 0 && canPass(stage.$match, result[at - 1]!)) at -= 1;
    result.splice(at, 0, stage);
  }
  return result;
}
