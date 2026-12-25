/** A small client for the HTTP API of the lab. */
export class Jenkins {
  private readonly base: string;
  private readonly authorization: string;
  private crumb: Record<string, string> = {};

  constructor(base: string, user: string, password: string) {
    this.base = base;
    this.authorization = `Basic ${Buffer.from(`${user}:${password}`).toString('base64')}`;
  }

  async get(path: string): Promise<Response> {
    return fetch(`${this.base}${path}`, { headers: { authorization: this.authorization } });
  }

  async json<T>(path: string): Promise<T> {
    const response = await this.get(path);
    if (!response.ok) throw new Error(`${path}: ${response.status}`);
    return (await response.json()) as T;
  }

  /** Sends a form. Jenkins expects a crumb that belongs to the session. */
  async post(path: string, form: Record<string, string> = {}, withCrumb = true): Promise<Response> {
    if (withCrumb && !this.crumb['cookie']) {
      const answer = await this.get('/crumbIssuer/api/json');
      const issued = (await answer.json()) as { crumbRequestField: string; crumb: string };
      this.crumb = {
        [issued.crumbRequestField]: issued.crumb,
        cookie: answer.headers
          .getSetCookie()
          .map((cookie) => cookie.split(';')[0])
          .join('; '),
      };
    }
    return fetch(`${this.base}${path}`, {
      method: 'POST',
      redirect: 'manual',
      headers: { authorization: this.authorization, ...(withCrumb ? this.crumb : {}) },
      body: new URLSearchParams(form),
    });
  }

  forgetSession(): void {
    this.crumb = {};
  }

  async start(job: string, parameters?: Record<string, string>): Promise<void> {
    const path = parameters ? `/job/${job}/buildWithParameters` : `/job/${job}/build`;
    const response = await this.post(path, parameters);
    if (response.status !== 201) throw new Error(`${job}: start answered ${response.status}`);
  }

  async result(job: string, number: number, seconds = 90): Promise<string> {
    return until(`${job} #${number}`, seconds, async () => {
      const response = await this.get(`/job/${job}/${number}/api/json?tree=result,inProgress`);
      if (!response.ok) return undefined;
      const build = (await response.json()) as { result: string | null; inProgress: boolean };
      return build.inProgress ? undefined : (build.result ?? undefined);
    });
  }

  async log(job: string, number: number): Promise<string> {
    return (await this.get(`/job/${job}/${number}/consoleText`)).text();
  }
}

/** Asks again until there is an answer. A server that is starting may refuse the connection. */
export async function until<T>(
  what: string,
  seconds: number,
  ask: () => Promise<T | undefined>,
): Promise<T> {
  const end = Date.now() + seconds * 1000;
  while (Date.now() < end) {
    const answer = await ask().catch(() => undefined);
    if (answer !== undefined) return answer;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`${what}: no answer within ${seconds} s`);
}
