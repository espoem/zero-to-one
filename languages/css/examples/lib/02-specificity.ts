export type Specificity = readonly [number, number, number];

const ZERO: Specificity = [0, 0, 0];

function add(a: Specificity, b: Specificity): Specificity {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

function maxTuple(a: Specificity, b: Specificity): Specificity {
  return compareSpecificity(a, b) >= 0 ? a : b;
}

function isIdentChar(ch: string): boolean {
  return /[-_a-zA-Z0-9]/.test(ch);
}

function readIdent(input: string, start: number): [string, number] {
  let i = start;
  while (i < input.length && isIdentChar(input[i]!)) i += 1;
  return [input.slice(start, i), i];
}

function skipBalanced(input: string, start: number, open: string, close: string): number {
  let depth = 0;
  let quote: string | null = null;
  for (let i = start; i < input.length; i += 1) {
    const ch = input[i]!;
    if (quote) {
      if (ch === '\\') i += 1;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === open) {
      depth += 1;
    } else if (ch === close) {
      depth -= 1;
      if (depth === 0) return i + 1;
    }
  }
  return input.length;
}

function splitTopLevel(input: string, separator: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let quote: string | null = null;
  let start = 0;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i]!;
    if (quote) {
      if (ch === '\\') i += 1;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '(' || ch === '[') depth += 1;
    else if (ch === ')' || ch === ']') depth -= 1;
    else if (ch === separator && depth === 0) {
      parts.push(input.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(input.slice(start));
  return parts;
}

function listSpecificity(input: string): Specificity {
  let best: Specificity = ZERO;
  for (const part of splitTopLevel(input, ',')) {
    best = maxTuple(best, complexSpecificity(part));
  }
  return best;
}

function complexSpecificity(selector: string): Specificity {
  let total: Specificity = ZERO;
  let i = 0;
  while (i < selector.length) {
    const ch = selector[i]!;
    if (/\s/.test(ch) || ch === '>' || ch === '+' || ch === '~' || ch === '|') {
      i += 1;
      continue;
    }
    if (ch === '*') {
      i += 1;
      continue;
    }
    if (ch === '#') {
      const [, next] = readIdent(selector, i + 1);
      total = add(total, [1, 0, 0]);
      i = next;
      continue;
    }
    if (ch === '.') {
      const [, next] = readIdent(selector, i + 1);
      total = add(total, [0, 1, 0]);
      i = next;
      continue;
    }
    if (ch === '[') {
      i = skipBalanced(selector, i, '[', ']');
      total = add(total, [0, 1, 0]);
      continue;
    }
    if (ch === ':') {
      const isPseudoElement = selector[i + 1] === ':';
      const nameStart = i + (isPseudoElement ? 2 : 1);
      const [name, next] = readIdent(selector, nameStart);
      const lower = name.toLowerCase();
      if (selector[next] === '(') {
        const end = skipBalanced(selector, next, '(', ')');
        const inner = selector.slice(next + 1, end - 1);
        if (!isPseudoElement) {
          if (lower === 'where') {
            // :where() always contributes zero specificity.
          } else if (lower === 'is' || lower === 'not' || lower === 'has') {
            total = add(total, listSpecificity(inner));
          } else {
            total = add(total, [0, 1, 0]);
          }
        } else {
          total = add(total, [0, 0, 1]);
        }
        i = end;
        continue;
      }
      total = add(total, isPseudoElement ? [0, 0, 1] : [0, 1, 0]);
      i = next;
      continue;
    }
    const [name, next] = readIdent(selector, i);
    if (name.length === 0) {
      i += 1;
      continue;
    }
    i = next;
    // A type selector contributes one element column. If the next non-space char
    // is '(' this is an unknown function-like construct and stays counted as type.
    total = add(total, [0, 0, 1]);
  }
  return total;
}

export function calculateSpecificity(selector: string): Specificity {
  return listSpecificity(selector.trim());
}

export function compareSpecificity(a: Specificity, b: Specificity): number {
  if (a[0] !== b[0]) return a[0] - b[0];
  if (a[1] !== b[1]) return a[1] - b[1];
  if (a[2] !== b[2]) return a[2] - b[2];
  return 0;
}

export function formatSpecificity(s: Specificity): string {
  return `(${s[0]}, ${s[1]}, ${s[2]})`;
}

export const ZERO_SPECIFICITY: Specificity = ZERO;
