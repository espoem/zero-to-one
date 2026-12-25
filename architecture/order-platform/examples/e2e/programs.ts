// Starts the four programs of the platform and starts them again when they end, like an orchestrator.
import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { join } from 'node:path';

const orders = join(import.meta.dirname, '..', 'orders');
// The compiled test runs in dist/e2e, and Python stays among the sources.
const python = join(import.meta.dirname, '..', '..', 'examples', 'python');
const uv = ['run', '--frozen', '--python', '3.15.3'];

const programs = {
  'orders api': { command: process.execPath, args: ['api.js'], cwd: orders },
  'orders worker': { command: process.execPath, args: ['worker.js'], cwd: orders },
  'stock api': {
    command: join(python, '.venv/bin/uvicorn'),
    args: ['stock.api:app', '--port', '4471', '--no-access-log'],
    cwd: python,
  },
  'stock consumer': {
    command: join(python, '.venv/bin/python'),
    args: ['-m', 'stock.consumer'],
    cwd: python,
  },
  // A second copy. The two share the partitions of the topic.
  'another stock consumer': {
    command: join(python, '.venv/bin/python'),
    args: ['-m', 'stock.consumer'],
    cwd: python,
  },
} as const;
export type Name = keyof typeof programs;

export interface Line {
  readonly program: Name;
  readonly step: string;
  readonly trace: string;
  readonly order?: string;
}

export class Programs {
  readonly lines: Line[] = [];
  /** What the programs print besides their steps. */
  readonly complaints: string[] = [];
  private readonly children = new Map<Name, ChildProcess>();
  private stopped = new Set<Name>();

  constructor(private readonly env: Record<string, string>) {}

  /** Runs a program once, until it ends. */
  async once(command: string, args: string[], cwd: string): Promise<void> {
    const child = spawn(command, args, {
      cwd,
      env: { ...process.env, ...this.env },
      stdio: 'inherit',
    });
    const [code] = await once(child, 'exit');
    if (code !== 0) throw new Error(`${command} ${args.join(' ')} ended with ${code}`);
  }
  async prepare(): Promise<void> {
    await Promise.all([
      this.once(process.execPath, ['migrate.js'], orders),
      this.once('uv', [...uv, 'python', '-c', 'import stock.api'], python),
    ]);
  }

  start(name: Name, more: Record<string, string> = {}): void {
    this.stopped.delete(name);
    const { command, args, cwd } = programs[name];
    const child = spawn(command, args, { cwd, env: { ...process.env, ...this.env, ...more } });
    this.children.set(name, child);
    for (const stream of [child.stdout, child.stderr]) {
      let rest = '';
      stream.setEncoding('utf8').on('data', (text: string) => {
        const lines = (rest + text).split('\n');
        rest = lines.pop()!;
        for (const line of lines) this.read(name, line);
      });
    }
    child.once('exit', () => {
      this.children.delete(name);
      if (!this.stopped.has(name))
        setTimeout(() => !this.stopped.has(name) && this.start(name), 200);
    });
  }
  private read(name: Name, line: string): void {
    if (!line.startsWith('{"service"')) this.complaints.push(`${name}: ${line}`);
    else this.lines.push({ ...(JSON.parse(line) as Line), program: name });
  }

  /** The program starts again by itself. */
  kill(name: Name): void {
    this.children.get(name)?.kill('SIGKILL');
  }
  /** The program stays away until start(). */
  async stop(name: Name, signal: NodeJS.Signals = 'SIGTERM'): Promise<void> {
    this.stopped.add(name);
    const child = this.children.get(name);
    if (child === undefined) return;
    const end = once(child, 'exit');
    child.kill(signal);
    await end;
  }
  async stopAll(): Promise<void> {
    await Promise.all([...this.children.keys()].map((name) => this.stop(name, 'SIGKILL')));
  }
}
