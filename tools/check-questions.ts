#!/usr/bin/env node
/**
 * tools/check-questions.ts
 *
 * Programmatic validator for certification question banks (*\/exams\/*.md).
 * Enforces the question formatting schema defined in AGENTS.md:
 *
 *   ### Q-<EXAM>-<NNN> · <Domain> · difficulty <1-3> · <single|multi|scenario|ordering|hands-on>
 *
 *   <question text>
 *   - A) …
 *   - B) …
 *   <details><summary>Answer</summary>
 *
 *   **B.** <explanation>
 *
 *   - Why not A: …
 *   - Ref: [modules/NN-….md](../modules/NN-….md#anchor), <official doc URL>
 *
 *   </details>
 */

import { existsSync, readFileSync, readdirSync, statSync, globSync } from 'fs';
import { basename, dirname, relative as relativePath, resolve as resolvePath } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseSync } from 'oxc-parser';

interface QuestionIssue {
  file: string;
  line: number;
  id: string;
  type: string;
  message: string;
}

function stripFencesKeepingLines(text: string): string {
  const lines = text.split('\n');
  let fence: { char: string; len: number } | null = null;
  return lines
    .map((line) => {
      const m = line.match(/^ {0,3}(`{3,}|~{3,})/);
      const inFenceBefore = fence !== null;
      if (!fence) {
        if (m) {
          if (m[1][0] === '`' && line.slice(m[0].length).includes('`')) {
            // Not a fence opening per CommonMark backtick info-string rule.
          } else {
            fence = { char: m[1][0], len: m[1].length };
            return '';
          }
        }
      } else if (m && m[1][0] === fence.char && m[1].length >= fence.len) {
        if (line.slice(m[0].length).trim() === '') {
          fence = null;
          return '';
        }
      }
      return inFenceBefore || fence !== null ? '' : line;
    })
    .join('\n');
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim();
  const inner = trimmed.startsWith('|') ? trimmed.slice(1) : trimmed;
  const withoutTrailing = inner.endsWith('|') ? inner.slice(0, -1) : inner;
  return withoutTrailing.split(/(?<!\\)\|/).map((c) => c.trim());
}

function isSeparatorRow(cells: string[]): boolean {
  return cells.length > 0 && cells.every((c) => /^:?-+:?$/.test(c.trim()));
}

function cleanCell(raw: string): string {
  return raw.replace(/\\\|/g, '|').replace(/\*\*/g, '').replace(/`/g, '').trim();
}

function cleanQuestionId(raw: string): string {
  const cell = cleanCell(raw);
  const link = cell.match(/^\[([^\]]+)\]\([^)]*\)$/);
  return (link ? link[1] : cell).trim();
}

function normalizeDomain(s: string): string {
  return s.replace(/\\\|/g, '|').replace(/\s+/g, ' ').trim();
}

function normalizeType(s: string): string {
  return s.toLowerCase().replace(/[\s-]/g, '');
}

function normalizeAnswer(s: string): string {
  const withoutConjunctions = s.toUpperCase().replace(/\b(?:AND|OR)\b/g, ' ');
  return [...withoutConjunctions.matchAll(/(?<![A-Z])[A-E](?![A-Z])/g)].map((m) => m[0]).join(',');
}

function scoringKeyColumns(headerCells: string[]): {
  idIdx: number;
  domIdx: number;
  typeIdx: number;
  diffIdx: number;
  ansIdx: number;
  modIdx: number;
} {
  return {
    idIdx: headerCells.findIndex((c) => /^(?:question\s*id|bank\s*id|q-?id)$/.test(c)),
    domIdx: headerCells.findIndex((c) => /domain/.test(c)),
    typeIdx: headerCells.findIndex((c) => /^type$/.test(c)),
    diffIdx: headerCells.findIndex((c) => /difficulty/.test(c)),
    ansIdx: headerCells.findIndex((c) => /correct|^answer$|^key$/.test(c)),
    modIdx: headerCells.findIndex((c) => /target module|module reference|^module$/.test(c)),
  };
}

function isScoringKeyTableHeader(headerCells: string[]): boolean {
  const cols = scoringKeyColumns(headerCells);
  return (
    cols.idIdx !== -1 &&
    (cols.domIdx !== -1 || cols.typeIdx !== -1 || cols.diffIdx !== -1 || cols.ansIdx !== -1)
  );
}

function hasScoringKeyTable(lines: string[]): boolean {
  let i = 0;
  while (i < lines.length) {
    if (!lines[i].trim().startsWith('|')) {
      i += 1;
      continue;
    }
    const table: string[] = [];
    let j = i;
    while (j < lines.length && lines[j].trim().startsWith('|')) {
      table.push(lines[j]);
      j += 1;
    }
    i = j;
    if (table.length < 2) continue;
    const headerCells = splitTableRow(table[0]).map((cell) => cleanCell(cell).toLowerCase());
    if (isScoringKeyTableHeader(headerCells)) return true;
  }
  return false;
}

const REPO_ROOT = resolvePath(dirname(fileURLToPath(import.meta.url)), '..');
const OFFICIAL_DOC_HOSTS: Record<string, string[]> = JSON.parse(
  readFileSync(resolvePath(REPO_ROOT, 'tools/official-doc-hosts.json'), 'utf8'),
);
const PLACEHOLDER_HOSTS = new Set([
  'example.com',
  'www.example.com',
  'example.org',
  'www.example.org',
  'example.net',
  'www.example.net',
  'localhost',
  '127.0.0.1',
  '0.0.0.0',
]);
const STOP_TOKENS = new Set(
  'domain section mapped modules module target questions question bank topic area official weight exam objectives objective the and of for with to in on from a an or by'.split(
    ' ',
  ),
);

function ghSlug(text: string): string {
  return text
    .replace(/<[^>]+>/g, '')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/`/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, '')
    .replace(/ /g, '-');
}

function headingAnchors(text: string): Set<string> {
  const anchors = new Set<string>();
  const seen = new Map<string, number>();
  let fence: string | null = null;
  for (const line of text.split(/\r?\n/)) {
    const fenceMatch = line.match(/^\s*(```|~~~)/);
    if (fenceMatch) {
      fence = fence === null ? fenceMatch[1] : fence === fenceMatch[1] ? null : fence;
      continue;
    }
    if (fence !== null) continue;
    const h = line.match(/^#{1,6}\s+(.*?)\s*#*\s*$/);
    if (!h) continue;
    const base = ghSlug(h[1]);
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    anchors.add(n === 0 ? base : `${base}-${n}`);
  }
  return anchors;
}

function examTrackKey(fileAbs: string): { track: string | null; rel: string } {
  const rel = relativePath(REPO_ROOT, fileAbs).replaceAll('\\', '/');
  const idx = rel.indexOf('/exams/');
  if (idx === -1) return { track: null, rel };
  return { track: rel.slice(0, idx), rel };
}

function allowedHostsForFile(fileAbs: string): Set<string> {
  const { track } = examTrackKey(fileAbs);
  const hosts = new Set<string>();
  if (track && OFFICIAL_DOC_HOSTS[track]) {
    for (const host of OFFICIAL_DOC_HOSTS[track]) hosts.add(host.toLowerCase());
  }
  return hosts;
}

