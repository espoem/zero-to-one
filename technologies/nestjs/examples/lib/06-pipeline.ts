export interface Pipeline<Context, Result> {
  /** Each one says whether the request may go on. */
  guards: ReadonlyArray<(context: Context) => boolean>;
  /** Each one wraps the rest. Without a call of `next`, the handler does not run. */
  interceptors: ReadonlyArray<(context: Context, next: () => Promise<Result>) => Promise<Result>>;
  handler: (context: Context) => Promise<Result>;
  /** From the route to the whole application. Only the first one that fits gets the error. */
  filters: ReadonlyArray<{ fits: (error: unknown) => boolean; answer: (error: unknown) => Result }>;
}

export class Forbidden extends Error {}

/** Sends one request through guards, interceptors and handler. */
export async function runPipeline<Context, Result>(
  { guards, interceptors, handler, filters }: Pipeline<Context, Result>,
  context: Context,
): Promise<Result> {
  // Each call wraps the interceptors behind it, so the way back has the opposite order.
  const enter = async (index: number): Promise<Result> => {
    const interceptor = interceptors[index];
    return interceptor ? interceptor(context, () => enter(index + 1)) : handler(context);
  };
  try {
    if (!guards.every((allows) => allows(context))) throw new Forbidden();
    return await enter(0);
  } catch (error) {
    const filter = filters.find(({ fits }) => fits(error));
    if (!filter) throw error;
    return filter.answer(error);
  }
}
