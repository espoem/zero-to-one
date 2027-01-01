// Seeded bug: promote does not check the evidence.
export interface Release {
  /** Hash of the built artifact. The same bytes have the same digest in every environment. */
  digest: string;
  /** Oldest and newest database schema that this release can work with. */
  oldestSchema: number;
  newestSchema: number;
}

/** Decides what may run in production. A rollback is a promotion of an older digest. */
export class ReleaseTrack {
  readonly #releases: Map<string, Release>;
  readonly #passed = new Set<string>();
  readonly #history: string[] = [];
  #schema = 1;

  constructor(releases: readonly Release[]) {
    this.#releases = new Map(releases.map((release) => [release.digest, release]));
  }

  get production(): string | undefined {
    return this.#history.at(-1);
  }

  get schema(): number {
    return this.#schema;
  }

  hasEvidence(digest: string): boolean {
    return this.#passed.has(digest);
  }

  worksWithSchema(digest: string, schema = this.#schema): boolean {
    const release = this.#releases.get(digest);
    return (
      release !== undefined && release.oldestSchema <= schema && schema <= release.newestSchema
    );
  }

  /** Staging tested exactly this digest, and all checks passed. */
  recordPass(digest: string): void {
    if (!this.#releases.has(digest)) throw new RangeError(`unknown release ${digest}`);
    this.#passed.add(digest);
  }

  promote(digest: string): boolean {
    if (!this.worksWithSchema(digest)) return false;
    this.#history.push(digest);
    return true;
  }

  /** Moves the database one schema forward, unless production could not work with it. */
  migrate(): boolean {
    const next = this.#schema + 1;
    if (this.production !== undefined && !this.worksWithSchema(this.production, next)) return false;
    this.#schema = next;
    return true;
  }

  /** Releases that ran in production before and that the current schema still allows. */
  rollbackTargets(): string[] {
    const earlier = new Set(this.#history);
    return [...earlier].filter(
      (digest) => digest !== this.production && this.worksWithSchema(digest),
    );
  }
}
