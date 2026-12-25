/** All refresh tokens that come from one sign-in. They are numbered 1, 2, 3, … */
export interface TokenFamily {
  /** The number of the only token that still works. */
  current: number;
  revoked: boolean;
}

export type RefreshResult = 'renewed' | 'refused' | 'reuse';

export const newFamily: TokenFamily = { current: 1, revoked: false };

/** Each token works once. A second use means that two parties have it, so the family ends. */
export function refresh(family: TokenFamily, token: number): [TokenFamily, RefreshResult] {
  if (family.revoked || token > family.current) return [family, 'refused'];
  if (token < family.current) return [{ ...family, revoked: true }, 'reuse'];
  return [{ ...family, current: token + 1 }, 'renewed'];
}
