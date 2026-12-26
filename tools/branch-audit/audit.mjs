#!/usr/bin/env node
// Shows what would be lost if an old branch were deleted. Read-only.
// Usage: node tools/branch-audit/audit.mjs [base]   (default: main)
import { execFileSync } from 'node:child_process';

const base = process.argv[2] ?? 'main';
const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 2 ** 30 });
const lines = (text) => text.split('\n').filter(Boolean);

/** Path to blob id for every file of a commit. */
const filesOf = (ref) =>
  new Map(
    git('ls-tree', '-r', '-z', ref)
      .split('\0')
      .filter(Boolean)
      .map((line) => {
        const [meta, path] = line.split('\t');
        return [path, meta.split(' ')[2]];
      }),
  );

const baseRefs = new Set([`refs/heads/${base}`, `refs/remotes/origin/${base}`]);
const baseFiles = filesOf(base);
// One walk through the history of the base. Every branch is then a set lookup, not a git process per file.
const known = new Set(lines(git('rev-list', '--objects', base)).map((line) => line.split(' ')[0]));
const refs = lines(
  git(
    'for-each-ref',
    '--format=%(refname) %(symref) %(committerdate:short)',
    'refs/heads',
    'refs/remotes',
  ),
)
  .map((line) => line.split(' '))
  .filter(([ref, symref]) => symref === '' && !baseRefs.has(ref));

for (const [ref, , date] of refs) {
  const lost = [...filesOf(ref)].filter(([, blob]) => !known.has(blob)).map(([path]) => path);
  const gone = lost.filter((path) => !baseFiles.has(path));
  const name = ref.replace(/^refs\/(heads|remotes)\//, '');
  console.log(
    `${date} ${name}: ${lost.length} version(s) never in ${base}, ${gone.length} at a path that ${base} does not have`,
  );
  for (const path of gone) console.log(`    ${path}`);
}
