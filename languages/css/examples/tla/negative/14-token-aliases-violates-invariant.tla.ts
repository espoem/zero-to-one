// Expected failure: exit 12 (violates tokenResolutionIsSound because the mutant returns alias tokens verbatim).
// Bounds: one fixed four-token DTCG group (color.a -> color.b, color.b terminal, color.c <-> color.d cycle), at most 3 load/resolve steps over token paths {color.a, color.b, color.c, color.d, color.missing}.
// Unmodeled: arbitrary token graphs, $type validation, build-tool code generation order, and duplicate token paths across files.
// Implementation: languages/css/examples/lib/14-design-token-resolver.ts (DesignTokenResolver).
import { DesignTokenResolver, type DTCGGroup } from './mutants/14-design-token-resolver.ts';

type TokenPath = 'color.a' | 'color.b' | 'color.c' | 'color.d' | 'color.missing';
type Outcome = 'idle' | 'resolved' | 'cycle' | 'missing';

const TOKENS: DTCGGroup = {
  color: {
    a: { $value: '{color.b}', $type: 'color' },
    b: { $value: 'oklch(0.65 0.25 140)', $type: 'color' },
    c: { $value: '{color.d}', $type: 'color' },
    d: { $value: '{color.c}', $type: 'color' },
  },
};

let resolver = new DesignTokenResolver();
let loaded = false;
let steps = 0;
let lastPath: TokenPath | '' = '';
let lastOutcome: Outcome = 'idle';
let lastResolved = '';
let resolvedCount = 0;
let cycleCount = 0;
let missingCount = 0;

export const loadTokens = () => {
  if (loaded || steps >= 3) return;
  resolver.loadTokens(TOKENS);
  loaded = true;
  steps += 1;
};

export const resolveToken = (path: TokenPath) => {
  if (!loaded || steps >= 3) return;
  lastPath = path;
  try {
    lastResolved = resolver.resolveValue(path);
    lastOutcome = 'resolved';
    resolvedCount += 1;
  } catch (err) {
    lastResolved = '';
    if (String(err).includes('Circular')) {
      lastOutcome = 'cycle';
      cycleCount += 1;
    } else {
      lastOutcome = 'missing';
      missingCount += 1;
    }
  }
  steps += 1;
};

// Invariant: [Module 14 §3](../../../modules/14-css-architecture-and-design-tokens.md#3-the-w3c-design-tokens-standard-dtcg-202510) — terminal tokens and acyclic aliases resolve to their concrete value, circular aliases are rejected instead of returning a brace-wrapped alias, and missing paths fail distinctly.
export const tokenResolutionIsSound = (): boolean => {
  if (steps > 3) return false;
  if (steps > 0 && !loaded) return false;
  if (resolvedCount + cycleCount + missingCount > steps) return false;
  if (lastOutcome === 'resolved') {
    if (lastResolved.includes('{') || lastResolved.includes('}')) return false;
    if (lastPath === 'color.a') return lastResolved === 'oklch(0.65 0.25 140)';
    if (lastPath === 'color.b') return lastResolved === 'oklch(0.65 0.25 140)';
    return false;
  }
  if (lastOutcome === 'cycle') {
    return lastPath === 'color.c' || lastPath === 'color.d';
  }
  if (lastOutcome === 'missing') {
    return lastPath === 'color.missing';
  }
  return true;
};
