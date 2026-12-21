// Reference model of Module 10's literal fold. Expressions are represented as a
// small JSON-like AST so the fold rules are executable without evaluating JavaScript.
// The model covers the documented core: literals, objects (lenient per member),
// arrays, open ternaries, logical fallbacks, named bindings from an environment,
// and calls to unknown helpers (which fold to nothing).
export type Literal = string | number | boolean | null;

export type FoldResult =
  | { kind: 'value'; value: Literal }
  | { kind: 'object'; members: Record<string, FoldResult | undefined> }
  | { kind: 'array'; items: FoldResult[] }
  | { kind: 'conditional'; branches: FoldResult[] }
  | { kind: 'unknown' };

export type Expr =
  | { kind: 'literal'; value: Literal }
  | { kind: 'ident'; name: string }
  | { kind: 'object'; props: Record<string, Expr> }
  | { kind: 'array'; items: Expr[] }
  | { kind: 'ternary'; test: Expr; consequent: Expr; alternate: Expr }
  | { kind: 'logical'; op: '&&' | '||' | '??'; left: Expr; right: Expr }
  | { kind: 'call'; callee: string; args: Expr[] };

export type FoldEnv = Record<string, FoldResult>;

export const UNKNOWN: FoldResult = { kind: 'unknown' };

/** True when a folded value can become part of a style object (not ⊥). */
export function isKnown(result: FoldResult): boolean {
  if (result.kind === 'unknown') return false;
  if (result.kind === 'object') {
    return Object.values(result.members).some((member) => member !== undefined && isKnown(member));
  }
  if (result.kind === 'array') return result.items.some(isKnown);
  if (result.kind === 'conditional') return result.branches.some(isKnown);
  return true;
}

/** Collapse a folded expression to a concrete literal when its branch is fixed. */
export function foldToLiteral(result: FoldResult): Literal | undefined {
  if (result.kind === 'value') return result.value;
  if (result.kind === 'conditional') {
    const values = result.branches.map(foldToLiteral);
    if (values.length > 0 && values.every((v) => v !== undefined && v === values[0])) {
      return values[0];
    }
  }
  return undefined;
}

/**
 * Fold an expression in a literal environment. Same-file / imported named bindings
 * live in `env`; an unknown identifier, an open ternary test, or an unknown helper
 * call folds to `unknown` (the encoder then drops it, silently).
 */
export function foldLiteral(expr: Expr, env: FoldEnv = {}): FoldResult {
  switch (expr.kind) {
    case 'literal':
      return { kind: 'value', value: expr.value };
    case 'ident':
      return env[expr.name] ?? UNKNOWN;
    case 'object': {
      const members: Record<string, FoldResult | undefined> = {};
      for (const [key, value] of Object.entries(expr.props)) {
        const folded = foldLiteral(value, env);
        members[key] = isKnown(folded) ? folded : undefined;
      }
      return { kind: 'object', members };
    }
    case 'array':
      return { kind: 'array', items: expr.items.map((item) => foldLiteral(item, env)) };
    case 'ternary': {
      const test = foldLiteral(expr.test, env);
      if (test.kind === 'value') {
        return foldLiteral(test.value ? expr.consequent : expr.alternate, env);
      }
      return {
        kind: 'conditional',
        branches: [foldLiteral(expr.consequent, env), foldLiteral(expr.alternate, env)],
      };
    }
    case 'logical': {
      const left = foldLiteral(expr.left, env);
      if (expr.op === '&&') {
        if (left.kind === 'value' && left.value) return foldLiteral(expr.right, env);
        if (left.kind === 'value' && !left.value) return { kind: 'value', value: left.value };
        return foldLiteral(expr.right, env);
      }
      if (expr.op === '||') {
        if (left.kind === 'value' && left.value) return left;
        if (left.kind === 'value' && !left.value) return foldLiteral(expr.right, env);
        return foldLiteral(expr.right, env);
      }
      // `??`: an open left side takes the right operand as the fallback value.
      if (left.kind === 'value' && left.value !== null) return left;
      return foldLiteral(expr.right, env);
    }
    case 'call':
      // Unknown calls (String(n), .map(), runtime helpers) are not folded; the
      // documented diagnostics were removed in 2.2.0, so they fail silently.
      return UNKNOWN;
  }
}
