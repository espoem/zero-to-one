/** A field of a message: is it always there, and which values can it have? */
export interface Field {
  readonly required: boolean;
  readonly values: readonly string[];
}

export type Shape = Readonly<Record<string, Field>>;

/**
 * What can go wrong if one side writes messages of the first shape and the other side reads them
 * with the second one? For a request, the old client writes. For an answer, the new service writes.
 */
export function problems(writer: Shape, reader: Shape): string[] {
  const found: string[] = [];
  for (const [name, wanted] of Object.entries(reader)) {
    const sent = writer[name];
    if (wanted.required && !sent?.required) found.push(`${name} can be missing`);
    for (const value of sent?.values ?? [])
      if (!wanted.values.includes(value)) found.push(`${name} can be ${value}`);
  }
  return found;
}
