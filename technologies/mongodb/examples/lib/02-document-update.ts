import type { Document, Value } from './01-bson-format.ts';
import { compareValues } from './01-value-order.ts';

export interface Update {
  readonly $set?: Document;
  readonly $unset?: Document;
  readonly $inc?: { readonly [path: string]: number };
  readonly $push?: Document;
  readonly $addToSet?: Document;
}

const isDocument = (value: Value | undefined): value is Document =>
  value !== null && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype;

/** Two operators must not touch the same path, and none may touch a part of another's path. */
function checkConflicts(paths: string[]): void {
  const sorted = paths.map((path) => `${path}.`).toSorted();
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i]!.startsWith(sorted[i - 1]!)) {
      const path = sorted[i]!.slice(0, -1);
      throw new Error(`Updating the path '${path}' would create a conflict`);
    }
  }
}

/** Finds the container of the last part of a path. Missing documents on the way are created. */
function walk(root: Document, path: string): [container: Document, name: string] {
  const parts = path.split('.');
  const name = parts.pop()!;
  let at: Document = root;
  for (const part of parts) {
    // invariant: `at` is the value under the parts that have been read so far
    const next = at[part];
    if (next === undefined) at[part] = {};
    else if (!isDocument(next) && !Array.isArray(next)) {
      throw new Error(`Cannot create field '${name}' in element {${part}: ${String(next)}}`);
    }
    at = at[part] as Document;
  }
  return [at, name];
}

function listAt(container: Document, name: string): Value[] {
  const list = (container[name] ??= []);
  if (!Array.isArray(list)) throw new Error(`The field '${name}' must be an array`);
  return list;
}

/** Applies an update to a copy. If one part fails, the caller still has the old document. */
export function applyUpdate(document: Document, update: Update): Document {
  const { $set = {}, $unset = {}, $inc = {}, $push = {}, $addToSet = {} } = update;
  checkConflicts([$set, $unset, $inc, $push, $addToSet].flatMap((part) => Object.keys(part)));
  const copy = structuredClone(document);
  const at = (path: string): [Document, string] => walk(copy, path);

  for (const [path, value] of Object.entries($set)) {
    const [container, name] = at(path);
    container[name] = structuredClone(value);
  }
  for (const [path, amount] of Object.entries($inc)) {
    const [container, name] = at(path);
    const old = container[name] ?? 0;
    if (typeof old !== 'number') throw new Error(`Cannot apply $inc to '${name}'`);
    container[name] = old + amount;
  }
  for (const [path, value] of Object.entries($push)) {
    const [container, name] = at(path);
    listAt(container, name).push(structuredClone(value));
  }
  for (const [path, value] of Object.entries($addToSet)) {
    const [container, name] = at(path);
    const list = listAt(container, name);
    if (!list.some((item) => compareValues(item, value) === 0)) list.push(structuredClone(value));
  }
  for (const path of Object.keys($unset)) {
    const parts = path.split('.');
    const name = parts.pop()!;
    const container = parts.reduce<Value | undefined>(
      (v, part) => (v as Document | undefined)?.[part],
      copy,
    );
    if (isDocument(container)) delete container[name];
  }
  return copy;
}
