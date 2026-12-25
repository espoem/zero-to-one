import { best, type Hit } from './11-text-index.ts';

type Vector = readonly number[];

function dot(a: Vector, b: Vector): number {
  return a.reduce((sum, value, index) => sum + value * b[index]!, 0);
}

/** 1 for the same direction, 0.5 for a right angle, 0 for the opposite direction. */
export function similarity(a: Vector, b: Vector): number {
  return (1 + dot(a, b) / Math.sqrt(dot(a, a) * dot(b, b))) / 2;
}

/** Compares the query with every vector. The result is exact, and the time grows with their number. */
export function nearest(vectors: ReadonlyMap<string, Vector>, query: Vector, limit: number): Hit[] {
  const scores = new Map([...vectors].map(([id, vector]) => [id, similarity(vector, query)]));
  return best(scores, limit);
}

/** The part of the exact results that a fast search has found. */
export function recall(found: readonly string[], exact: readonly string[]): number {
  return exact.filter((id) => found.includes(id)).length / exact.length;
}
