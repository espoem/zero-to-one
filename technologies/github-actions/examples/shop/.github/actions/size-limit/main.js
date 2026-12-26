import { appendFileSync, statSync } from 'node:fs';

// The runner makes the name of an input upper case and keeps the hyphen.
const path = process.env['INPUT_PATH'] ?? '';
const limit = Number(process.env['INPUT_LIMIT-BYTES']);

/** A workflow command ends at a line break, so special characters are encoded. */
function escapeData(text) {
  return text.replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A');
}

function fail(message) {
  console.log(`::error title=Size limit::${escapeData(message)}`);
  process.exitCode = 1;
}

if (!Number.isInteger(limit) || limit <= 0) {
  fail('limit-bytes must be a positive whole number');
} else {
  const { size } = statSync(path);
  appendFileSync(process.env['GITHUB_OUTPUT'], `bytes=${size}\n`);
  appendFileSync(process.env['GITHUB_STEP_SUMMARY'], `Size: ${size} of ${limit} bytes\n`);
  if (size > limit) fail(`${path} has ${size} bytes, the limit is ${limit}`);
}
