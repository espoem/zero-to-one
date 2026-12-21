// Reference model of Module 05's token graph: values may reference other tokens
// with `{path}` syntax, references must resolve, and cycles are rejected with the
// chain that closes the cycle.
export interface TokenLeaf {
  value: string;
}

export interface TokenDictionary {
  [category: string]: TokenDictionary | TokenLeaf;
}

export interface TokenDiagnostic {
  code:
    | 'config_token_missing_reference'
    | 'config_token_unknown_reference'
    | 'config_token_self_reference'
    | 'config_token_circular_reference';
  path: string;
  message: string;
}

export interface ResolvedToken {
  cssVar: string;
  value: string;
  /** The reference chain from this token to a raw value, e.g. ['colors.fg.default', 'colors.ink.900']. */
  chain: string[];
}

export interface TokenGraphResult {
  resolved: Record<string, ResolvedToken>;
  errors: TokenDiagnostic[];
}

function isLeaf(node: TokenDictionary | TokenLeaf): node is TokenLeaf {
  return typeof node === 'object' && node !== null && typeof (node as TokenLeaf).value === 'string';
}

function flatten(
  dict: TokenDictionary,
  prefix = '',
  out = new Map<string, string>(),
): Map<string, string> {
  for (const [key, node] of Object.entries(dict)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (isLeaf(node)) out.set(path, node.value);
    else flatten(node, path, out);
  }
  return out;
}

const REF_RE = /\{([^{}]+)\}/g;

export function cssVarName(path: string): string {
  return `--${path.replace(/\./g, '-')}`;
}

/** Resolve every token reference in a dictionary, reporting missing references and cycles. */
export function resolveTokenGraph(dict: TokenDictionary): TokenGraphResult {
  const leaves = flatten(dict);
  const resolved: Record<string, ResolvedToken> = {};
  const errors: TokenDiagnostic[] = [];

  const visit = (path: string, stack: string[]): { value: string; chain: string[] } | null => {
    if (stack.includes(path)) {
      const start = stack.indexOf(path);
      const chain = [...stack.slice(start), path];
      errors.push({
        code:
          path === stack[stack.length - 1]
            ? 'config_token_self_reference'
            : 'config_token_circular_reference',
        path,
        message: `token ${path} forms a reference cycle: ${chain.join(' -> ')}`,
      });
      return null;
    }
    const raw = leaves.get(path);
    if (raw === undefined) {
      errors.push({
        code: 'config_token_missing_reference',
        path,
        message: `token ${path} does not exist`,
      });
      return null;
    }
    const refs = [...raw.matchAll(REF_RE)].map((m) => m[1] as string);
    if (refs.length === 0) return { value: raw, chain: [path] };
    let out = raw;
    let chain: string[] = [path];
    for (const ref of refs) {
      if (!leaves.has(ref)) {
        errors.push({
          code: 'config_token_missing_reference',
          path,
          message: `token ${path} references missing token ${ref}`,
        });
        return null;
      }
      const target = visit(ref, [...stack, path]);
      if (!target) return null;
      out = out.replace(`{${ref}}`, target.value);
      chain = [...chain, ...target.chain];
    }
    return { value: out, chain };
  };

  for (const path of leaves.keys()) {
    const result = visit(path, []);
    if (result) {
      resolved[path] = {
        cssVar: cssVarName(path),
        value: result.value,
        chain: result.chain,
      };
    }
  }
  return { resolved, errors };
}
