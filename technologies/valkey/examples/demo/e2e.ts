// Starts the containers, runs the end-to-end test and removes everything again.
// COMPOSE names another Compose command, for example COMPOSE=docker-compose.
import { spawnSync } from 'node:child_process';

const compose = (process.env.COMPOSE ?? 'docker compose').split(' ');
const directory = import.meta.dirname;

function run(command: string, ...args: string[]): boolean {
  const { status, error } = spawnSync(command, args, { cwd: directory, stdio: 'inherit' });
  if (error !== undefined) console.error(error.message);
  return status === 0;
}
const [command = '', ...prefix] = compose;

let passed = false;
try {
  passed =
    run(command, ...prefix, 'up', '-d', '--wait') &&
    run(process.execPath, '--test', '--test-timeout=120000', 'e2e.test.ts');
} finally {
  run(command, ...prefix, 'down', '-v');
}
process.exitCode = passed ? 0 : 1;
