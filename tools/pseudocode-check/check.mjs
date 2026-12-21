#!/usr/bin/env node
// Pseudocode and implementation-link gate for zero-to-one.
//
// Every algorithm, data structure, or concrete computational procedure that a module
// documents with a marker must satisfy:
//
//   <!-- algorithm: NAME lib=<relative path>#<export> -->
//
// Within the following block there must be a fenced pseudocode block whose first
// non-empty line is `NAME(...)` in ALL CAPS, at least one `// invariant:` line inside
// the pseudocode, an `**Optimizations:**` paragraph, and the linked library file must
// export the named symbol. Tracks under `algorithms/` must carry at least one marker in
// every module.

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseSync } from 'oxc-parser';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, '../..');
const TRACK_ROOTS = ['languages', 'technologies', 'algorithms', 'architecture'];

function fail(errors, file, message) {
  errors.push(`${relative(REPO_ROOT, file)}: ${message}`);
}

function discoverTracks(root) {
  const tracks = [];
  for (const group of TRACK_ROOTS) {
    const groupDir = join(root, group);
    if (!existsSync(groupDir)) continue;
    for (const entry of readdirSync(groupDir, { withFileTypes: true })) {
      if (entry.isDirectory() && existsSync(join(groupDir, entry.name, 'modules'))) {
        tracks.push(join(groupDir, entry.name));
      }
    }
  }
  return tracks.sort();
}

