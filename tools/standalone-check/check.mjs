#!/usr/bin/env node
// Standalone tracks must be readable without any other track (AGENTS.md § Knowledge Ownership,
// rule 4). Every relative link that leaves such a track must sit in a line that says
// "optional reading". Every answer of an Interview Drill must link to a section of the track.
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const STANDALONE_TRACKS = [
  'technologies/kafka',
  'technologies/valkey',
  'technologies/mongodb',
  'technologies/nestjs',
  'technologies/fastapi',
  'technologies/redis',
  'technologies/postgres',
  'technologies/sqlite',
  'technologies/git',
  'technologies/ansible',
  'technologies/jenkins',
  'technologies/github-actions',
  'technologies/backstage',
];
const IGNORED = new Set(['node_modules', '.venv']);

/** Returns the 1-based lines whose links leave `trackDir` without the required words. */
export function findUnmarkedLinks(markdown, file, trackDir) {
  const lines = [];
  let fenced = false;
  markdown.split('\n').forEach((line, index) => {
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    if (fenced || /optional reading/i.test(line)) return;
    for (const [, target] of line.matchAll(/\]\(([^)\s]+)\)/g)) {
      if (/^([a-z][a-z0-9+.-]*:|#)/i.test(target)) continue;
      const path = resolve(dirname(file), target.split('#')[0]);
      if (relative(trackDir, path).startsWith('..')) lines.push({ line: index + 1, target });
    }
  });
  return lines;
}

/** Returns the questions of the Interview Drill whose answers cite no section of the track. */
export function findUncitedAnswers(markdown, file, trackDir) {
  const drill = markdown.split(/^## Interview Drill$/m)[1] ?? '';
  return drill
    .split('<details>')
    .slice(1)
    .filter((answer) => {
      const targets = [...answer.matchAll(/\]\(([^)\s]*#[^)\s]+)\)/g)].map(([, target]) => target);
      return !targets.some(
        (target) =>
          !/^[a-z][a-z0-9+.-]*:/i.test(target) &&
          !relative(trackDir, resolve(dirname(file), target.split('#')[0])).startsWith('..'),
      );
    })
    .map((answer) => /<summary>(.*?)<\/summary>/.exec(answer)?.[1] ?? answer.trim().slice(0, 60));
}

function* markdownFiles(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (IGNORED.has(entry.name)) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* markdownFiles(path);
    else if (entry.name.endsWith('.md')) yield path;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = resolve(process.argv[2] ?? '.');
  let issues = 0;
  let files = 0;
  for (const track of STANDALONE_TRACKS) {
    const trackDir = join(root, track);
    for (const file of markdownFiles(trackDir)) {
      files += 1;
      const markdown = readFileSync(file, 'utf8');
      for (const { line, target } of findUnmarkedLinks(markdown, file, trackDir)) {
        issues += 1;
        console.error(`${relative(root, file)}:${line}: mark as optional reading: ${target}`);
      }
      for (const question of findUncitedAnswers(markdown, file, trackDir)) {
        issues += 1;
        console.error(`${relative(root, file)}: the answer cites no section: ${question}`);
      }
    }
  }
  console.log(`standalone-check: ${files} file(s), ${issues} issue(s)`);
  process.exitCode = issues === 0 ? 0 : 1;
}
