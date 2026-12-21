#!/usr/bin/env node
// Checks every relative Markdown link and #anchor in .md files under the given roots.
// Anchors use GitHub's heading-slug algorithm (github-slugger): lower-case, strip punctuation
// except '-' and '_', spaces to '-', duplicate headings get -1, -2, ... suffixes.
// Links into tracks listed in PENDING (planned but not yet written) are reported as warnings.
// Exit code 1 if any link is broken.
import { readdir, readFile, stat } from 'node:fs/promises';
import { join, dirname, relative, normalize, resolve } from 'node:path';

const SKIP = new Set([
  'node_modules',
  '.git',
  'styled-system',
  'dist',
  'build',
  '.mise',
  '.venv',
  '.pytest_cache',
  '.mypy_cache',
  '.ruff_cache',
  'research',
  'briefs',
]);
const PENDING = (process.env.LINK_CHECK_PENDING ?? '').split(',').filter(Boolean);

async function* walk(dir) {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    if (SKIP.has(e.name)) continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) yield* walk(p);
    else if (e.name.endsWith('.md')) yield p;
  }
}

export function slug(text) {
  return text
    .replace(/<[^>]+>/g, '')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, '')
    .replace(/ /g, '-');
}

const anchorCache = new Map();
async function anchors(file) {
  if (anchorCache.has(file)) return anchorCache.get(file);
  const set = new Set();
  const seen = new Map();
  let fence = null;
  for (const line of (await readFile(file, 'utf8')).split('\n')) {
    const f = line.match(/^\s*(`{3,}|~{3,})/);
    if (f) {
      if (!fence) fence = f[1];
      else if (line.trim().startsWith(fence)) fence = null;
      continue;
    }
    if (fence) continue;
    const h = line.match(/^#{1,6}\s+(.*?)\s*#*\s*$/);
    if (h) {
      // Strip emphasis markers only outside inline code: GitHub keeps underscores inside `code`.
      const text = h[1]
        .split(/(`[^`]*`)/)
        .map((part) =>
          part.startsWith('`')
            ? part.slice(1, -1)
            : part.replace(/\*\*|__/g, '').replace(/(^|\s)[*_]|[*_](\s|$)/g, '$1$2'),
        )
        .join('');
      const base = slug(text);
      const n = seen.get(base) ?? 0;
      seen.set(base, n + 1);
      set.add(n === 0 ? base : `${base}-${n}`);
    }
    for (const m of line.matchAll(/<a\s+(?:name|id)=["']([^"']+)["']/g)) set.add(m[1]);
  }
  anchorCache.set(file, set);
  return set;
}

async function exists(p) {
  try {
    return await stat(p);
  } catch {
    return null;
  }
}

const roots = process.argv.slice(2);
if (roots.length === 0) roots.push('.');
const cwd = process.cwd();
let total = 0,
  broken = 0,
  pending = 0;