function stripNonCode(text, ext) {
  let out = '';
  let i = 0;
  const lineComment = ext === '.py' ? '#' : '//';
  const blank = (ch) => (ch === '\n' ? '\n' : ' ');
  while (i < text.length) {
    const ch = text[i];
    const next = text[i + 1];
    if (ch === '/' && next === '*' && ext !== '.py') {
      i += 2;
      while (i < text.length && !(text[i] === '*' && text[i + 1] === '/')) {
        out += blank(text[i]);
        i += 1;
      }
      if (i < text.length) {
        out += '  ';
        i += 2;
      }
      continue;
    }
    if (text.startsWith(lineComment, i)) {
      while (i < text.length && text[i] !== '\n') {
        out += ' ';
        i += 1;
      }
      continue;
    }
    const triple = text.slice(i, i + 3);
    if (triple === '"' + '"' + '"' || triple === "'" + "'" + "'") {
      out += '   ';
      i += 3;
      while (i < text.length) {
        if (text[i] === '\\' && i + 1 < text.length) {
          out += blank(text[i]) + blank(text[i + 1]);
          i += 2;
          continue;
        }
        if (text.slice(i, i + 3) === triple) {
          out += '   ';
          i += 3;
          break;
        }
        out += blank(text[i]);
        i += 1;
      }
      continue;
    }
    const isString = ch === '"' || ch === "'" || (ch === '`' && ext !== '.py');
    if (isString) {
      const quote = ch;
      out += ' ';
      i += 1;
      while (i < text.length) {
        if (text[i] === '\\' && i + 1 < text.length) {
          out += blank(text[i]) + blank(text[i + 1]);
          i += 2;
          continue;
        }
        if (text[i] === quote) {
          out += ' ';
          i += 1;
          break;
        }
        if (text[i] === '\n' && quote !== '`') {
          break;
        }
        out += blank(text[i]);
        i += 1;
      }
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
}

function tsDeclaresExport(libText, exportName, libFile, visited = new Set()) {
  if (libFile) {
    const key = `${resolve(libFile)}#${exportName}`;
    if (visited.has(key)) return false;
    visited.add(key);
  }
  let program = null;
  for (const filename of ['lib.tsx', 'lib.ts']) {
    try {
      const res = parseSync(filename, libText, { sourceType: 'unambiguous' });
      if (res.errors.length === 0 && res.program) {
        program = res.program;
        break;
      }
      if (!program && res.program) program = res.program;
    } catch {
      // try next dialect
    }
  }
  if (!program) {
    const code = stripNonCode(libText, '.ts');
    return new RegExp(
      `export\\s+(?:async\\s+)?(?:function|class|const|let|var|type|interface)\\s+${exportName}\\b`,
    ).test(code);
  }
  const nameOf = (node) => {
    if (!node) return null;
    if (node.type === 'Identifier') return node.name;
    if (node.type === 'Literal') return typeof node.value === 'string' ? node.value : null;
    return null;
  };
  const declared = new Set();
  for (const stmt of program.body ?? []) {
    const collectDeclName = (decl) => {
      if (!decl) return;
      if (decl.id && nameOf(decl.id)) declared.add(nameOf(decl.id));
      if (decl.type === 'VariableDeclaration') {
        for (const d of decl.declarations ?? []) {
          if (nameOf(d.id)) declared.add(nameOf(d.id));
        }
      }
    };
    if (stmt.type === 'FunctionDeclaration' || stmt.type === 'ClassDeclaration') {
      collectDeclName(stmt);
    } else if (stmt.type === 'VariableDeclaration') {
      collectDeclName(stmt);
    } else if (
      stmt.type === 'TSTypeAliasDeclaration' ||
      stmt.type === 'TSInterfaceDeclaration' ||
      stmt.type === 'TSEnumDeclaration'
    ) {
      if (stmt.id?.name) declared.add(stmt.id.name);
    }
  }
  for (const stmt of program.body ?? []) {
    if (stmt.type === 'ExportNamedDeclaration') {
      const decl = stmt.declaration;
      if (decl) {
        if (decl.id && nameOf(decl.id) === exportName) return true;
        if (decl.type === 'VariableDeclaration') {
          for (const d of decl.declarations ?? []) {
            if (nameOf(d.id) === exportName) return true;
          }
        }
      }
      for (const spec of stmt.specifiers ?? []) {
        if (nameOf(spec.exported) === exportName || nameOf(spec.exported?.id) === exportName) {
          const localName = nameOf(spec.local) ?? nameOf(spec.local?.id);
          if (stmt.source) {
            if (!libFile) return false;
            const sourceValue = stmt.source.value;
            if (typeof sourceValue !== 'string') return false;
            const sourcePath = resolve(dirname(libFile), sourceValue);
            if (!existsSync(sourcePath)) return false;
            let targetText;
            try {
              targetText = readFileSync(sourcePath, 'utf8');
            } catch {
              return false;
            }
            return fileExportsSymbol(targetText, localName ?? exportName, sourcePath, visited);
          }
          if (localName && declared.has(localName)) return true;
        }
      }
    }
    if (stmt.type === 'ExportAllDeclaration' && stmt.source) {
      if (!libFile) return false;
      const sourceValue = stmt.source.value;
      if (typeof sourceValue !== 'string') return false;
      const sourcePath = resolve(dirname(libFile), sourceValue);
      if (!existsSync(sourcePath)) return false;
      let targetText;
      try {
        targetText = readFileSync(sourcePath, 'utf8');
      } catch {
        return false;
      }
      if (fileExportsSymbol(targetText, exportName, sourcePath, visited)) return true;
    }
    if (stmt.type === 'ExportDefaultDeclaration') {
      const decl = stmt.declaration;
      if (decl && (nameOf(decl.id) === exportName || nameOf(decl) === exportName)) return true;
    }
  }
  return false;
}

function scalaDeclaresExport(code, exportName) {
  const lines = code.split('\n');
  const colonStack = [];
  const braceStack = [];
  const declRe =
    /^(\s*)(?:(?:final|sealed|abstract|open|case|implicit|transparent|inline|private|protected|lazy|override)\s+)*(class|object|trait|enum|def|val|type)\s+([A-Za-z_$][\w$]*)/;
  const lineKind = (trimmed) => {
    const mods =
      '(?:(?:final|sealed|abstract|open|case|implicit|transparent|inline|private|protected|lazy|override)\\s+)*';
    if (new RegExp(`^${mods}object\\b`).test(trimmed)) return 'object';
    if (new RegExp(`^${mods}(?:class|trait|enum)\\b`).test(trimmed)) return 'type';
    if (new RegExp(`^${mods}def\\b`).test(trimmed)) return 'def';
    return 'other';
  };
  for (const rawLine of lines) {
    if (rawLine.trim() === '') continue;
    const indent = rawLine.match(/^[ \t]*/)?.[0].replace(/\t/g, '        ').length ?? 0;
    const trimmed = rawLine.trim();
    const leadCloseCount = trimmed.match(/^\}+/)?.[0].length ?? 0;
    for (let k = 0; k < leadCloseCount; k += 1) braceStack.pop();
    while (colonStack.length > 0 && colonStack[colonStack.length - 1].indent >= indent) {
      colonStack.pop();
    }
    const m = trimmed.match(declRe);
    if (m) {
      const keyword = m[2];
      const name = m[3];
      if (name === exportName) {
        if (braceStack.length === 0) {
          if (colonStack.length === 0) return true;
          if (
            colonStack.length === 1 &&
            colonStack[0].kind === 'object' &&
            colonStack[0].indent === 0 &&
            (keyword === 'def' || keyword === 'val')
          ) {
            return true;
          }
        } else if (
          braceStack.length === 1 &&
          braceStack[0] === 'object' &&
          (keyword === 'def' || keyword === 'val')
        ) {
          return true;
        }
      }
    }
    const kind = lineKind(trimmed);
    // Update brace depth from this line (skipping leading closes already popped).
    let closesToSkip = leadCloseCount;
    for (const ch of rawLine) {
      if (ch === '}') {
        if (closesToSkip > 0) {
          closesToSkip -= 1;
          continue;
        }
        if (braceStack.length > 0) braceStack.pop();
      } else if (ch === '{') {
        braceStack.push(kind);
      }
    }
    if (trimmed.endsWith(':') || (trimmed.endsWith('=') && !trimmed.endsWith('{'))) {
      colonStack.push({ indent, kind });
    }
  }
  return false;
}

function fileExportsSymbol(libText, exportName, libFile, visited = new Set()) {
  const ext = libFile.endsWith('.py') ? '.py' : libFile.endsWith('.scala') ? '.scala' : '.ts';
  if (ext === '.ts') return tsDeclaresExport(libText, exportName, libFile, visited);
  const code = stripNonCode(libText, ext);
  if (ext === '.py') {
    return new RegExp(`^(?:async\\s+)?(?:def|class)\\s+${exportName}\\b`, 'm').test(code);
  }
  return scalaDeclaresExport(code, exportName);
}

function checkModules(track, errors, isAlgorithmsTrack) {
  const modulesDir = join(track, 'modules');
  const files = readdirSync(modulesDir)
    .filter((fileName) => fileName.endsWith('.md'))
    .sort();
  for (const fileName of files) {
    const file = join(modulesDir, fileName);
    const moduleText = readFileSync(file, 'utf8');
    const lines = moduleText.split(/\r?\n/);
    let markers = 0;
    for (let i = 0; i < lines.length; i += 1) {
      const match = lines[i].match(
        /<!--\s*algorithm:\s*([A-Z][A-Z0-9_-]*)\s+lib=([^\s#]+)#([A-Za-z0-9_$]+)\s*-->/,
      );
      if (!match) continue;
      markers += 1;
      const [, algorithmName, libPath, exportName] = match;
      if (!/^[A-Z][A-Z0-9_-]*$/.test(algorithmName)) {
        fail(errors, file, `line ${i + 1}: algorithm name ${algorithmName} must be ALL CAPS`);
      }
      const libFile = resolve(dirname(file), libPath);
      if (!existsSync(libFile)) {
        fail(
          errors,
          file,
          `line ${i + 1}: algorithm ${algorithmName} lib file does not exist: ${libPath}`,
        );
      } else {
        const libText = readFileSync(libFile, 'utf8');
        if (!fileExportsSymbol(libText, exportName, libFile)) {
          fail(
            errors,
            file,
            `line ${i + 1}: algorithm ${algorithmName} export '${exportName}' not found in ${libPath}`,
          );
        }
      }
      if (!moduleText.includes(`](${libPath}`)) {
        fail(
          errors,
          file,
          `line ${i + 1}: algorithm ${algorithmName} module must link its implementation ${libPath} in Markdown`,
        );
      }

      const window = lines.slice(i, Math.min(lines.length, i + 160));
      let fenceStart = -1;
      let fenceEnd = -1;
      let fenceLanguage = '';
      const fenceBlock = [];
      for (let j = 0; j < window.length; j += 1) {
        const fence = window[j].match(/^\s*```(\S*)\s*$/);
        if (fence && fenceStart === -1) {
          fenceStart = j;
          fenceLanguage = fence[1];
          continue;
        }
        if (fence && fenceStart !== -1) {
          fenceEnd = j;
          break;
        }
        if (fenceStart !== -1) fenceBlock.push(window[j]);
      }
      if (fenceStart === -1 || fenceEnd === -1 || fenceBlock.length === 0) {
        fail(
          errors,
          file,
          `line ${i + 1}: algorithm ${algorithmName} has no closed fenced pseudocode block within 160 lines`,
        );
      } else {
        if (fenceLanguage && fenceLanguage !== 'text') {
          fail(
            errors,
            file,
            `line ${i + 1}: algorithm ${algorithmName} pseudocode fence should be \`\`\`text, found \`\`\`${fenceLanguage}`,
          );
        }
        const first = fenceBlock.find((line) => line.trim() !== '') ?? '';
        if (!first.trimStart().startsWith(`${algorithmName}(`)) {
          fail(
            errors,
            file,
            `line ${i + 1}: algorithm ${algorithmName} pseudocode block must start with ${algorithmName}(...); found: ${first.trim().slice(0, 60)}`,
          );
        }
        if (!fenceBlock.some((line) => /\/\/\s*invariant:/i.test(line))) {
          fail(
            errors,
            file,
            `line ${i + 1}: algorithm ${algorithmName} pseudocode has no // invariant: line`,
          );
        }
        // A pseudocode fence may hold helper procedures after the main signature.
        // Each numbered segment must restart at 1 and stay sequential.
        const segments = [];
        let current = [];
        for (const line of fenceBlock) {
          if (/^[A-Z][A-Z0-9_-]*\(/.test(line.trim())) {
            if (current.length > 0) segments.push(current);
            current = [];
            continue;
          }
          const nm = line.match(/^\s*(\d+)(?:\s|$)/);
          if (nm) current.push(Number(nm[1]));
        }
        if (current.length > 0) segments.push(current);
        if (segments.every((segment) => segment.length === 0)) {
          fail(
            errors,
            file,
            `line ${i + 1}: algorithm ${algorithmName} pseudocode has no 1-indexed numbered lines`,
          );
        } else {
          let bad = null;
          for (const segment of segments) {
            for (let k = 0; k < segment.length; k += 1) {
              if (segment[k] !== k + 1) {
                bad = `found ${segment[k]} at position ${k + 1}`;
                break;
              }
            }
            if (bad) break;
          }
          if (bad) {
            fail(
              errors,
              file,
              `line ${i + 1}: algorithm ${algorithmName} pseudocode line numbers must be sequential from 1 (${bad})`,
            );
          }
        }
        const afterFence = window
          .slice(fenceEnd + 1, Math.min(window.length, fenceEnd + 90))
          .join('\n');
        const nextHeading = afterFence.search(/\n#{1,4}\s+/);
        const optimizationScope =
          nextHeading === -1 ? afterFence : afterFence.slice(0, nextHeading);
        if (!/\*\*Optimizations:\*\*/.test(optimizationScope)) {
          fail(
            errors,
            file,
            `line ${i + 1}: algorithm ${algorithmName} is missing an **Optimizations:** paragraph after its pseudocode`,
          );
        }
      }
    }
    if (isAlgorithmsTrack && markers === 0) {
      fail(
        errors,
        file,
        'algorithms track module has no <!-- algorithm: NAME lib=path#export --> marker',
      );
    }
  }
}

function main() {
  const args = process.argv.slice(2);
  const root = args[0] && args[0] !== '.' ? resolve(args[0]) : REPO_ROOT;
  let tracks;
  if (args.length > 0 && args[0] !== '.') {
    tracks = args.map((arg) => resolve(arg));
  } else {
    tracks = discoverTracks(root);
  }
  const errors = [];
  for (const track of tracks) {
    if (!existsSync(join(track, 'modules'))) {
      fail(errors, track, 'track has no modules/ directory');
      continue;
    }
    const isAlgorithmsTrack = relative(REPO_ROOT, track).startsWith(`algorithms${'/'}`);
    checkModules(track, errors, isAlgorithmsTrack);
  }
  if (errors.length > 0) {
    for (const error of errors) console.error(`pseudocode-check: ${error}`);
    console.error(`pseudocode-check: ${tracks.length} track(s), ${errors.length} issue(s)`);
    process.exit(1);
  }
  console.log(`pseudocode-check: ${tracks.length} track(s), 0 issue(s)`);
}

main();
