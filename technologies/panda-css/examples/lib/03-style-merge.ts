// Reference model of Module 03's composition procedures: style objects merge
// left-to-right per property and condition path, and atoms inside @layer utilities
// sort by property breadth (shorthands first, longhands last).
export type StyleValue = string | number | StyleObject | undefined;

export interface StyleObject {
  [key: string]: StyleValue;
}

function isStyleObject(value: StyleValue): value is StyleObject {
  return typeof value === 'object' && value !== null;
}

/** Merge style objects left to right; later arguments win per property and condition path. */
export function mergeStyleObjects(...objects: readonly (StyleObject | undefined)[]): StyleObject {
  const out: StyleObject = {};
  for (const object of objects) {
    if (!object) continue;
    for (const [key, value] of Object.entries(object)) {
      if (value === undefined) continue;
      const previous = out[key];
      if (isStyleObject(value)) {
        out[key] = isStyleObject(previous)
          ? mergeStyleObjects(previous, value)
          : mergeStyleObjects(value);
      } else {
        out[key] = value;
      }
    }
  }
  return out;
}

export interface CssAtom {
  property: string;
  value: string;
  conditions?: string[];
}

// Breadth tiers for the utility subset taught in Module 03: every border shorthand
// shares one tier (border-inline-end, border-style, border-width), while longhands
// (border-inline-end-width, padding-top) rank below all shorthands.
const BREADTH: Record<string, number> = {
  padding: 4,
  margin: 4,
  'border-style': 4,
  'border-width': 4,
  'border-inline-end': 4,
  'border-inline-end-width': 1,
  'border-block-end-width': 1,
  'padding-top': 1,
  'padding-inline': 2,
  'margin-top': 1,
};

export function propertyBreadth(property: string): number {
  return BREADTH[property] ?? 0;
}

function compareAtoms(a: CssAtom, b: CssAtom): number {
  const breadthDiff = propertyBreadth(b.property) - propertyBreadth(a.property);
  if (breadthDiff !== 0) return breadthDiff;
  if (a.property !== b.property) return a.property.localeCompare(b.property);
  if (a.value !== b.value) return a.value.localeCompare(b.value);
  return (a.conditions ?? []).join('>').localeCompare((b.conditions ?? []).join('>'));
}

/** Return a new array sorted by property breadth (broader shorthands first, longhands last). */
export function sortAtomsByBreadth<T extends CssAtom>(atoms: readonly T[]): T[] {
  return [...atoms].sort(compareAtoms);
}
