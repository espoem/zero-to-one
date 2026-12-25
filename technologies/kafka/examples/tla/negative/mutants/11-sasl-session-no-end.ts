export interface Login {
  readonly principal: string;
  /** Time of the successful login. */
  readonly at: number;
  /** End of a token. A password has no end. */
  readonly credentialEnds?: number;
}

/** One connection of a client that logged in with SASL, as the broker sees it. */
export class SaslSessionNoEnd {
  private user: string;
  private readonly maxAge: number;
  private ends: number;
  private open = true;

  /** `maxAge` is `connections.max.reauth.ms`. With 0, a password login never has to be repeated. */
  constructor(login: Login, maxAge: number) {
    this.user = login.principal;
    this.maxAge = maxAge;
    this.ends = this.endOf(login);
  }

  get principal(): string {
    return this.user;
  }

  /** A normal request. The broker closes the connection when the session is over. */
  request(now: number): boolean {
    // Seeded bug: the end of the session is never checked.
    if (now > Infinity) this.open = false;
    return this.open;
  }

  /** A successful new login on the same connection. */
  loginAgain(login: Login): boolean {
    if (login.principal !== this.user) this.open = false;
    if (this.open) this.ends = this.endOf(login);
    return this.open;
  }

  /** The broker closes the connection after a failed login. */
  loginFailed(): void {
    this.open = false;
  }

  private endOf({ at, credentialEnds = Infinity }: Login): number {
    return Math.min(credentialEnds, this.maxAge > 0 ? at + this.maxAge : Infinity);
  }
}
