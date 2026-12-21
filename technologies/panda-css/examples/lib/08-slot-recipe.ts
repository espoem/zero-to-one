// Reference model of Module 08's slot recipe application and recipe-context lookup.
// A slot recipe resolves its variant props once and distributes the resulting slot
// classes to every part; a context-aware part throws when rendered outside its provider.
export type SlotName = 'root' | 'title' | 'description' | string;

export interface SlotRecipeDefinition {
  name: string;
  slots: readonly SlotName[];
  base?: Partial<Record<SlotName, Record<string, string | number>>>;
  variants?: Record<
    string,
    Record<string, Partial<Record<SlotName, Record<string, string | number>>>>
  >;
  defaultVariants?: Record<string, string | boolean>;
}

export interface SlotClassMap {
  [slot: string]: string;
}

function resolveVariants(
  definition: SlotRecipeDefinition,
  props: Record<string, string | boolean | undefined>,
): Record<string, string | boolean> {
  const resolved: Record<string, string | boolean> = {};
  for (const [key, value] of Object.entries(definition.defaultVariants ?? {})) {
    resolved[key] = value;
  }
  for (const [key, value] of Object.entries(props)) {
    if (value !== undefined) resolved[key] = value;
  }
  return resolved;
}

/** Resolve one slot recipe application into a slot-name -> class-string map. */
export function applySlotRecipe(
  definition: SlotRecipeDefinition,
  props: Record<string, string | boolean | undefined> = {},
): SlotClassMap {
  const resolved = resolveVariants(definition, props);
  const out: SlotClassMap = {};
  for (const slot of definition.slots) {
    const classes = [`${definition.name}__${slot}`];
    for (const [variantKey, selected] of Object.entries(resolved)) {
      classes.push(`${definition.name}__${slot}--${variantKey}_${String(selected)}`);
    }
    out[slot] = classes.join(' ');
  }
  return out;
}

export interface SlotContext {
  recipeName: string;
  slots: SlotClassMap;
}

/** Read a slot's classes from a provider context; throw the documented error if absent. */
export function readSlotContext(context: SlotContext | undefined, slot: SlotName): string {
  if (!context) {
    throw new Error(
      `cannot access createSlotRecipeContext for slot "${slot}" because it's missing its Provider.`,
    );
  }
  return context.slots[slot] ?? `${context.recipeName}__${slot}`;
}
