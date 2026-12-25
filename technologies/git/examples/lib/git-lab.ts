import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

export interface GitResult {
  code: number;
  out: string;
  err: string;
}

/**
 * Temporary repositories that cannot see the configuration or the repository of the caller. Only
 * PATH is inherited: a Git hook sets GIT_DIR, which would send commands to the real repository.
 */
export class GitLab implements Disposable {
  readonly root = realpathSync(mkdtempSync(join(tmpdir(), 'git-lab-')));
  private clock = 0;

  path(name: string): string {
    return join(this.root, name);
  }

  /** Runs Git in a folder of the lab and returns the result, also after a failure. */
  try(folder: string, ...args: string[]): GitResult {
    // Every command gets the next minute, so commits have a stable order and stable ids.
    this.clock += 60;
    const date = `${1_767_225_600 + this.clock} +0000`;
    const result = spawnSync('git', args, {
      cwd: this.path(folder),
      encoding: 'utf8',
      env: {
        PATH: process.env['PATH'],
        HOME: this.root,
        LC_ALL: 'C',
        GIT_CONFIG_GLOBAL: '/dev/null',
        GIT_CONFIG_NOSYSTEM: '1',
        GIT_CONFIG_COUNT: '3',
        GIT_CONFIG_KEY_0: 'init.defaultBranch',
        GIT_CONFIG_VALUE_0: 'main',
        GIT_CONFIG_KEY_1: 'protocol.file.allow',
        GIT_CONFIG_VALUE_1: 'always',
        GIT_CONFIG_KEY_2: 'core.editor',
        GIT_CONFIG_VALUE_2: 'true',
        GIT_TERMINAL_PROMPT: '0',
        GIT_AUTHOR_NAME: 'Ada',
        GIT_AUTHOR_EMAIL: 'ada@example.com',
        GIT_AUTHOR_DATE: date,
        GIT_COMMITTER_NAME: 'Ada',
        GIT_COMMITTER_EMAIL: 'ada@example.com',
        GIT_COMMITTER_DATE: date,
      },
    });
    if (result.error) throw result.error;
    return { code: result.status ?? 1, out: result.stdout.trimEnd(), err: result.stderr.trimEnd() };
  }

  git(folder: string, ...args: string[]): string {
    const result = this.try(folder, ...args);
    if (result.code !== 0) throw new Error(`git ${args.join(' ')}: ${result.err || result.out}`);
    return result.out;
  }

  init(folder: string, ...options: string[]): void {
    mkdirSync(this.path(folder), { recursive: true });
    this.git(folder, 'init', '--quiet', ...options);
  }

  write(folder: string, file: string, content: string): void {
    const path = join(this.path(folder), file);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content);
  }

  /** Writes files, commits them and returns the id of the commit. */
  commit(folder: string, message: string, files: Readonly<Record<string, string>> = {}): string {
    for (const [file, content] of Object.entries(files)) this.write(folder, file, content);
    this.git(folder, 'add', '--all');
    this.git(folder, 'commit', '--quiet', '--allow-empty', '-m', message);
    return this.git(folder, 'rev-parse', 'HEAD');
  }

  subjects(folder: string, range = 'HEAD'): string[] {
    const out = this.git(folder, 'log', '--reverse', '--topo-order', '--format=%s', range);
    return out === '' ? [] : out.split('\n');
  }

  [Symbol.dispose](): void {
    rmSync(this.root, { recursive: true, force: true });
  }
}
