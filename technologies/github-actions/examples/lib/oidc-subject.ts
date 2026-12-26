export interface JobIdentity {
  readonly repository: string;
  readonly event: string;
  readonly ref: string;
  readonly environment?: string;
  /** Repositories created, renamed or transferred after 2026-07-15 have the numbers of the owner and the repository. */
  readonly ids?: { readonly owner: number; readonly repository: number };
}

/** The default claim `sub` of a job. */
export function subject({ repository, event, ref, environment, ids }: JobIdentity): string {
  const [owner, name] = repository.split('/');
  const repo = ids ? `${owner}@${ids.owner}/${name}@${ids.repository}` : repository;
  if (environment !== undefined) {
    return `repo:${repo}:environment:${environment.replaceAll(':', '%3A')}`;
  }
  return event === 'pull_request' ? `repo:${repo}:pull_request` : `repo:${repo}:ref:${ref}`;
}

/** The condition of a cloud role, where `*` stands for any text. */
export function trusts(pattern: string, sub: string): boolean {
  const parts = pattern.split('*').map((part) => RegExp.escape(part));
  return new RegExp(`^${parts.join('.*')}$`).test(sub);
}
