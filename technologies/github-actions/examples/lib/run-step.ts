import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseEnvFile } from './env-file.ts';

export interface Step {
  readonly run: string;
  /** Without a value, the runner starts bash without `pipefail`. */
  readonly shell?: 'bash';
  readonly env?: Readonly<Record<string, string>>;
}

export interface StepResult {
  readonly status: number | null;
  readonly stdout: string;
  readonly outputs: Readonly<Record<string, string>>;
}

/** Puts the values of the contexts into the text, before any shell sees it. */
export function substitute(text: string, context: Readonly<Record<string, string>>): string {
  return text.replaceAll(/\$\{\{\s*([\w.-]+)\s*\}\}/g, (_, name: string) => context[name] ?? '');
}

/** Runs one `run` step in the way in which a Linux runner does it. */
export function runStep(step: Step, context: Readonly<Record<string, string>> = {}): StepResult {
  const directory = mkdtempSync(join(tmpdir(), 'step-'));
  try {
    const script = join(directory, 'script.sh');
    const output = join(directory, 'output');
    writeFileSync(script, substitute(step.run, context));
    writeFileSync(output, '');
    const env = Object.entries(step.env ?? {}).map(([key, value]) => [
      key,
      substitute(value, context),
    ]);
    const flags = step.shell === 'bash' ? ['--noprofile', '--norc', '-eo', 'pipefail'] : ['-e'];
    const { status, stdout } = spawnSync('bash', [...flags, script], {
      encoding: 'utf8',
      env: { PATH: process.env['PATH'], ...Object.fromEntries(env), GITHUB_OUTPUT: output },
    });
    return { status, stdout, outputs: parseEnvFile(readFileSync(output, 'utf8')) };
  } finally {
    rmSync(directory, { recursive: true });
  }
}
