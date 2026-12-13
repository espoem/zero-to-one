import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Module 09: AI Engineering Vocabulary
 *
 * The glossary and the module are two views of one lexicon, maintained by hand.
 * These invariants make the views fail loudly when they drift:
 *
 *  - every glossary row is a well-formed 4-column table row;
 *  - glossary terms are unique and carry a Czech equivalent and a source;
 *  - every glossary term is actually taught in the module;
 *  - the module keeps a bounded Interview Drill with answers.
 */

const here = dirname(fileURLToPath(import.meta.url));
const trackRoot = join(here, '..');
const glossaryPath = join(trackRoot, 'GLOSSARY.md');
const modulePath = join(trackRoot, 'modules', '09-ai-engineering-vocabulary.md');

const SECTION_HEADING = '## AI Engineering Vocabulary';

interface GlossaryRow {
  line: number;
  term: string;
  czech: string;
  definition: string;
  source: string;
}

function readGlossarySection(): GlossaryRow[] {
  const lines = readFileSync(glossaryPath, 'utf8').split('\n');
  const start = lines.indexOf(SECTION_HEADING);
  assert.notEqual(start, -1, `GLOSSARY.md must contain the section heading "${SECTION_HEADING}"`);

  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    if ((lines[i] ?? '').startsWith('## ')) {
      end = i;
      break;
    }
  }

  const rows: GlossaryRow[] = [];
  for (let i = start + 1; i < end; i++) {
    const line = lines[i] ?? '';
    if (!line.startsWith('| **')) continue;

    // Split on unescaped pipes, then drop the leading/trailing empty segments.
    const cells = line
      .replace(/^\|/, '')
      .replace(/\|$/, '')
      .split(/(?<!\\)\|/)
      .map((cell) => cell.trim());

    rows.push({
      line: i + 1,
      term: (cells[0] ?? '').replace(/^\*\*|\*\*$/g, '').trim(),
      czech: (cells[1] ?? '').replace(/^\*\*|\*\*$/g, '').trim(),
      definition: cells[2] ?? '',
      source: cells[3] ?? '',
    });
  }
  return rows;
}

function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function stripParentheticals(text: string): string {
  return text.replace(/\s*\([^)]*\)\s*/g, ' ');
}

describe('Module 09: ai engineering vocabulary invariants', () => {
  const rows = readGlossarySection();
  const moduleText = readFileSync(modulePath, 'utf8');
  const normalizedModule = normalize(moduleText);

  it('indexes a substantial lexicon', () => {
    assert.ok(rows.length >= 110, `expected at least 110 glossary rows, found ${rows.length}`);
  });

  it('keeps every glossary row a well-formed 4-column table row', () => {
    const malformed = rows.filter(
      (row) => !row.term || !row.czech || !row.definition || !row.source,
    );
    assert.deepEqual(
      malformed.map((row) => `GLOSSARY.md:${row.line} (${row.term || 'no term'})`),
      [],
    );
  });

  it('keeps glossary terms unique', () => {
    const seen = new Map<string, number>();
    const duplicates: string[] = [];
    for (const row of rows) {
      const key = normalize(row.term);
      const first = seen.get(key);
      if (first !== undefined) duplicates.push(`${row.term} (lines ${first} and ${row.line})`);
      else seen.set(key, row.line);
    }
    assert.deepEqual(duplicates, []);
  });

  it('teaches every glossary term somewhere in the module', () => {
    const missing = rows.filter((row) => {
      if (normalizedModule.includes(normalize(row.term))) return false;
      // Terms like "Foo (Bar / Baz)" may be taught under a shorter name.
      return !normalizedModule.includes(normalize(stripParentheticals(row.term)));
    });
    assert.deepEqual(
      missing.map((row) => `GLOSSARY.md:${row.line} ${row.term}`),
      [],
    );
  });

  it('indexes every term the module teaches', () => {
    const moduleTerms = [...moduleText.matchAll(/^\| \*\*(.+?)\*\* \|/gm)].map((m) => m[1] ?? '');
    assert.ok(moduleTerms.length > 0, 'expected table terms in the module');
    const normalizedGlossary = normalize(readFileSync(glossaryPath, 'utf8'));
    const missing = moduleTerms.filter((term) => {
      const candidates = [
        term,
        stripParentheticals(term),
        ...[...term.matchAll(/\(([^)]+)\)/g)].map((m) => m[1] ?? ''),
      ].map(normalize);
      return !candidates.some((candidate) => candidate && normalizedGlossary.includes(candidate));
    });
    assert.deepEqual(missing, []);
  });

  it('ends the module with a bounded Interview Drill with answers', () => {
    assert.match(moduleText, /## 9\. Interview Drill/);
    const questions = moduleText.match(/^\*\*Q\d+\./gm) ?? [];
    const answers = moduleText.match(/<details><summary>/g) ?? [];
    assert.ok(
      questions.length >= 5 && questions.length <= 10,
      `expected 5-10 questions, found ${questions.length}`,
    );
    assert.equal(answers.length, questions.length, 'every question needs one collapsible answer');
  });
});
