export type Value = string | number | boolean;
export type Job = Readonly<Record<string, Value>>;

export interface Matrix {
  readonly axes?: Readonly<Record<string, readonly Value[]>>;
  readonly exclude?: readonly Job[];
  readonly include?: readonly Job[];
}

/** The jobs of `strategy.matrix`: all combinations, then `exclude`, then `include`. */
export function matrixJobs({ axes = {}, exclude = [], include = [] }: Matrix): Job[] {
  const names = Object.keys(axes);
  let original: Job[] = names.length === 0 ? [] : [{}];
  for (const name of names) {
    original = original.flatMap((job) => axes[name]!.map((value) => ({ ...job, [name]: value })));
  }
  original = original.filter(
    (job) => !exclude.some((rule) => Object.keys(rule).every((key) => job[key] === rule[key])),
  );

  const jobs = original.map((job) => ({ ...job }));
  const added: Job[] = [];
  for (const extra of include) {
    const fits = original.map((job) =>
      Object.keys(extra).every((key) => !names.includes(key) || job[key] === extra[key]),
    );
    if (!fits.includes(true)) added.push(extra);
    fits.forEach((fit, index) => {
      if (fit) Object.assign(jobs[index]!, extra);
    });
  }
  return [...jobs, ...added];
}
