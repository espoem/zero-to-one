#!/usr/bin/env node
// Runs a command and fails if any of its tests was skipped. Live tests skip themselves when a
// service is missing, which is right for a learner and wrong for the final gate.
//   node tools/live-check/run.mjs npm run test:integration
import { spawn } from 'node:child_process';

const [command, ...args] = process.argv.slice(2);
if (command === undefined) {
  console.error('usage: run.mjs <command> [arguments]');
  process.exit(2);
}
const child = spawn(command, args, { stdio: ['inherit', 'pipe', 'inherit'] });
let output = '';
child.stdout.on('data', (chunk) => {
  process.stdout.write(chunk);
  output += chunk;
});
child.once('error', (error) => {
  console.error(error.message);
  process.exitCode = 2;
});
child.once('close', (code) => {
  // node:test prints "skipped 3", pytest "3 skipped".
  const skipped = [...output.matchAll(/\bskipped (\d+)|(\d+) skipped\b/g)].reduce(
    (sum, [, node, pytest]) => sum + Number(node ?? pytest),
    0,
  );
  console.log(`live-check: exit code ${code}, ${skipped} skipped test(s)`);
  process.exitCode = code === 0 && skipped === 0 ? 0 : 1;
});
