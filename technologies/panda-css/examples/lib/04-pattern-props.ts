// Reference model of Module 04's `map` helper: a pattern prop may arrive either
// as a scalar or as a condition object ({ base, md, ... }). map applies the
// transform to each condition value and rebuilds the object.
export type ResponsiveValue<T> = T | { base?: T; [condition: string]: T | undefined };

function isConditionObject<T>(value: ResponsiveValue<T>): value is { [condition: string]: T } {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function mapResponsive<T, U>(
  value: ResponsiveValue<T>,
  mapper: (input: T) => U,
): ResponsiveValue<U> {
  if (!isConditionObject(value)) return mapper(value as T);
  const out: { [condition: string]: U | undefined } = {};
  for (const [condition, entry] of Object.entries(value)) {
    if (entry !== undefined) out[condition] = mapper(entry as T);
  }
  return out as ResponsiveValue<U>;
}
