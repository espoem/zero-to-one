import { compareSpecificity, type Specificity } from './02-specificity.ts';

export type CascadeOrigin = 'ua' | 'user' | 'author';

export interface CascadeCandidate {
  origin: CascadeOrigin;
  important: boolean;
  inline: boolean;
  /** Declared layer index; null means unlayered. Lower index = earlier in source order. */
  layerIndex: number | null;
  specificity: Specificity;
  /** DOM hops from the matched element to the scoping root; 0 when unscoped. */
  scopeProximity: number;
  /** Source order; later declaration has a larger order. */
  order: number;
}

const ORIGIN_RANK: Record<CascadeOrigin, { normal: number; important: number }> = {
  ua: { normal: 0, important: 5 },
  user: { normal: 1, important: 4 },
  author: { normal: 2, important: 3 },
};

function importanceRank(candidate: CascadeCandidate): number {
  return ORIGIN_RANK[candidate.origin][candidate.important ? 'important' : 'normal'];
}

function layerRank(candidate: CascadeCandidate): number {
  // Only author-origin declarations participate in cascade layers.
  if (candidate.origin !== 'author') return 0;
  if (candidate.important) {
    // Important declarations invert layer order; unlayered is the weakest.
    return candidate.layerIndex === null ? -1 : 1_000_000 - candidate.layerIndex;
  }
  // Normal declarations: unlayered styles beat every layer; later layers beat earlier.
  return candidate.layerIndex === null ? 1_000_000 : candidate.layerIndex;
}

export function compareCascade(a: CascadeCandidate, b: CascadeCandidate): number {
  const rankA = importanceRank(a);
  const rankB = importanceRank(b);
  if (rankA !== rankB) return rankA - rankB;

  const layerA = layerRank(a);
  const layerB = layerRank(b);
  if (layerA !== layerB) return layerA - layerB;

  if (a.inline !== b.inline) return a.inline ? 1 : -1;

  const spec = compareSpecificity(a.specificity, b.specificity);
  if (spec !== 0) return spec;

  if (a.scopeProximity !== b.scopeProximity) return b.scopeProximity - a.scopeProximity;

  return a.order - b.order;
}

export function pickWinningDeclaration(candidates: CascadeCandidate[]): CascadeCandidate | null {
  let winner: CascadeCandidate | null = null;
  for (const candidate of candidates) {
    if (winner === null || compareCascade(candidate, winner) > 0) {
      winner = candidate;
    }
  }
  return winner;
}
