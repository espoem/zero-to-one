import { Batch, type GlideClient, InfBoundary } from '@valkey/valkey-glide';

export interface Job {
  readonly id: string;
  readonly fields: ReadonlyMap<string, string>;
}

export interface WorkerOptions {
  readonly stream: string;
  readonly group: string;
  readonly consumer: string;
  /** Must accept a repetition: a job can come more than once. */
  readonly handle: (job: Job) => Promise<void>;
  readonly signal: AbortSignal;
  /** Longer than the slowest job. */
  readonly takeOverAfterMs?: number;
  readonly maxAttempts?: number;
}

type Fields = Record<string, [unknown, unknown][] | null>;

const toJobs = (entries: Fields): Job[] =>
  Object.entries(entries).map(([id, fields]) => ({
    id,
    fields: new Map((fields ?? []).map(([name, value]) => [String(name), String(value)])),
  }));

/** Works until the signal comes. The client must not be shared, because reading blocks it. */
export async function work(client: GlideClient, options: WorkerOptions): Promise<void> {
  const { stream, group, consumer, signal, takeOverAfterMs = 60_000 } = options;
  while (!signal.aborted) {
    const [, stuck, lost] = await client.xautoclaim(
      stream,
      group,
      consumer,
      takeOverAfterMs,
      '0-0',
      { count: 10 },
    );
    // Trimmed or deleted before anybody confirmed them. Nobody can handle them any more.
    if (lost?.length) console.error(`lost entries of ${stream}: ${lost.join(', ')}`);
    for (const job of toJobs(stuck as unknown as Fields)) await handleAgain(client, options, job);
    const batches = await client.xreadgroup(
      group,
      consumer,
      { [stream]: '>' },
      { count: 10, block: 500 },
    );
    for (const { value } of batches ?? []) {
      for (const job of toJobs(value as unknown as Fields)) await handleOnce(client, options, job);
    }
  }
}

async function handleAgain(client: GlideClient, options: WorkerOptions, job: Job): Promise<void> {
  const { stream, group, maxAttempts = 5 } = options;
  const id = { value: job.id };
  const [state] = await client.xpendingWithOptions(stream, group, { start: id, end: id, count: 1 });
  const attempts = state?.[3] ?? 0;
  if (attempts <= maxAttempts) return handleOnce(client, options, job);
  const batch = new Batch(true)
    .xadd(`${stream}:dead`, [['id', job.id], ...job.fields])
    .customCommand(['XACKDEL', stream, group, 'ACKED', 'IDS', '1', job.id]);
  await client.exec(batch, true);
}

async function handleOnce(client: GlideClient, options: WorkerOptions, job: Job): Promise<void> {
  try {
    await options.handle(job);
  } catch (error) {
    // The job stays pending and comes again after the idle time.
    console.error(`${options.consumer}: ${job.id} failed: ${String(error)}`);
    return;
  }
  const { stream, group } = options;
  await client.customCommand(['XACKDEL', stream, group, 'ACKED', 'IDS', '1', job.id]);
}

/** The number of entries that a group has not confirmed, and the age of the oldest in ms. */
export async function backlog(
  client: GlideClient,
  stream: string,
): Promise<{ entries: number; oldestMs: number }> {
  const oldest = await client.xrange(
    stream,
    InfBoundary.NegativeInfinity,
    InfBoundary.PositiveInfinity,
    {
      count: 1,
    },
  );
  const id = Object.keys(oldest ?? {})[0];
  const oldestMs = id === undefined ? 0 : Date.now() - Number(id.split('-')[0]);
  return { entries: await client.xlen(stream), oldestMs };
}
