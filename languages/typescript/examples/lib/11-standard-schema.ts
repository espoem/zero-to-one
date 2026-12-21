/**
 * Module 11 — a library-neutral consumer of Standard Schema.
 *
 * Extracted unchanged from `examples/11-runtime-boundaries/boundaries.test.ts` so the
 * module and its proof share one implementation.
 */
import type { StandardSchemaV1 } from '@standard-schema/spec';

/** A consumer that accepts *any* Standard Schema (Zod, Valibot, ArkType, or hand-written). */
export async function parseWith<S extends StandardSchemaV1>(
  schema: S,
  value: unknown,
): Promise<StandardSchemaV1.InferOutput<S>> {
  let result = schema['~standard'].validate(value);
  if (result instanceof Promise) result = await result;
  if (result.issues) {
    throw new Error(result.issues.map((i) => i.message).join('; '));
  }
  return result.value;
}
