// Module 12: CLI entry point for the Panda 0.x/1.x -> 2.x upgrade audit.
// Implementation lives in examples/lib/12-upgrade-audit.ts so tests and the
// module's pseudocode marker share one source of truth.
// Usage: node examples/scripts/v2-upgrade-audit.ts <project-dir>
import { audit } from '../lib/12-upgrade-audit.ts';

export { audit, type Finding } from '../lib/12-upgrade-audit.ts';

if (import.meta.main) {
  const dir = process.argv[2] ?? '.';
  const findings = audit(dir);
  for (const f of findings)
    console.log(`${f.severity.padEnd(6)} ${f.rule.padEnd(26)} ${f.file}:${f.line}  ${f.fix}`);
  process.exitCode = findings.some((f) => f.severity !== 'warn') ? 1 : 0;
}