function normLabel(raw: string): string {
  return raw
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\*\*|`/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function labelTokens(raw: string): Set<string> {
  const out = new Set<string>();
  for (const token of normLabel(raw).split(/\s+/)) {
    if (token.length > 1 && !STOP_TOKENS.has(token)) out.add(token);
  }
  return out;
}

function compactAlnum(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function parseMatrixSections(readmeText: string): { heading: string; lines: string[] }[] {
  const lines = readmeText.split('\n');
  const sections: { heading: string; lines: string[] }[] = [];
  let current: { heading: string; lines: string[] } | null = null;
  for (const line of lines) {
    const hm = line.match(/^(#{2,3})\s+(.*)$/);
    if (hm) {
      if (current) sections.push(current);
      current = { heading: hm[2].trim(), lines: [] };
    } else if (current) {
      current.lines.push(line);
    }
  }
  if (current) sections.push(current);
  const matrices = sections.filter((section) => {
    const body = section.lines.join('\n');
    return (
      /^\|.*\bmodule/im.test(body) &&
      /^\|\s*:?-+/m.test(body) &&
      !/out of scope|inventory|module\s*.*index|delta notes/i.test(section.heading)
    );
  });
  return matrices;
}

function selectMatrixSections(
  matrices: { heading: string; lines: string[] }[],
  fileBase: string,
  prefixes: Set<string>,
  fileAbs: string,
): { heading: string; lines: string[] }[] {
  if (matrices.length <= 1) return matrices;
  const stem = basename(fileAbs, '.md').toLowerCase();
  const fileTokens = stem
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length >= 3 && !['exam', 'prep', 'certification'].includes(token));
  if (stem.includes('interview')) {
    const byInterview = matrices.filter((section) =>
      /interview|primary\s+target/i.test(section.heading),
    );
    if (byInterview.length > 0) return byInterview;
  }
  const prefixTokens = [...prefixes].map((prefix) => compactAlnum(prefix.replace(/^Q-/, '')));
  const byPrefix = matrices.filter((section) => {
    const hc = compactAlnum(section.heading);
    return prefixTokens.some((token) => token.length >= 2 && hc.includes(token));
  });
  if (byPrefix.length > 0) return byPrefix;
  const selected = matrices.filter((section) => {
    const hc = compactAlnum(section.heading);
    return (
      fileTokens.some((token) => hc.includes(compactAlnum(token))) ||
      (stem.includes('bridge') && hc.includes('bridge'))
    );
  });
  if (selected.length > 0) return selected;
  const nonBridge = matrices.filter((section) => !/bridge/i.test(section.heading));
  return nonBridge.length > 0 ? nonBridge : matrices;
}

function parseMatrixRows(sections: { heading: string; lines: string[] }[]): {
  label: string;
  modules: Set<number>;
  cells: string[];
}[] {
  const rows: { label: string; modules: Set<number>; cells: string[] }[] = [];
  for (const section of sections) {
    const lines = section.lines;
    let i = 0;
    while (i < lines.length) {
      if (!lines[i].trim().startsWith('|')) {
        i += 1;
        continue;
      }
      const headerCells = splitTableRow(lines[i]).map((cell) => cleanCell(cell).toLowerCase());
      const moduleIdx = headerCells.findIndex((cell) => cell.includes('module'));
      const separator = i + 1 < lines.length && isSeparatorRow(splitTableRow(lines[i + 1]));
      if (moduleIdx === -1 || !separator) {
        i += 1;
        continue;
      }
      let j = i + 2;
      while (j < lines.length && lines[j].trim().startsWith('|')) {
        const cells = splitTableRow(lines[j]);
        if (cells.length > moduleIdx) {
          const first = normLabel(cells[0] ?? '');
          const moduleCell = cells[moduleIdx] ?? '';
          const modules = new Set<number>();
          for (const m of moduleCell.matchAll(/modules\/(\d+)-|Module\s+0*(\d+)/gi)) {
            modules.add(Number(m[1] ?? m[2]));
          }
          const listed = moduleCell.match(/Modules?\s+([\d,\s]+)/i);
          if (listed) {
            for (const n of listed[1].matchAll(/\d+/g)) modules.add(Number(n[0]));
          }
          if (modules.size === 0 && /^[\s`\d,]+$/.test(moduleCell)) {
            for (const n of moduleCell.matchAll(/\d+/g)) modules.add(Number(n[0]));
          }
          const looksLikeDomain =
            modules.size > 0 ||
            /domain|section|\bD\d|PCA-|OTCA-|CGOA|CAPA|AZ-|SAA|AI-|\d+\./i.test(cells[0] ?? '');
          const trimmedFirst = first.trim();
          const isSummaryRow =
            trimmedFirst === 'total' ||
            trimmedFirst === 'domain' ||
            trimmedFirst === 'competency' ||
            /^total\b/.test(trimmedFirst) ||
            /\btotal\b/.test(trimmedFirst);
          if (cells.length >= 2 && first !== '' && !isSummaryRow && looksLikeDomain) {
            rows.push({
              label: cells.slice(0, 2).join(' '),
              modules,
              cells,
            });
          }
        }
        j += 1;
      }
      i = j;
    }
  }
  return rows;
}

function buildMockDomainTable(scanLines: string[]): Map<string, number> {
  const map = new Map<string, number>();
  let i = 0;
  while (i < scanLines.length) {
    if (!scanLines[i].trim().startsWith('|')) {
      i += 1;
      continue;
    }
    let j = i;
    const tableLines: string[] = [];
    while (j < scanLines.length && scanLines[j].trim().startsWith('|')) {
      tableLines.push(scanLines[j]);
      j += 1;
    }
    if (tableLines.length >= 2) {
      const headerCells = splitTableRow(tableLines[0]).map((cell) => cleanCell(cell).toLowerCase());
      if (isScoringKeyTableHeader(headerCells)) {
        i = j;
        continue;
      }
      for (const row of tableLines) {
        const cells = splitTableRow(row);
        const qids = [...row.matchAll(/Q-[A-Za-z0-9-]+-\d+/g)].map((m) => m[0]);
        if (qids.length === 0) continue;
        let domainNum: number | null = null;
        const first = cleanCell(cells[0] ?? '');
        const dm = first.match(/^(\d+)\.\s+/);
        if (dm) domainNum = Number(dm[1]);
        if (domainNum === null) {
          for (const cell of cells) {
            const sm = cleanCell(cell).match(/^Domain\s+(\d+)$/i);
            if (sm) {
              domainNum = Number(sm[1]);
              break;
            }
          }
        }
        if (domainNum !== null) {
          for (const qid of qids) map.set(qid, domainNum);
        }
      }
    }
    i = j;
  }
  return map;
}

