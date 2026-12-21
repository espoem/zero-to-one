// Reference model of Module 01's formal static-extraction output: style objects are
// folded to atoms (property, value, conditions), deduplicated as a set, and mapped to
// deterministic class names. This is a teaching model of the documented rules, not the
// Panda compiler itself (the compiler lives in @pandacss/compiler).
export type StyleScalar = string | number;

export interface StyleObject {
  [key: string]: StyleScalar | StyleObject | undefined;
}

export interface Atom {
  property: string;
  /** Resolved CSS value, e.g. `var(--spacing-4)`. */
  value: string;
  /** Token path or raw literal used in the class name, e.g. `4` or `brand.600`. */
  token: string;
  conditions: string[];
  className: string;
}

interface Utility {
  property: string;
  className: string;
  category: string;
}

const UTILITIES: Record<string, Utility> = {
  p: { property: 'padding', className: 'p', category: 'spacing' },
  padding: { property: 'padding', className: 'p', category: 'spacing' },
  px: { property: 'padding-inline', className: 'px', category: 'spacing' },
  paddingInline: { property: 'padding-inline', className: 'px', category: 'spacing' },
  pt: { property: 'padding-top', className: 'pt', category: 'spacing' },
  paddingTop: { property: 'padding-top', className: 'pt', category: 'spacing' },
  bg: { property: 'background', className: 'bg', category: 'colors' },
  bgColor: { property: 'background-color', className: 'bg-c', category: 'colors' },
  c: { property: 'color', className: 'c', category: 'colors' },
  color: { property: 'color', className: 'c', category: 'colors' },
  rounded: { property: 'border-radius', className: 'bdr', category: 'radii' },
  borderRadius: { property: 'border-radius', className: 'bdr', category: 'radii' },
  display: { property: 'display', className: 'd', category: 'none' },
};

const BREAKPOINTS = new Set(['sm', 'md', 'lg', 'xl', '2xl']);

function conditionName(key: string): string | null {
  if (key.startsWith('_') && key.length > 1) return key.slice(1);
  if (BREAKPOINTS.has(key)) return key;
  return null;
}

function isStyleObject(value: StyleScalar | StyleObject): value is StyleObject {
  return typeof value === 'object' && value !== null;
}

function isTokenPath(token: string): boolean {
  return /^[a-zA-Z][\w-]*(?:\.[\w-]+)+$/.test(token) || /^-?\d+(?:\.\d+)?$/.test(token);
}

function resolveValue(category: string, token: string): string {
  if (category !== 'none' && isTokenPath(token)) {
    return `var(--${category}-${token.replace(/\./g, '-')})`;
  }
  return token;
}

function atomClassName(prefix: string, token: string, conditions: string[]): string {
  const base = `${prefix}_${token}`;
  return conditions.length === 0 ? base : `${conditions.join(':')}:${base}`;
}

export function atomKey(atom: Pick<Atom, 'property' | 'value' | 'conditions'>): string {
  return `${atom.property}|${atom.value}|${atom.conditions.join('>')}`;
}

function encodeNode(style: StyleObject, conditions: string[], out: Map<string, Atom>): void {
  for (const [key, raw] of Object.entries(style)) {
    if (raw === undefined) continue;
    const condition = conditionName(key);
    if (condition !== null && isStyleObject(raw)) {
      encodeNode(raw, [...conditions, condition], out);
      continue;
    }
    if (isStyleObject(raw)) {
      // A nested style object under a non-condition key is dead CSS in Panda
      // (nested_property); the model intentionally emits nothing for it.
      continue;
    }
    const utility = UTILITIES[key];
    if (!utility) continue;
    const token = String(raw);
    const value = resolveValue(utility.category, token);
    const atom: Atom = {
      property: utility.property,
      value,
      token,
      conditions,
      className: atomClassName(utility.className, token, conditions),
    };
    const keyId = atomKey(atom);
    if (!out.has(keyId)) out.set(keyId, atom);
  }
}

/** Encode style objects into the unique atom set (Stylesheet = set union of atoms). */
export function encodeAtoms(styleObjects: readonly StyleObject[]): Atom[] {
  const out = new Map<string, Atom>();
  for (const style of styleObjects) encodeNode(style, [], out);
  return [...out.values()];
}
