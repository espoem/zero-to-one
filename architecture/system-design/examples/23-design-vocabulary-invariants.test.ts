import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Modules 29-30: Design Vocabulary Primitives
 *
 * The glossary and the modules are two views of one lexicon, maintained by hand.
 * These invariants make the views fail loudly when they drift:
 *
 *  - every glossary row is a well-formed 4-column table row;
 *  - glossary terms are unique and carry a Czech equivalent and a source;
 *  - every glossary term is actually taught in its module;
 *  - every term a module teaches is indexed in the glossary;
 *  - each module keeps a bounded Interview Drill with answers.
 *
 * Section mapping follows the files themselves, not the numbering alone:
 * Module 29 teaches Glossary sections 12-15 (its section 4 is "Interface
 * Design Primitives", matching section 15 heading and sources), and
 * Module 30 teaches Glossary section 16.
 */

const here = dirname(fileURLToPath(import.meta.url));
const trackRoot = join(here, '..');
const glossaryPath = join(trackRoot, 'GLOSSARY.md');
const glossaryText = readFileSync(glossaryPath, 'utf8');

interface GlossaryRow {
  line: number;
  term: string;
  czech: string;
  definition: string;
  source: string;
  columns: number;
}

function readGlossarySection(heading: string): GlossaryRow[] {
  const lines = glossaryText.split('\n');
  const start = lines.indexOf(heading);
  assert.notEqual(start, -1, `GLOSSARY.md must contain the section heading "${heading}"`);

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
      columns: cells.length,
    });
  }
  return rows;
}

function readGlossarySections(headings: string[]): GlossaryRow[] {
  return headings.flatMap((heading) => readGlossarySection(heading));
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

interface VocabularyModule {
  title: string;
  moduleFile: string;
  headings: string[];
  floor: number;
}

function describeVocabularyModule({ title, moduleFile, headings, floor }: VocabularyModule): void {
  describe(title, () => {
    const rows = readGlossarySections(headings);
    const moduleText = readFileSync(join(trackRoot, 'modules', moduleFile), 'utf8');
    const normalizedModule = normalize(moduleText);
    const normalizedGlossary = normalize(glossaryText);

    it('indexes a substantial lexicon', () => {
      assert.ok(
        rows.length >= floor,
        `expected at least ${floor} glossary rows, found ${rows.length}`,
      );
    });

    it('keeps every glossary row a well-formed 4-column table row', () => {
      const malformed = rows.filter(
        (row) => row.columns !== 4 || !row.term || !row.czech || !row.definition || !row.source,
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
      assert.match(moduleText, /## (?:\d+\. )?Interview Drill/);
      const questions = moduleText.match(/^\*\*Q\d+\./gm) ?? [];
      const answers = moduleText.match(/<details><summary>/g) ?? [];
      assert.ok(
        questions.length >= 5 && questions.length <= 10,
        `expected 5-10 questions, found ${questions.length}`,
      );
      assert.equal(answers.length, questions.length, 'every question needs one collapsible answer');
    });
  });
}

describeVocabularyModule({
  title: 'Module 29: design vocabulary invariants (GLOSSARY sections 12-15)',
  moduleFile: '29-design-vocabulary-i-software-system-architecture.md',
  headings: [
    '## 12. Software Design Primitives (Vocabulary)',
    '## 13. System Design Primitives (Vocabulary)',
    '## 14. Architecture Design Primitives (Vocabulary)',
    '## 15. Interface Design Primitives (Vocabulary)',
  ],
  floor: 380,
});

describeVocabularyModule({
  title: 'Module 30: design vocabulary invariants (GLOSSARY section 16)',
  moduleFile: '30-design-vocabulary-ii-product-interface-ux.md',
  headings: ['## 16. Product, Interface and UX Design Vocabulary'],
  floor: 120,
});