function collectMockSections(scanLines: string[]): {
  headings: string[];
  text: string;
  sections: { heading: string; startLine: number; endLine: number; text: string }[];
} {
  const candidates: {
    heading: string;
    level: number;
    startLine: number;
    endLine: number;
    text: string;
  }[] = [];
  for (let i = 0; i < scanLines.length; i += 1) {
    const hm = scanLines[i].match(/^(#{1,6})\s+(.*?)\s*$/);
    if (!hm || hm[1].length < 2) continue;
    if (!/mock|timed/i.test(hm[2])) continue;
    const level = hm[1].length;
    let end = scanLines.length;
    for (let j = i + 1; j < scanLines.length; j += 1) {
      const next = scanLines[j].match(/^(#{1,6})\s+/);
      if (next && next[1].length <= level) {
        end = j;
        break;
      }
    }
    candidates.push({
      heading: hm[2],
      level,
      startLine: i + 1,
      endLine: end,
      text: scanLines.slice(i, end).join('\n'),
    });
  }
  const keyHeading = /scoring\s+key|answer\s+key|remediation|evaluation|breakdown/i;
  const retained = candidates.filter((c) => !keyHeading.test(c.heading));
  const leafSections = retained.filter(
    (c) =>
      !retained.some(
        (other) =>
          other !== c &&
          other.startLine > c.startLine &&
          other.endLine <= c.endLine &&
          other.startLine < c.endLine,
      ),
  );
  const headings = candidates.map((c) => c.heading);
  const text = candidates.map((c) => c.text).join('\n');
  return { headings, text, sections: leafSections };
}

function parseDeclaredMockCount(text: string): number | null {
  const plain = text.replace(/[*_`]/g, '');
  const explicit = plain.match(/question\s+count\s*[:=]\s*(\d+)/i);
  if (explicit) return Number(explicit[1]);
  const total = plain.match(/total\s+questions?\s*[:=]?\s*(\d+)/i);
  if (total) return Number(total[1]);
  const candidates: { index: number; value: number }[] = [];
  const add = (index: number, value: number) => candidates.push({ index, value });
  for (const m of plain.matchAll(/questions?\s+(\d{2,4})\s*[–-]\s*(\d{2,4})/gi)) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    if (b >= a) add(m.index ?? 0, b - a + 1);
  }
  for (const m of plain.matchAll(/questions?\s*\((\d+)\)/gi)) {
    add(m.index ?? 0, Number(m[1]));
  }
  for (const m of plain.matchAll(/\b(\d+)-(?:question|item|task)\b/gi)) {
    add(m.index ?? 0, Number(m[1]));
  }
  for (const m of plain.matchAll(/(\d+)\s*[–-]\s*(\d+)\s+(?:questions?|items?|tasks?)\b/gi)) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    if (b >= a) add(m.index ?? 0, b - a + 1);
  }
  for (const m of plain.matchAll(
    /\b(\d+)\s+((?:[A-Za-z0-9&-]+\s+){0,5})(?:questions?|items?|tasks?|problems?|scenarios?)\b/gi,
  )) {
    const between = m[2] ?? '';
    if (
      /\b(?:points?|per|each|score|scored|scoring|grading|minutes?|mins?|hours?|seconds?|passing|weight|weights|answers?|correct)\b/i.test(
        between,
      )
    ) {
      continue;
    }
    add(m.index ?? 0, Number(m[1]));
  }
  if (candidates.length === 0) return null;
  candidates.sort((a, b) => a.index - b.index);
  return candidates[0]!.value;
}

function collectMockQuestionRefs(
  sectionText: string,
  questionMeta: Map<string, unknown>,
): Set<string> {
  const ids = new Set<string>();
  for (const m of sectionText.matchAll(/Q-[A-Za-z0-9-]+-\d{3,4}/g)) ids.add(m[0]);
  const bySuffix = new Map<string, string[]>();
  const byFullPrefix = new Map<string, Map<number, string>>();
  for (const qId of questionMeta.keys()) {
    const full = qId.match(/^Q-(.+)-(\d{3,4})$/);
    if (full) {
      const prefix = full[1];
      const num = Number(full[2]);
      const map = byFullPrefix.get(prefix) ?? new Map<number, string>();
      map.set(num, qId);
      byFullPrefix.set(prefix, map);
    }
    const m = qId.match(/-(Q?-?[A-Za-z0-9]+-\d{3,4})$/);
    const suffix = m ? m[1].replace(/^Q?-/, '') : null;
    if (suffix && m) {
      const short = m[1].replace(/^Q-/, '');
      const mm = short.match(/^([A-Za-z0-9-]+)-(\d{3,4})$/);
      if (mm) {
        const key = `${mm[1]}-${Number(mm[2])}`;
        const list = bySuffix.get(key) ?? [];
        list.push(qId);
        bySuffix.set(key, list);
      }
    }
  }
  for (const m of sectionText.matchAll(
    /\b(Q-[A-Za-z0-9-]+)-(\d{3,4})\s*(?:[–—-]|through|to)\s*(?:Q-[A-Za-z0-9-]+-)?(\d{3,4})\b/gi,
  )) {
    const prefix = m[1].replace(/^Q-/i, '');
    const map = byFullPrefix.get(prefix);
    let start = Number(m[2]);
    let end = Number(m[3]);
    if (end < start) [start, end] = [end, start];
    if (map) {
      for (let n = start; n <= end; n += 1) {
        const qId = map.get(n);
        if (qId) ids.add(qId);
      }
    }
  }
  for (const m of sectionText.matchAll(
    /\b([A-Z]{1,4})-(\d{3,4})\s*(?:[–—-]|through|to)\s*(?:[A-Z]{1,4}-)?(\d{3,4})\b/gi,
  )) {
    const series = m[1];
    let start = Number(m[2]);
    let end = Number(m[3]);
    if (end < start) [start, end] = [end, start];
    for (let n = start; n <= end; n += 1) {
      const matches = bySuffix.get(`${series}-${n}`);
      if (matches) for (const qId of matches) ids.add(qId);
    }
  }
  for (const m of sectionText.matchAll(/\b([A-Z]{1,4})-(\d{3,4})\b/g)) {
    const matches = bySuffix.get(`${m[1]}-${Number(m[2])}`);
    if (matches) for (const qId of matches) ids.add(qId);
  }
  return ids;
}

const declaredTitleCache = new Map<string, Set<string>>();

function normalizeTestTitle(s: string): string {
  return s.replace(/\s+/g, ' ').trim();
}

function staticTitleValue(arg: unknown): string | null {
  let node = arg as Record<string, any> | null | undefined;
  while (
    node &&
    (node.type === 'ParenthesizedExpression' ||
      node.type === 'TSAsExpression' ||
      node.type === 'TSSatisfiesExpression' ||
      node.type === 'TSNonNullExpression')
  ) {
    node = node.expression;
  }
  if (!node) return null;
  if (node.type === 'Literal' && typeof node.value === 'string') return node.value;
  if (node.type === 'TemplateLiteral' && (node.expressions?.length ?? 0) === 0) {
    const q = node.quasis?.[0];
    if (!q) return null;
    return typeof q.value?.cooked === 'string'
      ? q.value.cooked
      : typeof q.value?.raw === 'string'
        ? q.value.raw
        : null;
  }
  return null;
}

function collectDeclaredTestTitles(filePath: string): Set<string> {
  const cached = declaredTitleCache.get(filePath);
  if (cached) return cached;
  const titles = new Set<string>();
  declaredTitleCache.set(filePath, titles);
  let text: string;
  try {
    text = readFileSync(filePath, 'utf8');
  } catch {
    return titles;
  }
  if (filePath.endsWith('.py')) {
    for (const line of text.split('\n')) {
      const m = line.match(/^\s*(?:async\s+)?def\s+(test_[A-Za-z0-9_]+)\s*\(/);
      if (m) titles.add(normalizeTestTitle(m[1]));
    }
    return titles;
  }
  if (filePath.endsWith('.scala')) {
    for (const m of text.matchAll(/\btest\s*\(\s*"((?:[^"\\]|\\.)*)"/g)) {
      titles.add(normalizeTestTitle(m[1].replace(/\\"/g, '"')));
    }
    return titles;
  }
  let program: any = null;
  for (const filename of ['test.tsx', 'test.ts']) {
    try {
      const res = parseSync(filename, text, { sourceType: 'unambiguous' }) as any;
      if (res.errors.length === 0 && res.program) {
        program = res.program;
        break;
      }
      if (!program && res.program) program = res.program;
    } catch {
      // try next dialect
    }
  }
  if (!program) return titles;
  const callTitles = (node: any) => {
    if (node.type !== 'CallExpression' && node.type !== 'OptionalCallExpression') return;
    const callee = node.callee;
    let kind: string | null = null;
    if (callee?.type === 'Identifier') kind = callee.name;
    else if (callee?.type === 'MemberExpression') {
      const objName = callee.object?.type === 'Identifier' ? callee.object.name : null;
      const prop = callee.property?.type === 'Identifier' ? callee.property.name : null;
      if (objName === 'test' || objName === 'it') kind = objName;
      else if (prop === 'test' || prop === 'it') kind = prop;
    }
    if (kind !== 'test' && kind !== 'it') return;
    const title = staticTitleValue(node.arguments?.[0]);
    if (title !== null) titles.add(normalizeTestTitle(title));
  };
  const skipKeys = new Set([
    'loc',
    'start',
    'end',
    'range',
    'extra',
    'comments',
    'leadingComments',
    'trailingComments',
    'innerComments',
    'tokens',
    'errors',
    'directives',
  ]);
  const stack: any[] = [program];
  while (stack.length > 0) {
    const node = stack.pop();
    if (!node || typeof node !== 'object') continue;
    if (Array.isArray(node)) {
      for (const item of node) stack.push(item);
      continue;
    }
    if (typeof node.type !== 'string') continue;
    callTitles(node);
    for (const key of Object.keys(node)) {
      if (skipKeys.has(key)) continue;
      const val = node[key];
      if (Array.isArray(val)) stack.push(val);
      else if (val && typeof val === 'object' && typeof val.type === 'string') stack.push(val);
    }
  }
  return titles;
}

function hasAnyTestFile(dir: string, depth = 0): boolean {
  if (depth > 4) return false;
  let entries: string[];
  try {
    entries = readdirSync(dir);
  } catch {
    return false;
  }
  for (const entry of entries) {
    if (entry === 'node_modules' || entry.startsWith('.')) continue;
    const full = resolvePath(dir, entry);
    let st;
    try {
      st = statSync(full);
    } catch {
      continue;
    }
    if (st.isDirectory()) {
      if (hasAnyTestFile(full, depth + 1)) return true;
    } else if (
      /(?:\.(?:test|itest|spec)\.(?:tsx?|jsx?|mjs|cjs|scala)|(?:^|\/)test_[A-Za-z0-9_]+\.py)$/.test(
        entry,
      )
    ) {
      return true;
    }
  }
  return false;
}

function isUnderExamples(absPath: string, trackRoot: string): boolean {
  const examplesRoot = resolvePath(trackRoot, 'examples');
  return absPath === examplesRoot || absPath.startsWith(examplesRoot + '/');
}

function handsOnVerificationCheck(
  section: string,
  fileAbs: string,
): { ok: true } | { ok: false; type: string; message: string } {
  const trackRoot = resolvePath(dirname(dirname(fileAbs)));
  const bankDir = dirname(fileAbs);
  const lines = section.split('\n');
  const verIdx = lines.findIndex((line) => /^\s*(?:[-*]\s*)?(?:\*\*)?Verification\b/i.test(line));
  if (verIdx === -1) {
    return {
      ok: false,
      type: 'missing-verification',
      message:
        'Hands-on question must include a Verification line referencing a runnable test or script under examples/',
    };
  }
  const verLines: string[] = [];
  for (let i = verIdx; i < lines.length; i++) {
    if (/^\s*[-*]\s*Ref\s*:/i.test(lines[i])) break;
    verLines.push(lines[i]);
  }
  const block = verLines.join('\n');

  type Ref = { abs: string; start: number; end: number; lineStart: number; lineEnd: number };
  const refs: Ref[] = [];
  const seenSpans = new Set<string>();
  const addRef = (rawTarget: string, start: number, end: number, fromLink: boolean) => {
    const key = `${start}:${end}`;
    if (seenSpans.has(key)) return;
    let target = rawTarget.trim();
    target = target.split('#')[0].replace(/[.,;:]+$/, '');
    if (!target || /^https?:/i.test(target)) return;
    if (!target.includes('examples/')) return;
    let resolved: string;
    if (fromLink) resolved = resolvePath(bankDir, target);
    else if (target.startsWith('.')) resolved = resolvePath(bankDir, target);
    else resolved = resolvePath(trackRoot, target);
    if (!isUnderExamples(resolved, trackRoot) || !existsSync(resolved)) return;
    let st;
    try {
      st = statSync(resolved);
    } catch {
      return;
    }
    if (st.isDirectory()) {
      if (!hasAnyTestFile(resolved)) return;
    }
    const lineStart = block.lastIndexOf('\n', start - 1) + 1;
    const nl = block.indexOf('\n', end);
    const lineEnd = nl === -1 ? block.length : nl;
    seenSpans.add(key);
    refs.push({ abs: resolved, start, end, lineStart, lineEnd });
  };

  for (const m of block.matchAll(/\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
    const target = m[1];
    if (!/^https?:/i.test(target) && target.includes('examples/')) {
      const tStart = (m.index ?? 0) + m[0].indexOf('(') + 1;
      addRef(target, tStart, tStart + target.length, true);
    }
  }
  for (const m of block.matchAll(/`([^`\n]+)`/g)) {
    const inner = m[1];
    const base = m.index ?? 0;
    for (const pm of inner.matchAll(/(?:\.\.?\/)?[A-Za-z0-9_./-]*examples\/[A-Za-z0-9_./-]+/g)) {
      const token = pm[0].replace(/[.,;:]+$/, '');
      if (!token.includes('examples/')) continue;
      const absStart = base + 1 + (pm.index ?? 0);
      addRef(token, absStart, absStart + pm[0].length, false);
    }
  }
  // Bare example path tokens in prose (for example a command `npm test -- examples/04-effects`).
  for (const m of block.matchAll(
    /(?:^|[\s("'])((?:\.\.?\/)?[A-Za-z0-9_./-]*examples\/[A-Za-z0-9_./-]+)/g,
  )) {
    const token = m[1];
    const offset = (m.index ?? 0) + m[0].lastIndexOf(token);
    addRef(token, offset, offset + token.length, false);
  }

  if (refs.length === 0) {
    return {
      ok: false,
      type: 'missing-verification',
      message:
        'Hands-on Verification reference must resolve exactly to a runnable test or script under examples/',
    };
  }

  const titleChecks: {
    filePath: string;
    title: string;
    line: number;
  }[] = [];
  for (const m of block.matchAll(/›\s*(?:`"([^"]+)"`|`([^`]+)`|"([^"]+)"|'([^']+)')/g)) {
    const title = normalizeTestTitle(m[1] ?? m[2] ?? m[3] ?? m[4] ?? '');
    if (!title) continue;
    const arrowPos = m.index ?? 0;
    const candidates = refs
      .filter((r) => r.lineStart === block.lastIndexOf('\n', arrowPos - 1) + 1 && r.end <= arrowPos)
      .sort((a, b) => b.end - a.end);
    if (candidates.length === 0) continue;
    const refAbs = candidates[0].abs;
    if (!/\.(?:tsx?|jsx?|mjs|cjs|py|scala)$/.test(refAbs)) continue;
    titleChecks.push({
      filePath: refAbs,
      title,
      line: verIdx + block.slice(0, arrowPos).split('\n').length,
    });
  }
  for (const check of titleChecks) {
    const titles = collectDeclaredTestTitles(check.filePath);
    if (!titles.has(check.title)) {
      return {
        ok: false,
        type: 'invalid-verification-title',
        message: `Hands-on Verification cites test title "${check.title}" which is not declared in ${relativePath(trackRoot, check.filePath)}`,
      };
    }
  }
  return { ok: true };
}

function countMockItemTableRows(sectionText: string): number {
  const lines = sectionText.split('\n');
  let best = 0;
  let i = 0;
  while (i < lines.length) {
    if (!lines[i].trim().startsWith('|')) {
      i += 1;
      continue;
    }
    const table: string[] = [];
    let j = i;
    while (j < lines.length && lines[j].trim().startsWith('|')) {
      table.push(lines[j]);
      j += 1;
    }
    i = j;
    if (table.length < 2) continue;
    const headerCells = splitTableRow(table[0]).map((cell) => cleanCell(cell).toLowerCase());
    if (isScoringKeyTableHeader(headerCells)) continue;
    let dataStart = 1;
    if (isSeparatorRow(splitTableRow(table[1]))) dataStart = 2;
    const questionCols = headerCells
      .map((cell, idx) => ({ cell, idx }))
      .filter(
        ({ cell }) =>
          /^(?:questions?|items?)$/.test(cell) ||
          (/\bquestions?\b/.test(cell) && !/question\s*id/.test(cell)),
      )
      .map(({ idx }) => idx);
    const tokens = new Set<string>();
    let verificationRows = 0;
    for (const row of table.slice(dataStart)) {
      const cells = splitTableRow(row).map((cell) => cleanCell(cell));
      if (
        cells.some(
          (cell) =>
            /examples\/[A-Za-z0-9_./-]+\.(?:test|itest|spec)\./.test(cell) ||
            /›\s*[`"']/.test(cell),
        )
      ) {
        verificationRows += 1;
      }
      for (const col of questionCols) {
        const cell = cells[col] ?? '';
        if (!cell) continue;
        const qids = [...cell.matchAll(/Q-[A-Za-z0-9-]+-\d+/g)].map((m) => m[0]);
        for (const qid of qids) tokens.add(qid);
        const withoutQids = cell.replace(/Q-[A-Za-z0-9-]+-\d+/g, ' ');
        const nums = [...withoutQids.matchAll(/\b\d{3,4}\b/g)].map((m) => m[0]);
        if (nums.length === 0) continue;
        const rest = withoutQids
          .replace(/\b\d{3,4}\b/g, '')
          .replace(/\b(?:or|and|to)\b/gi, '')
          .replace(/H\d+/gi, '')
          .replace(/[\s,;.()[\]–—/×-]/g, '');
        if (rest.length === 0) {
          for (const num of nums) tokens.add(num);
        }
      }
    }
    const tableBest = Math.max(verificationRows, tokens.size);
    if (tableBest > best) best = tableBest;
  }
  return best;
}

function countMockMarkedKeyRows(sectionText: string): number {
  const lines = sectionText.split('\n');
  let i = 0;
  while (i < lines.length) {
    if (!lines[i].trim().startsWith('|')) {
      i += 1;
      continue;
    }
    const table: string[] = [];
    let j = i;
    while (j < lines.length && lines[j].trim().startsWith('|')) {
      table.push(lines[j]);
      j += 1;
    }
    i = j;
    if (table.length < 2) continue;
    const headerCells = splitTableRow(table[0]).map((cell) => cleanCell(cell).toLowerCase());
    const inMockIdx = headerCells.findIndex((cell) => /in\s*mock/.test(cell));
    if (inMockIdx === -1) continue;
    let dataStart = 1;
    if (isSeparatorRow(splitTableRow(table[1]))) dataStart = 2;
    let rows = 0;
    for (const row of table.slice(dataStart)) {
      const cell = cleanCell(splitTableRow(row)[inMockIdx] ?? '').toLowerCase();
      if (/^(?:yes|true|1|✓|y)$/.test(cell)) rows += 1;
    }
    if (rows > 0) return rows;
  }
  return 0;
}

export function auditQuestionBanks(
  globPattern = '**/exams/*.md',
  options: { allowEmpty?: boolean } = {},
): {
  totalQuestions: number;
  filesScanned: number;
  issues: QuestionIssue[];
  prefixCounts: Record<string, number>;
} {
  const files = globSync(globPattern).filter(
    (f) => !f.endsWith('README.md') && !f.includes('node_modules'),
  );
  const issues: QuestionIssue[] = [];
  if (files.length === 0 && !options.allowEmpty) {
    issues.push({
      file: globPattern,
      line: 1,
      id: 'EMPTY',
      type: 'empty-input',
      message: `Question-bank glob '${globPattern}' matched zero files; pass --allow-empty to permit an empty run`,
    });
  }

  const headerRegex =
    /^### Q-([A-Za-z0-9-]+)-([0-9]{3,4})\s+·\s+([^·\n]+)\s+·\s+difficulty\s+([1-3])\s+·\s+(single|multi|scenario|ordering|hands-on)$/;

  const seenIds = new Map<string, string>(); // id -> file
  const prefixCounts: Record<string, number> = {};
  let totalQuestions = 0;

  for (const file of files.sort()) {
    const raw = readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
    const text = stripFencesKeepingLines(raw);
    const scanLines = text.split('\n');
    const fileAbs = resolvePath(file);
    const allowedHosts = allowedHostsForFile(fileAbs);
    const mockDomainTable = buildMockDomainTable(scanLines);
    const filePrefixes = new Set<string>();
    const filePrefixCounts = new Map<string, number>();
    const keyDomainsByQ = new Map<string, Set<string>>();
    const keyModulesByQ = new Map<string, Set<number>>();

    // Split file by Mock Exam section if present to isolate question bank from
    // free-form interview simulation scenarios (unless mock exam contains Q- items).
    const hasMockQ = /\n## .*(Mock Exam|Timed Mock)[\s\S]*?\n###+ Q-/i.test(text);
    const bankPart = hasMockQ
      ? text
      : text.split(/\n(?=## .*Mock Exam|## Timed Mock|## Part 2: Timed Mock)/i)[0];

    // Check for level-4 questions in bankPart.
    const bankLines = bankPart.split('\n');
    for (let i = 0; i < bankLines.length; i++) {
      const line = bankLines[i];
      if (line.startsWith('#### Q-')) {
        issues.push({
          file,
          line: i + 1,
          id: line.split('·')[0].replace('####', '').trim(),
          type: 'heading-level',
          message: `Question header uses '####' (H4) instead of '###' (H3): "${line}"`,
        });
      }
    }

    // Split bank into question sections.
    const sections = ('\n' + bankPart).split(/\n(?=###+ Q-)/);
    const trackKey = file.split('/').slice(0, 2).join('/');
    const lastNumByPrefix = new Map<string, number>();
    const questionMeta = new Map<
      string,
      { domain: string; difficulty: string; qType: string; answer: string; module: string }
    >();
    let headerSearchLine = 0;
    for (let sIdx = 1; sIdx < sections.length; sIdx++) {
      totalQuestions++;
      const sec = sections[sIdx];
      const secLines = sec.split('\n');
      const headerLine = secLines[0].trim();
      while (
        headerSearchLine < scanLines.length &&
        scanLines[headerSearchLine].trim() !== headerLine
      ) {
        headerSearchLine++;
      }
      const headerLineNo = headerSearchLine < scanLines.length ? headerSearchLine + 1 : 1;
      headerSearchLine++;
      const lineAt = (localIndex: number) => headerLineNo + localIndex;

      const match = headerLine.match(headerRegex);
      if (!match) {
        issues.push({
          file,
          line: headerLineNo,
          id: headerLine
            .split('·')[0]
            .replace(/^###+\s*/, '')
            .trim(),
          type: 'header-format',
          message: `Header does not strictly match '### Q-<EXAM>-<NNN> · <Domain> · difficulty <1-3> · <type>': "${headerLine}"`,
        });
        continue;
      }

      const [, prefix, numStr, domain, difficulty, qType] = match;
      const qId = `Q-${prefix}-${numStr}`;
      const num = parseInt(numStr, 10);
      const scopedId = `${trackKey}:${qId}`;

      const detailsMatch = /<details[^>]*>\s*<summary>Answer<\/summary>/i.exec(sec);
      const detailsStart = detailsMatch ? (detailsMatch.index ?? -1) : -1;
      let answerBody = '';
      if (detailsStart !== -1) {
        const bodyStart = detailsStart + (detailsMatch?.[0].length ?? 0);
        const endIdx = sec.indexOf('</details>', bodyStart);
        answerBody = sec.slice(bodyStart, endIdx === -1 ? sec.length : endIdx);
      }
      const answerMatch = answerBody.match(
        /^\s*\*\*([A-E](?:\s*(?:,|\/|&|\band\b|\bor\b)\s*[A-E])*)\.?\*\*/,
      );
      const refMatch = answerBody.match(/Ref:[^\n]*?modules\/(\d+)-/);
      questionMeta.set(qId, {
        domain: normalizeDomain(domain.trim()),
        difficulty,
        qType,
        answer: normalizeAnswer(answerMatch?.[1] ?? ''),
        module: refMatch ? `Module ${refMatch[1]}` : '',
      });

      // Sequential numbering check: 001, 002, ... with no gaps or out-of-order IDs.
      filePrefixes.add(`Q-${prefix}`);
      const prevNum = lastNumByPrefix.get(prefix);
      const expectedNum = prevNum === undefined ? 1 : prevNum + 1;
      if (num !== expectedNum) {
        if (prevNum !== undefined && num <= prevNum) {
          issues.push({
            file,
            line: headerLineNo,
            id: qId,
            type: 'out-of-order',
            message: `Question ID '${qId}' (${num}) is not strictly increasing after ${prevNum} in reading order`,
          });
        } else {
          issues.push({
            file,
            line: headerLineNo,
            id: qId,
            type: 'numbering-gap',
            message: `Question ID '${qId}' breaks the sequential numbering sequence: expected 'Q-${prefix}-${String(expectedNum).padStart(numStr.length, '0')}' next (no gaps allowed)`,
          });
        }
      }
      lastNumByPrefix.set(prefix, prevNum === undefined ? num : Math.max(prevNum, num));

      // Duplicate check (scoped per track so separate tracks can each hold interview.md).
      if (seenIds.has(scopedId)) {
        issues.push({
          file,
          line: headerLineNo,
          id: qId,
          type: 'duplicate-id',
          message: `Duplicate question ID '${qId}' also present in '${seenIds.get(scopedId)}'`,
        });
      } else {
        seenIds.set(scopedId, file);
      }

      prefixCounts[prefix] = (prefixCounts[prefix] || 0) + 1;
      filePrefixCounts.set(prefix, (filePrefixCounts.get(prefix) || 0) + 1);

      // Check summary/details tag.
      if (!/<details[^>]*>\s*<summary>Answer<\/summary>/i.test(sec)) {
        const sumMatch = sec.match(/<summary>(.*?)<\/summary>/);
        const tag = sumMatch ? sumMatch[1] : 'missing';
        issues.push({
          file,
          line: headerLineNo,
          id: qId,
          type: 'summary-tag',
          message: `Non-standard summary tag: expected '<details><summary>Answer</summary>', found '<summary>${tag}</summary>'`,
        });
      }

      // Check Ref line inside the answer body: module anchor must resolve, and the doc URL
      // must be https on a per-track official host (placeholder hosts are rejected).
      const refLine = answerBody.match(/^-\s*Ref:\s*(.*)$/m);
      const refValue = refLine?.[1]?.trim() ?? '';
      const refLinks = [...refValue.matchAll(/\[([^\]]+)\]\(([^)]+)\)/g)].map((m) => m[2]);
      let hasAnchoredModuleLink = false;
      for (const rawTarget of refLinks) {
        const target = rawTarget.trim();
        const moduleMatch = target.match(/^(.*\/modules\/\d+-[^)#]+\.md)#([a-z0-9][a-z0-9_-]*)$/i);
        if (!moduleMatch) continue;
        const targetFile = resolvePath(dirname(fileAbs), moduleMatch[1]);
        if (!existsSync(targetFile)) {
          issues.push({
            file,
            line: headerLineNo,
            id: qId,
            type: 'broken-ref-anchor',
            message: `Ref module link target does not exist: ${moduleMatch[1]}`,
          });
          continue;
        }
        const anchors = headingAnchors(readFileSync(targetFile, 'utf8'));
        if (!anchors.has(moduleMatch[2])) {
          issues.push({
            file,
            line: headerLineNo,
            id: qId,
            type: 'broken-ref-anchor',
            message: `Ref module anchor #${moduleMatch[2]} does not exist in ${moduleMatch[1]}`,
          });
          continue;
        }
        hasAnchoredModuleLink = true;
      }
      let hasDocUrl = false;
      const urls = [...refValue.matchAll(/https?:\/\/[^\s,)]+/g)].map((m) =>
        m[0].replace(/[.;]+$/, ''),
      );
      for (const url of urls) {
        if (!/^https:\/\//i.test(url)) {
          issues.push({
            file,
            line: headerLineNo,
            id: qId,
            type: 'invalid-ref-url',
            message: `Ref documentation URL must use https://: ${url}`,
          });
          continue;
        }
        let host = '';
        try {
          host = new URL(url).hostname.toLowerCase();
        } catch {
          host = '';
        }
        if (!host || PLACEHOLDER_HOSTS.has(host)) {
          issues.push({
            file,
            line: headerLineNo,
            id: qId,
            type: 'invalid-ref-url',
            message: `Ref documentation URL uses a placeholder or invalid host: ${url}`,
          });
          continue;
        }
        if (!allowedHosts.has(host)) {
          issues.push({
            file,
            line: headerLineNo,
            id: qId,
            type: 'invalid-ref-url',
            message: `Ref documentation URL host '${host}' is not in the official documentation allowlist for this track: ${url}`,
          });
          continue;
        }
        hasDocUrl = true;
      }
      if (!refLine || !hasAnchoredModuleLink || !hasDocUrl) {
        issues.push({
          file,
          line: headerLineNo,
          id: qId,
          type: 'missing-ref',
          message: `Ref must include both a module link with an exact #anchor and an official https:// documentation URL: "${refValue.slice(0, 120)}"`,
        });
      }

      // Answer cardinality vs question type.
      const answerLetters = (answerMatch?.[1] ?? '').split(/[^A-E]+/).filter(Boolean);
      if (answerMatch) {
        if (qType === 'multi') {
          if (answerLetters.length < 2) {
            issues.push({
              file,
              line: headerLineNo,
              id: qId,
              type: 'answer-cardinality',
              message: `Multi-select question must have at least two answer letters, found '${answerMatch[1]}'`,
            });
          }
        } else if (
          (qType === 'single' ||
            qType === 'scenario' ||
            qType === 'ordering' ||
            qType === 'hands-on') &&
          answerLetters.length !== 1
        ) {
          issues.push({
            file,
            line: headerLineNo,
            id: qId,
            type: 'answer-cardinality',
            message: `Question type '${qType}' must have exactly one answer letter, found '${answerMatch[1]}'`,
          });
        }
      }

      // Option spacing: no blank line between consecutive option bullets.
      const optionLineIndexes: number[] = [];
      const optionLetters: string[] = [];
      for (let i = 0; i < secLines.length; i++) {
        const lm = secLines[i].match(/^[ \t]*- ([A-E])\)/);
        if (lm) {
          optionLineIndexes.push(i);
          optionLetters.push(lm[1]);
          const dup = secLines[i].match(/^[ \t]*- ([A-E])\)\s*\1\)/i);
          if (dup) {
            issues.push({
              file,
              line: lineAt(i),
              id: qId,
              type: 'duplicate-option-marker',
              message: `Option line repeats its letter marker: "${secLines[i].trim().slice(0, 60)}"`,
            });
          }
        }
      }
      const duplicateOptionLetters = [
        ...new Set(optionLetters.filter((letter, idx) => optionLetters.indexOf(letter) !== idx)),
      ];
      if (duplicateOptionLetters.length > 0) {
        issues.push({
          file,
          line: headerLineNo,
          id: qId,
          type: 'duplicate-option-letter',
          message: `Option letters must be unique; duplicated option letter(s): ${duplicateOptionLetters.join(', ')}`,
        });
      }
      if (optionLetters.length > 0) {
        const expectedLetters = optionLetters.map((_, idx) => String.fromCharCode(65 + idx));
        if (optionLetters.some((letter, idx) => letter !== expectedLetters[idx])) {
          issues.push({
            file,
            line: headerLineNo,
            id: qId,
            type: 'option-sequence',
            message: `Option letters must be consecutive from A; found ${optionLetters.join(', ')}`,
          });
        }
      }
      for (let k = 1; k < optionLineIndexes.length; k++) {
        const a = optionLineIndexes[k - 1];
        const b = optionLineIndexes[k];
        const between = secLines.slice(a + 1, b);
        if (between.length > 0 && between.every((l) => l.trim() === '')) {
          issues.push({
            file,
            line: lineAt(b),
            id: qId,
            type: 'option-spacing',
            message: `Blank line between option ${optionLetters[k - 1]} and option ${optionLetters[k]}`,
          });
        }
      }
      if (answerMatch && optionLetters.length > 0) {
        const unknownAnswers = answerLetters.filter((letter) => !optionLetters.includes(letter));
        if (unknownAnswers.length > 0) {
          issues.push({
            file,
            line: headerLineNo,
            id: qId,
            type: 'answer-option-mismatch',
            message: `Answer letter(s) ${unknownAnswers.join(', ')} do not exist among options ${optionLetters.join(', ')}`,
          });
        }
      }

      // Check per-distractor Why not lines inside the answer body.
      if (
        (qType === 'single' || qType === 'scenario' || qType === 'multi' || qType === 'hands-on') &&
        optionLetters.length > 0
      ) {
        const whyNotLetters = new Set<string>();
        for (const wm of answerBody.matchAll(
          /^-\s*Why not\s+([A-E](?:\s*(?:,|\/|&|\band\b|\bor\b)\s*[A-E])*)\s*:/gim,
        )) {
          for (const letter of wm[1].split(/[^A-E]+/)) {
            if (letter) whyNotLetters.add(letter);
          }
        }
        const wrongLetters = optionLetters.filter((l) => !answerLetters.includes(l));
        const missing = wrongLetters.filter((l) => !whyNotLetters.has(l));
        if (missing.length > 0) {
          issues.push({
            file,
            line: headerLineNo,
            id: qId,
            type: 'missing-distractors',
            message: `Missing '- Why not <X>:' rationale for option(s) ${missing.join(', ')}`,
          });
        }
        const strayWhyNot = [...whyNotLetters].filter((letter) => !optionLetters.includes(letter));
        if (strayWhyNot.length > 0) {
          issues.push({
            file,
            line: headerLineNo,
            id: qId,
            type: 'why-not-option-mismatch',
            message: `Why-not rationale names option letter(s) that do not exist: ${strayWhyNot.join(', ')}`,
          });
        }
      }

      // Hands-on tasks must name a runnable verification script or test in examples/.
      if (qType === 'hands-on') {
        const verification = handsOnVerificationCheck(sec, fileAbs);
        if (!verification.ok) {
          issues.push({
            file,
            line: headerLineNo,
            id: qId,
            type: verification.type,
            message: verification.message,
          });
        }
      }
    }

    const mockInfo = collectMockSections(scanLines);

    // Collect Scoring Key sections by heading level, ignoring fenced headings.
    const headingStack: { level: number; text: string }[] = [];
    const keySections: {
      heading: string;
      baseLine: number;
      lines: string[];
      mockContext: boolean;
    }[] = [];
    for (let i = 0; i < scanLines.length; i++) {
      const hm = scanLines[i].match(/^(#{1,6})\s+(.*?)\s*$/);
      if (!hm) continue;
      const level = hm[1].length;
      const headingText = hm[2];
      while (headingStack.length > 0 && headingStack[headingStack.length - 1].level >= level) {
        headingStack.pop();
      }
      const ancestorMock = headingStack.some((h) => /mock|timed/i.test(h.text));
      headingStack.push({ level, text: headingText });
      if (!/scoring key/i.test(headingText)) continue;
      let end = scanLines.length;
      for (let j = i + 1; j < scanLines.length; j++) {
        const nhm = scanLines[j].match(/^(#{1,6})\s+/);
        if (nhm && nhm[1].length <= level) {
          end = j;
          break;
        }
      }
      keySections.push({
        heading: headingText,
        baseLine: i + 2,
        lines: scanLines.slice(i + 1, end),
        mockContext: ancestorMock || /mock|timed/i.test(headingText),
      });
    }
    for (const mockSection of mockInfo.sections) {
      const lines = scanLines.slice(mockSection.startLine, mockSection.endLine);
      if (!hasScoringKeyTable(lines)) continue;
      keySections.push({
        heading: mockSection.heading,
        baseLine: mockSection.startLine + 1,
        lines,
        mockContext: true,
      });
    }

    const keyRowCounts = new Map<string, number>();
    const seenTableLines = new Set<number>();
    let completeKeyTableFound = false;
    const mockKeyTables: {
      globalLine: number;
      endLine: number;
      qids: Set<string>;
      rows: number;
    }[] = [];
    const totalQ = questionMeta.size;

    for (const section of keySections) {
      const lines = section.lines;
      const abbreviationMap = new Map<string, string>();
      for (const line of lines) {
        if (line.trim().startsWith('|')) continue;
        for (const am of line.matchAll(/\*\*([A-Za-z0-9]+)\*\*\s*=\s*([^,;\n]+)/g)) {
          const expansion = am[2].split(/\.\s+/)[0].replace(/\.\s*$/, '');
          abbreviationMap.set(am[1].toLowerCase(), normalizeDomain(expansion));
        }
      }
      for (let i = 0; i < lines.length; i++) {
        if (!lines[i].trim().startsWith('|')) continue;
        const tableStartGlobal = section.baseLine + i;
        if (seenTableLines.has(tableStartGlobal)) continue;
        // Collect contiguous table lines.
        const tableLines: { text: string; globalLine: number }[] = [];
        let r = i;
        while (r < lines.length && lines[r].trim().startsWith('|')) {
          tableLines.push({ text: lines[r], globalLine: section.baseLine + r });
          r++;
        }
        seenTableLines.add(tableStartGlobal);
        i = r - 1;
        if (tableLines.length < 2) continue;
        const headerCells = splitTableRow(tableLines[0].text).map((c) =>
          cleanCell(c).toLowerCase(),
        );
        const { idIdx, domIdx, typeIdx, diffIdx, ansIdx, modIdx } = scoringKeyColumns(headerCells);
        if (idIdx === -1 || (domIdx === -1 && typeIdx === -1 && diffIdx === -1 && ansIdx === -1)) {
          continue;
        }

        let dataStart = 1;
        const secondCells = splitTableRow(tableLines[1].text);
        if (isSeparatorRow(secondCells)) dataStart = 2;

        const dataRows = tableLines.slice(dataStart);
        let processedRows = 0;
        const tableQuestionIds = new Set<string>();
        const tableSeenIds = new Set<string>();
        let usedDomainShorthand = false;
        for (const row of dataRows) {
          const cells = splitTableRow(row.text).map((c) => cleanCell(c));
          const rawIdCell = cells[idIdx] ?? '';
          const qId = cleanQuestionId(cells[idIdx] ?? '');
          if (!qId) continue;
          if (!qId.startsWith('Q-')) {
            issues.push({
              file,
              line: row.globalLine,
              id: qId || rawIdCell,
              type: 'scoring-key',
              message: `Scoring key row has unparseable question ID cell: '${rawIdCell}'`,
            });
            continue;
          }
          processedRows++;
          tableQuestionIds.add(qId);
          const meta = questionMeta.get(qId);
          if (!meta) {
            issues.push({
              file,
              line: row.globalLine,
              id: qId,
              type: 'scoring-key',
              message: `Scoring key row references '${qId}' which is not a question in this file`,
            });
            continue;
          }
          let keyDomainCell = domIdx !== -1 ? normalizeDomain(cells[domIdx] ?? '') : meta.domain;
          if (abbreviationMap.has(keyDomainCell.toLowerCase())) {
            keyDomainCell = abbreviationMap.get(keyDomainCell.toLowerCase()) ?? keyDomainCell;
          }
          if (keyDomainCell && !/^domain\s+\d+$/i.test(keyDomainCell)) {
            if (!keyDomainsByQ.has(qId)) keyDomainsByQ.set(qId, new Set());
            keyDomainsByQ.get(qId)!.add(keyDomainCell);
          }
          if (modIdx !== -1) {
            const modCell = (cells[modIdx] ?? '').trim();
            const linkedModule = modCell.match(/modules\/(\d+)-/);
            const rowNum = linkedModule?.[1] ?? modCell.match(/^Module\s+0*(\d+)$/i)?.[1];
            if (rowNum) {
              if (!keyModulesByQ.has(qId)) keyModulesByQ.set(qId, new Set());
              keyModulesByQ.get(qId)!.add(Number(rowNum));
            }
          } else if (meta.module) {
            const metaNum = meta.module.match(/(\d+)/)?.[1];
            if (metaNum) {
              if (!keyModulesByQ.has(qId)) keyModulesByQ.set(qId, new Set());
              keyModulesByQ.get(qId)!.add(Number(metaNum));
            }
          }
          const priorCount = keyRowCounts.get(qId) ?? 0;
          keyRowCounts.set(qId, priorCount + 1);
          const duplicateInTable = tableSeenIds.has(qId);
          tableSeenIds.add(qId);
          if (duplicateInTable || (priorCount > 0 && !section.mockContext)) {
            issues.push({
              file,
              line: row.globalLine,
              id: qId,
              type: 'scoring-key',
              message: `Scoring key duplicates row for '${qId}'`,
            });
          }
          const mismatches: string[] = [];
          let domCell = normalizeDomain(cells[domIdx] ?? '');
          if (abbreviationMap.has(domCell.toLowerCase())) {
            domCell = abbreviationMap.get(domCell.toLowerCase()) ?? domCell;
          }
          if (domIdx !== -1) {
            const shorthand = domCell.match(/^domain\s+(\d+)$/i);
            if (!domCell) mismatches.push('domain cell is empty');
            else if (shorthand) {
              usedDomainShorthand = true;
              const listedDomain = mockDomainTable.get(qId);
              if (listedDomain === undefined) {
                mismatches.push(
                  `mock domain shorthand '${domCell}' cannot be verified: ${qId} is not listed in a mock domain table`,
                );
              } else if (listedDomain !== Number(shorthand[1])) {
                mismatches.push(
                  `mock domain '${domCell}' disagrees with the mock domain table entry Domain ${listedDomain} for ${qId}`,
                );
              }
            } else if (domCell.toLowerCase() !== meta.domain.toLowerCase()) {
              mismatches.push(`domain ${domCell} != ${meta.domain}`);
            }
          }
          if (typeIdx !== -1 && normalizeType(cells[typeIdx] ?? '') !== normalizeType(meta.qType)) {
            mismatches.push(`type ${cells[typeIdx]} != ${meta.qType}`);
          }
          if (diffIdx !== -1 && (cells[diffIdx] ?? '') !== meta.difficulty) {
            mismatches.push(`difficulty ${cells[diffIdx]} != ${meta.difficulty}`);
          }
          if (ansIdx !== -1) {
            const ansCell = normalizeAnswer(cells[ansIdx] ?? '');
            if (!ansCell) mismatches.push('answer cell is empty');
            else if (!meta.answer)
              mismatches.push(`question answer is missing; key says ${ansCell}`);
            else if (ansCell !== meta.answer) {
              mismatches.push(`answer ${cells[ansIdx]} != ${meta.answer}`);
            }
          }
          if (modIdx !== -1) {
            const modCell = (cells[modIdx] ?? '').trim();
            const linkedModule = modCell.match(/modules\/(\d+)-/);
            const rowNum = linkedModule?.[1] ?? modCell.match(/^Module\s+0*(\d+)$/i)?.[1];
            if (!rowNum) {
              mismatches.push(`target module cell missing or unparseable: '${modCell}'`);
            } else if (meta.module) {
              const metaNum = meta.module.match(/(\d+)/)?.[1];
              if (metaNum && Number(rowNum) !== Number(metaNum)) {
                mismatches.push(`module ${modCell} != ${meta.module}`);
              }
            }
          }
          if (mismatches.length > 0) {
            issues.push({
              file,
              line: row.globalLine,
              id: qId,
              type: 'scoring-key',
              message: `Scoring key disagrees with question header/answer: ${mismatches.join('; ')}`,
            });
          }
        }
        if (section.mockContext) {
          mockKeyTables.push({
            globalLine: tableLines[0].globalLine,
            endLine: tableLines[tableLines.length - 1].globalLine,
            qids: new Set(tableQuestionIds),
            rows: processedRows,
          });
        }
        if (usedDomainShorthand) {
          const missingShorthand = [...mockDomainTable.keys()].filter(
            (id) => !tableQuestionIds.has(id),
          );
          if (missingShorthand.length > 0) {
            issues.push({
              file,
              line: tableLines[0].globalLine,
              id: missingShorthand[0] ?? '',
              type: 'scoring-key',
              message: `Mock scoring key with Domain N shorthand is missing ${missingShorthand.length} question(s) listed in the mock domain table: ${missingShorthand.slice(0, 8).join(', ')}`,
            });
          }
        }
        const isMockSubset = section.mockContext && processedRows < totalQ;
        const missingFromTable =
          processedRows >= totalQ
            ? []
            : [...questionMeta.keys()].filter((id) => !tableQuestionIds.has(id));
        if (missingFromTable.length === 0) {
          completeKeyTableFound = true;
        } else if (!isMockSubset && !section.mockContext) {
          issues.push({
            file,
            line: tableLines[0].globalLine,
            id: missingFromTable[0] ?? '',
            type: 'scoring-key',
            message: `Non-mock scoring key table is incomplete; missing ${missingFromTable.length} question(s): ${missingFromTable.slice(0, 8).join(', ')}${missingFromTable.length > 8 ? ', …' : ''}`,
          });
        }
      }
    }

    if (!completeKeyTableFound) {
      for (const qId of questionMeta.keys()) {
        const count = keyRowCounts.get(qId) ?? 0;
        if (count === 0) {
          issues.push({
            file,
            line: 1,
            id: qId,
            type: 'scoring-key',
            message: `Question '${qId}' is missing from the scoring key`,
          });
        }
      }
    }

    const totalQBank = questionMeta.size;
    const relFileKey = relativePath(REPO_ROOT, fileAbs).replaceAll('\\', '/');
    const supplementaryInterview = relFileKey === 'technologies/kubernetes/exams/interview.md';
    if (totalQBank > 0 && !supplementaryInterview) {
      if (totalQBank < 60) {
        issues.push({
          file,
          line: 1,
          id: `Q-${[...filePrefixes][0] ?? 'UNKNOWN'}-000`,
          type: 'coverage-count',
          message: `Question bank has ${totalQBank} question(s); at least 60 questions per certification are required`,
        });
      }
      if (filePrefixes.size > 1) {
        for (const prefixToken of filePrefixes) {
          const prefix = prefixToken.replace(/^Q-/, '');
          const count = filePrefixCounts.get(prefix) ?? 0;
          if (count < 60) {
            issues.push({
              file,
              line: 1,
              id: `${prefixToken}-000`,
              type: 'coverage-count',
              message: `Certification prefix '${prefixToken}' has ${count} question(s); at least 60 questions per certification are required`,
            });
          }
        }
      }
      if (mockInfo.headings.length === 0) {
        issues.push({
          file,
          line: 1,
          id: 'MOCK',
          type: 'mock-exam',
          message:
            'Certification bank must contain at least one full Mock Exam section (H2) with a scoring key and declared count/time',
        });
      } else {
        let totalMockEvidence = 0;
        for (const section of mockInfo.sections) {
          const declared = parseDeclaredMockCount(section.text);
          const refs = collectMockQuestionRefs(section.text, questionMeta);
          const ownTables = mockKeyTables.filter(
            (table) => table.globalLine >= section.startLine && table.globalLine <= section.endLine,
          );
          const ownQids = new Set<string>();
          for (const table of ownTables) {
            for (const qId of table.qids) ownQids.add(qId);
          }
          for (const qId of refs) {
            if (!questionMeta.has(qId)) {
              issues.push({
                file,
                line: section.startLine,
                id: qId,
                type: 'mock-exam',
                message: `Mock Exam section references question '${qId}' which is not in this bank file`,
              });
              continue;
            }
            if ((keyRowCounts.get(qId) ?? 0) === 0) {
              issues.push({
                file,
                line: section.startLine,
                id: qId,
                type: 'mock-exam',
                message: `Mock Exam section references '${qId}' but no scoring key row for it exists`,
              });
            }
          }
          let evidence: number;
          if (ownTables.length > 0) {
            evidence = ownQids.size;
          } else {
            const itemHeadings =
              section.text.match(
                /^#{3,4}\s+(?:Q-|M-\d+|Problem\s+\d+|Scenario\s+\d+|Loop\s+[A-Z0-9])/gm,
              )?.length ?? 0;
            const itemTables = countMockItemTableRows(section.text);
            const markedKeyRows = countMockMarkedKeyRows(section.text);
            evidence = Math.max(itemHeadings, itemTables, markedKeyRows, refs.size);
          }
          if (evidence > totalMockEvidence) totalMockEvidence = evidence;
          if (declared !== null && evidence < declared) {
            issues.push({
              file,
              line: section.startLine,
              id: 'MOCK',
              type: 'mock-exam',
              message: `Mock Exam section '${section.heading.slice(0, 70)}' declares ${declared} question(s) but its own scoring key covers only ${evidence}; reconcile the declared count with an actual mock scoring key and item list`,
            });
          } else if (declared === null && evidence === 0) {
            issues.push({
              file,
              line: section.startLine,
              id: 'MOCK',
              type: 'mock-exam',
              message: `Mock Exam section '${section.heading.slice(0, 70)}' has neither a mock scoring key nor referenced keyed questions`,
            });
          }
        }
        const hasTime =
          /\b\d+\s*(?:-?\s*(?:minutes?|mins?)\b|-minute\b)|\b\d+\s*(?:minute|min)\b|\b(?:time limit|allowed time|duration|time allowed|allowed)\b[^\n]{0,80}(?:\d+|not published|unverified|practice timer)|\b(?:minutes?|min)\b[^\n]{0,30}\b\d+/i.test(
            mockInfo.text,
          );
        const hasCount = parseDeclaredMockCount(mockInfo.text) !== null;
        const hasScoring =
          /scor(?:e|ing)\s+key|answer\s+key|grading|rubric|scoring|points|passing\s+(?:score|threshold)|pass\s+mark/i.test(
            mockInfo.text,
          );
        if (!hasTime || !hasCount || !hasScoring || totalMockEvidence === 0) {
          issues.push({
            file,
            line: 1,
            id: 'MOCK',
            type: 'mock-exam',
            message: `Mock Exam section must declare its time limit, question count, and an actual scoring/grading key table or referenced scored items (time=${hasTime}, count=${hasCount}, scoring=${hasScoring}, evidence=${totalMockEvidence})`,
          });
        }
      }

      const readmePath = resolvePath(dirname(fileAbs), 'README.md');
      if (!existsSync(readmePath)) {
        issues.push({
          file,
          line: 1,
          id: 'DOMAIN',
          type: 'domain-coverage',
          message: 'exams/README.md is missing; per-domain coverage cannot be verified',
        });
      } else {
        const matrices = parseMatrixSections(readFileSync(readmePath, 'utf8'));
        const selected = selectMatrixSections(matrices, basename(file), filePrefixes, fileAbs);
        const matrixRows = parseMatrixRows(selected);
        if (matrixRows.length === 0) {
          issues.push({
            file,
            line: 1,
            id: 'DOMAIN',
            type: 'domain-coverage',
            message:
              'exams/README.md has no parseable coverage-matrix rows for this bank; per-domain coverage cannot be verified',
          });
        }
        for (const row of matrixRows) {
          const rt = labelTokens(row.label);
          const firstNorm = normLabel(row.cells[0] ?? '');
          const qids = new Set<string>();
          for (const qId of questionMeta.keys()) {
            const modules = keyModulesByQ.get(qId) ?? new Set<number>();
            if (row.modules.size > 0 && [...modules].some((m) => row.modules.has(m))) {
              qids.add(qId);
              continue;
            }
            let matched = false;
            const domains = keyDomainsByQ.get(qId) ?? new Set([questionMeta.get(qId)!.domain]);
            for (const domainCell of domains) {
              const dn = normLabel(domainCell);
              const codeMatch = dn.match(/^(?:domain|section)\s+(.+)$/);
              if (codeMatch) {
                const codeCompact = compactAlnum(codeMatch[1]);
                if (codeCompact && compactAlnum(firstNorm).startsWith(codeCompact)) {
                  matched = true;
                  break;
                }
              }
              const dt = labelTokens(domainCell);
              if (dt.size > 0 && rt.size > 0) {
                const dtSubsetRt = [...dt].every((token) => rt.has(token));
                const rtSubsetDt = [...rt].every((token) => dt.has(token));
                if (dtSubsetRt || rtSubsetDt) {
                  matched = true;
                  break;
                }
              }
              if (dn && (dn === normLabel(row.label) || normLabel(row.label).includes(dn))) {
                matched = true;
                break;
              }
            }
            if (matched) {
              qids.add(qId);
              continue;
            }
            for (const cell of row.cells) {
              for (const m of cell.matchAll(
                /([A-Z]{1,4})-(\d{1,4})(?:\s*\.\.\s*-?(?:[A-Z]{1,4}-)?(\d{1,4}))?/g,
              )) {
                const series = m[1];
                const start = Number(m[2]);
                const end = m[3] ? Number(m[3]) : start;
                if (end < start) continue;
                const qm = qId.match(/^Q-[A-Za-z0-9-]+-([A-Za-z0-9]+)-(\d+)$/);
                if (qm && qm[1] === series && Number(qm[2]) >= start && Number(qm[2]) <= end) {
                  qids.add(qId);
                  break;
                }
              }
            }
          }
          if (qids.size < 5) {
            issues.push({
              file,
              line: 1,
              id: 'DOMAIN',
              type: 'domain-coverage',
              message: `Coverage matrix row '${row.label.replace(/<br[^>]*>/gi, ' ').slice(0, 90)}' maps only ${qids.size} question(s); at least 5 per domain are required`,
            });
          }
        }
      }
    }
  }

  return {
    totalQuestions,
    filesScanned: files.length,
    issues,
    prefixCounts,
  };
}

const isMain =
  process.argv[1] !== undefined && fileURLToPath(import.meta.url) === resolvePath(process.argv[1]);

if (isMain) {
  const cliArgs = process.argv.slice(2);
  const allowEmpty = cliArgs.includes('--allow-empty');
  const positional = cliArgs.filter((arg) => arg !== '--allow-empty');
  const targetPattern = positional[0] || '**/exams/*.md';
  const result = auditQuestionBanks(targetPattern, { allowEmpty });
  console.log(`Audited ${result.totalQuestions} questions across ${result.filesScanned} files.`);
  console.log(`Detected ${result.issues.length} schema issues.\n`);

  if (result.issues.length > 0) {
    const byType: Record<string, QuestionIssue[]> = {};
    for (const issue of result.issues) {
      byType[issue.type] = byType[issue.type] || [];
      byType[issue.type].push(issue);
    }

    for (const [type, list] of Object.entries(byType)) {
      console.log(`=== ${type.toUpperCase()} (${list.length} occurrences) ===`);
      for (const item of list.slice(0, 10)) {
        console.log(`  [${item.id}] ${item.file}:${item.line}: ${item.message}`);
      }
      if (list.length > 10) {
        console.log(`  ... and ${list.length - 10} more`);
      }
      console.log();
    }
    process.exit(1);
  } else {
    console.log('All question banks strictly conform to AGENTS.md schema!');
    process.exit(0);
  }
}
