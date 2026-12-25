// SQLite type-affinity rules (Module 02 §1.2–1.3, https://www.sqlite.org/datatype3.html).
export type Affinity = 'INTEGER' | 'TEXT' | 'BLOB' | 'REAL' | 'NUMERIC';

/**
 * Derive column affinity from a declared type by the five ordered rules.
 * Invariant: rule 1 (INT) dominates every later rule, and an empty declaration yields BLOB.
 */
export function affinity(declaredType: string): Affinity {
  const t = declaredType.toUpperCase();
  if (t.includes('INT')) return 'INTEGER';
  if (t.includes('CHAR') || t.includes('CLOB') || t.includes('TEXT')) return 'TEXT';
  if (t.includes('BLOB') || t === '') return 'BLOB';
  if (t.includes('REAL') || t.includes('FLOA') || t.includes('DOUB')) return 'REAL';
  return 'NUMERIC';
}

export type SqlScalar = null | number | string | bigint | Uint8Array;

/**
 * Apply affinity on store. Only lossless, reversible coercions happen; otherwise the value is kept.
 * Invariant: BLOB affinity never changes the value, and non-numeric text passes through unchanged.
 */
export function applyAffinity(value: SqlScalar, aff: Affinity): SqlScalar {
  if (value === null || value instanceof Uint8Array) return value;
  if (aff === 'BLOB') return value;
  if (aff === 'TEXT') {
    if (typeof value === 'number' || typeof value === 'bigint') return String(value);
    return value;
  }
  if (aff === 'NUMERIC' || aff === 'INTEGER') {
    if (typeof value === 'string') {
      if (!trimmedNumeric(value)) return value;
      const n = Number(value);
      if (/^\s*[+-]?\d+\s*$/.test(value) && !Number.isSafeInteger(n)) {
        const exact = BigInt(value.trim().replace('+', '')); // BigInt() refuses a plus sign
        if (BigInt.asIntN(64, exact) === exact) return exact;
      }
      return n;
    }
    return value; // a JavaScript number has no separate INTEGER and REAL form
  }
  // REAL
  if (typeof value === 'bigint') return Number(value);
  if (typeof value === 'number') return value;
  if (typeof value === 'string' && trimmedNumeric(value)) return Number(value);
  return value;
}

function trimmedNumeric(s: string): boolean {
  const t = s.trim();
  return /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(t);
}
