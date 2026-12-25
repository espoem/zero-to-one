export type Shape =
  | { kind: 'integer'; min: number; max: number }
  | { kind: 'text'; maxLength: number }
  | { kind: 'list'; item: Shape; maxItems: number }
  | { kind: 'record'; fields: Readonly<Record<string, Shape>>; optional: readonly string[] };

export interface Checked {
  /** A copy with only the declared fields. Use it only if `errors` is empty. */
  value: unknown;
  /** The path of each wrong value, for example `guests.0.name`. */
  errors: string[];
}

const isRecord = (input: unknown): input is Record<string, unknown> =>
  typeof input === 'object' && input !== null && !Array.isArray(input);

/** Checks unknown data against a shape and reports every wrong place. */
export function checkShape(shape: Shape, input: unknown): Checked {
  const errors: string[] = [];

  const copy = (part: Shape, value: unknown, path: string): unknown => {
    const below = (key: string | number): string => (path === '' ? `${key}` : `${path}.${key}`);
    switch (part.kind) {
      case 'integer':
        if (Number.isSafeInteger(value) && Number(value) >= part.min && Number(value) <= part.max) {
          return value;
        }
        break;
      case 'text':
        if (typeof value === 'string' && value.length <= part.maxLength) return value;
        break;
      case 'list':
        // Look at the length first: a list with a million items costs nothing.
        if (Array.isArray(value) && value.length <= part.maxItems) {
          return value.map((item, index) => copy(part.item, item, below(index)));
        }
        break;
      case 'record':
        if (isRecord(value)) {
          const result: Record<string, unknown> = {};
          for (const [name, field] of Object.entries(part.fields)) {
            if (value[name] === undefined && part.optional.includes(name)) continue;
            result[name] = copy(field, value[name], below(name));
          }
          return result;
        }
        break;
    }
    errors.push(path);
    return undefined;
  };

  return { value: copy(shape, input, ''), errors };
}