for (const root of roots) {
  for await (const file of walk(root)) {
    // Blank out fenced code and inline code but keep line breaks, so reported line numbers stay accurate.
    const blank = (s) => s.replace(/[^\n]/g, ' ');
    const fenceBlanked = (await readFile(file, 'utf8')).replace(
      /^([ \t]*)(`{3,}|~{3,})[^\n]*\n[\s\S]*?^\1\2[ \t]*$/gm,
      blank,
    );
    const blankInlineCode = (s) => {
      let out = '';
      let i = 0;
      while (i < s.length) {
        if (s[i] !== '`') {
          out += s[i];
          i += 1;
          continue;
        }
        let run = 0;
        while (s[i + run] === '`') run += 1;
        let j = i + run;
        let found = -1;
        while (j < s.length) {
          if (s[j] === '`') {
            let r = 0;
            while (s[j + r] === '`') r += 1;
            if (r === run) {
              found = j;
              break;
            }
            j += r;
          } else {
            j += 1;
          }
        }
        if (found !== -1) {
          out += blank(s.slice(i, found + run));
          i = found + run;
        } else {
          out += s.slice(i, i + run);
          i += run;
        }
      }
      return out;
    };
    const text = blankInlineCode(fenceBlanked);
    const textLines = text.split('\n');
    for (let li = 0; li < textLines.length; li++) {
      if (/\]\([^)\n]*\]\(/.test(textLines[li])) {
        broken++;
        console.log(
          `BROKEN ${relative(cwd, file)}:${li + 1} -> nested Markdown link (a link destination contains another link start)`,
        );
      }
    }
    // Reject nested links in the label position too: [ [inner](url) ](url).
    for (const m of text.matchAll(/\]\(/g)) {
      const closeIdx = m.index ?? 0;
      let i = closeIdx - 1;
      let depth = 0;
      let openIdx = -1;
      while (i >= 0) {
        const ch = text[i];
        if (ch === ']') depth += 1;
        else if (ch === '[') {
          if (depth === 0) {
            openIdx = i;
            break;
          }
          depth -= 1;
        } else if (ch === '\n' && depth === 0) {
          // Let the multiline-destination detector report links whose destination crosses lines.
        }
        i -= 1;
      }
      if (openIdx !== -1) {
        const label = text.slice(openIdx + 1, closeIdx);
        if (/\]\(/.test(label)) {
          broken++;
          const line = text.slice(0, openIdx).split('\n').length;
          console.log(
            `BROKEN ${relative(cwd, file)}:${line} -> nested Markdown link (a link label contains another link)`,
          );
        }
      }
    }
    // A link destination must stay on one line; reject multiline destinations instead of silently skipping them.
    for (const m of text.matchAll(/\]\([^\n)]*\n/g)) {
      broken++;
      const line = text.slice(0, m.index).split('\n').length;
      console.log(
        `BROKEN ${relative(cwd, file)}:${line} -> multiline Markdown link destination (keep destination on one line)`,
      );
    }
    // Reference-style links: reject labels that embed an inline link, and validate
    // reference definitions (including multiline definitions) like inline links.
    for (const m of text.matchAll(/\[[^\n\]]*\]\([^)\n]*\)\]\[/g)) {
      broken++;
      const line = text.slice(0, m.index).split('\n').length;
      console.log(
        `BROKEN ${relative(cwd, file)}:${line} -> nested Markdown reference link (label contains an inline link)`,
      );
    }
    for (let li = 0; li < textLines.length; li++) {
      const dm = textLines[li].match(/^ {0,3}\[([^\]\n]+)\]:\s*(.*)$/);
      if (!dm) continue;
      let rest = dm[2].trim();
      let dest = '';
      if (rest.startsWith('<')) {
        const close = rest.indexOf('>');
        if (close > 0) dest = rest.slice(1, close);
      } else if (rest && !/^["'(]/.test(rest)) {
        dest = rest.split(/\s+/)[0];
      }
      if (!dest) {
        let nj = li + 1;
        while (nj < textLines.length && textLines[nj].trim() === '') nj += 1;
        if (nj < textLines.length) {
          const next = textLines[nj].trim();
          if (next && !next.startsWith('[') && !/^#{1,6}\s/.test(next)) {
            dest = next.startsWith('<') ? next.slice(1, next.indexOf('>')) : next.split(/\s+/)[0];
          }
        }
      }
      if (!dest) continue;
      if (/^[a-z][a-z0-9+.-]*:/i.test(dest) || dest.startsWith('//')) continue;
      total++;
      const [path, frag] = dest.split('#');
      const abs = path ? normalize(join(dirname(file), decodeURIComponent(path))) : file;
      const st = await exists(abs);
      let problem = null;
      if (!st) problem = 'missing target';
      else if (
        frag &&
        st.isFile() &&
        abs.endsWith('.md') &&
        !(await anchors(abs)).has(decodeURIComponent(frag).toLowerCase())
      )
        problem = 'missing anchor';
      if (!problem) continue;
      const rel = relative(resolve(roots[0]), resolve(abs));
      if (problem === 'missing target' && PENDING.some((p) => rel.startsWith(p))) {
        pending++;
        continue;
      }
      broken++;
      console.log(`BROKEN ${relative(cwd, file)}:${li + 1} -> ${dest} (${problem})`);
    }
    for (const m of text.matchAll(/!\[([^\n]*)\]\(([^()\s]+)\)/g)) {
      const alt = m[1];
      let depth = 0;
      let badAlt = false;
      for (let i = 0; i < alt.length; i++) {
        if (alt[i] === '\\' && i + 1 < alt.length) {
          i++;
          continue;
        }
        if (alt[i] === '[') depth++;
        else if (alt[i] === ']') {
          depth--;
          if (depth < 0) badAlt = true;
        }
      }
      if (depth !== 0) badAlt = true;
      if (badAlt) {
        broken++;
        const line = text.slice(0, m.index).split('\n').length;
        console.log(
          `BROKEN ${relative(cwd, file)}:${line} -> ${m[2]} (unbalanced bracket in image alt text)`,
        );
      }
    }
    for (const m of text.matchAll(/\]\(([^()\s]+(?:\([^()\s]*\))?[^()\s]*)(?:\s+"[^"]*")?\)/g)) {
      const target = m[1];
      if (/^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith('//')) continue;
      total++;
      const [path, frag] = target.split('#');
      const abs = path ? normalize(join(dirname(file), decodeURIComponent(path))) : file;
      const st = await exists(abs);
      let problem = null;
      if (!st) problem = 'missing target';
      else if (
        frag &&
        st.isFile() &&
        abs.endsWith('.md') &&
        !(await anchors(abs)).has(decodeURIComponent(frag).toLowerCase())
      )
        problem = 'missing anchor';
      if (!problem) continue;
      const rel = relative(resolve(roots[0]), resolve(abs));
      if (problem === 'missing target' && PENDING.some((p) => rel.startsWith(p))) {
        pending++;
        continue;
      }
      broken++;
      const line = text.slice(0, m.index).split('\n').length;
      console.log(`BROKEN ${relative(cwd, file)}:${line} -> ${target} (${problem})`);
    }
  }
}
console.log(`link-check: ${total} link(s), ${broken} broken, ${pending} to pending tracks`);
process.exit(broken ? 1 : 0);
