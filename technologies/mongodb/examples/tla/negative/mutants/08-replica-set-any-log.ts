// Seeded bug: identical to ../../../lib/08-replica-set.ts except that elect() gives a vote also to a candidate that misses writes.
/** One server. Its log holds the term of each write; index and term together identify a write. */
export interface Member {
  readonly term: number;
  readonly primary: boolean;
  readonly log: readonly number[];
}

const NEW: Member = { term: 0, primary: false, log: [] };

/** A log is newer if its last write has a higher term, or the same term and more writes. */
function isNewer(log: readonly number[], other: readonly number[]): boolean {
  const difference = (log.at(-1) ?? 0) - (other.at(-1) ?? 0);
  return difference > 0 || (difference === 0 && log.length > other.length);
}

/** Elections, copying of the log, and the point up to which writes are safe. */
export class ReplicaSetBug {
  private members: readonly Member[];

  constructor(size: number) {
    this.members = Array.from({ length: size }, () => NEW);
  }

  member(id: number): Member {
    return this.members[id]!;
  }

  /** The candidate asks the members that it can reach. It needs more than half of all votes. */
  elect(candidate: number, reachable: readonly number[]): boolean {
    const { term, log } = this.member(candidate);
    const next = term + 1;
    const voters = reachable.filter((id) => {
      const voter = this.member(id);
      return voter.term < next && log.length >= 0;
    });
    // invariant: a member votes at most once in a term, because it remembers the term
    for (const id of [candidate, ...voters]) this.adoptTerm(id, next);
    const won = this.isMajority(voters.length + 1);
    if (won) this.change(candidate, { primary: true });
    return won;
  }

  /** The primary adds a write to its log. Another member refuses. */
  write(id: number): boolean {
    const { primary, term, log } = this.member(id);
    if (primary) this.change(id, { log: [...log, term] });
    return primary;
  }

  /** Copies the log of a member that is further. Returns the number of own writes that are undone. */
  sync(id: number, source: number): number {
    const newest = Math.max(this.member(id).term, this.member(source).term);
    for (const member of [id, source]) this.adoptTerm(member, newest);
    const own = this.member(id);
    const { log } = this.member(source);
    if (own.primary || !isNewer(log, own.log)) return 0;
    const different = own.log.findIndex((term, index) => term !== log[index]);
    this.change(id, { log });
    return different === -1 ? 0 : own.log.length - different;
  }

  /** The number of writes that the primary may confirm: no later election can undo them. */
  confirmed(id: number): number {
    const { primary, term, log } = this.member(id);
    // A write of an earlier term becomes safe together with the first write of the own term.
    const safe = (index: number): boolean =>
      this.isMajority(
        this.members.filter((member) => member.term === term && member.log[index] === term).length,
      );
    return primary ? log.findLastIndex((_, index) => safe(index)) + 1 : 0;
  }

  private isMajority(count: number): boolean {
    return count * 2 > this.members.length;
  }

  /** A higher term ends the time of an old primary. */
  private adoptTerm(id: number, term: number): void {
    if (term > this.member(id).term) this.change(id, { term, primary: false });
  }

  private change(id: number, fields: Partial<Member>): void {
    this.members = this.members.map((member, index) =>
      index === id ? { ...member, ...fields } : member,
    );
  }
}
