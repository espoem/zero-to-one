// Reference model of Module 07's recipe resolution:
//   resolve(p) = D ⊕ p
//   styles(p)  = B ⊕ V[k1][resolve(p)(k1)] ⊕ ... ⊕ matched compounds
//   matches(c, r) = every key in c.match is present in r and r[k] is in c.match[k]
// Two phases are kept separate: resolved variant props and style-object merging.
import { mergeStyleObjects, type StyleObject } from './03-style-merge.ts';

export type VariantValue = string | boolean;
export type VariantProps = Record<string, VariantValue | undefined>;

export interface CompoundVariant {
  /** Variant key -> single allowed value or array meaning "any of these". */
  match: Record<string, VariantValue | VariantValue[]>;
  style: StyleObject;
}

export interface RecipeDefinition {
  base?: StyleObject;
  variants?: Record<string, Record<string, StyleObject>>;
  compoundVariants?: readonly CompoundVariant[];
  defaultVariants?: VariantProps;
}

/** Merge defaults and incoming props: the caller wins per variant key. */
export function resolveVariantProps(
  definition: RecipeDefinition,
  props: VariantProps = {},
): Record<string, VariantValue> {
  const resolved: Record<string, VariantValue> = {};
  for (const [key, value] of Object.entries(definition.defaultVariants ?? {})) {
    if (value !== undefined) resolved[key] = value;
  }
  for (const [key, value] of Object.entries(props)) {
    if (value !== undefined) resolved[key] = value;
  }
  return resolved;
}

/** A compound matches only when every one of its keys matches the resolved variants. */
export function matchesCompound(
  match: CompoundVariant['match'],
  resolved: Record<string, VariantValue>,
): boolean {
  return Object.entries(match).every(([key, allowed]) => {
    const actual = resolved[key];
    if (actual === undefined) return false;
    return Array.isArray(allowed) ? allowed.includes(actual) : allowed === actual;
  });
}

/** Resolve a recipe application to one merged style object. Later layers win per property. */
export function resolveRecipe(definition: RecipeDefinition, props: VariantProps = {}): StyleObject {
  const resolved = resolveVariantProps(definition, props);
  const layers: (StyleObject | undefined)[] = [definition.base];
  for (const [variantKey, values] of Object.entries(definition.variants ?? {})) {
    const selected = resolved[variantKey];
    if (selected === undefined) continue;
    const style = values[String(selected)];
    if (style) layers.push(style);
  }
  for (const compound of definition.compoundVariants ?? []) {
    if (matchesCompound(compound.match, resolved)) layers.push(compound.style);
  }
  return mergeStyleObjects(...layers);
}
