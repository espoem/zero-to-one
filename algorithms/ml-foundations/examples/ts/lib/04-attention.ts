import { dot, softmaxWithTemperature } from './02-nn-and-quantization.ts';

export type Matrix = readonly (readonly number[])[];

export interface AttentionResult {
  /** One row for each query, one column for each key. Each row sums to 1. */
  weights: number[][];
  /** One row for each query: the values, mixed with the weights of that row. */
  output: number[][];
}

/** With `causal`, the query at position i reads only the keys at positions 0..i. */
export function scaledDotProductAttention(
  queries: Matrix,
  keys: Matrix,
  values: Matrix,
  causal = false,
): AttentionResult {
  const keySize = keys[0]?.length ?? 0;
  const valueSize = values[0]?.length ?? 0;
  if (keySize === 0 || values.length !== keys.length) {
    throw new RangeError('each key needs one value');
  }
  if ([...queries, ...keys].some((row) => row.length !== keySize)) {
    throw new RangeError('queries and keys need the same size');
  }
  if (values.some((row) => row.length !== valueSize)) {
    throw new RangeError('all values need the same size');
  }
  if (causal && queries.length !== keys.length) {
    throw new RangeError('with causal, query i and key i must be the same token');
  }
  const weights = queries.map((query, i) => {
    const scores = keys.map((key, j) =>
      causal && j > i ? -Infinity : dot(query, key) / Math.sqrt(keySize),
    );
    return softmaxWithTemperature(scores, 1);
  });
  const output = weights.map((row) =>
    Array.from({ length: valueSize }, (_, column) =>
      dot(
        row,
        values.map((value) => value[column] ?? 0),
      ),
    ),
  );
  return { weights, output };
}
