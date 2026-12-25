// Starts the infrastructure, runs the end-to-end test and removes everything again.
// COMPOSE names another Compose command, for example COMPOSE=docker-compose.
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

const [command = '', ...prefix] = (process.env.COMPOSE ?? 'docker compose').split(' ');

function run(program: string, ...args: string[]): boolean {
  const { status, error } = spawnSync(program, args, { stdio: 'inherit' });
  if (error !== undefined) console.error(error.message);
  return status === 0;
}

let passed = false;
try {
  const test = join(import.meta.dirname, 'platform.test.js');
  passed =
    run(command, ...prefix, 'up', '-d', '--wait') &&
    run(process.execPath, '--enable-source-maps', '--test', '--test-timeout=120000', test);
} finally {
  run(command, ...prefix, 'down', '-v');
}
process.exitCode = passed ? 0 : 1;
