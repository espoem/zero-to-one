#!/usr/bin/env node
// Validates the mastery-layer contract in module Markdown files.
// - Study Cases: canonical sequential Case headings plus three lead-in bullets, no bare test links,
//   and any test citation must name an active leaf test title.
// - Expert: 2-4 canonical bullets with bold lead-ins and either an exact declared
//   leaf test title (verified in its paired test file) or `non-executable — <reason>`.
// - Continuity: bidirectional numeric Previous/Next chain, label/target agreement,
//   STUDY-PATH link, and no bare README links without a pending-owner disclosure.
// - Track docs: STUDY-PATH.md exists with a Mastery Ladder covering every module, and
//   no audience-tier labels appear anywhere in the track Markdown.
// Exit code 1 on any finding.
import { readdir, readFile } from 'node:fs/promises';
import { existsSync, statSync } from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { parseSync } from 'oxc-parser';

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
]);

async function* walk(dir) {
  try {
    if (!statSync(dir).isDirectory()) {
      if (dir.endsWith('.md')) yield dir;
      return;
    }
  } catch {
    return;
  }
  for (const e of await readdir(dir, { withFileTypes: true })) {
    if (SKIP.has(e.name)) continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) yield* walk(p);
    else if (e.name.endsWith('.md')) yield p;
  }
}

// CommonMark-style fenced code tracking: opening fence records char and length;
// only a matching closing fence (same char, at least as long, nothing else on line) closes it.
function updateFence(state, line) {
  const m = line.match(/^ {0,3}(`{3,}|~{3,})/);
  if (!state) {
    if (!m) return null;
    if (m[1][0] === '`' && line.slice(m[0].length).includes('`')) return null;
    return { char: m[1][0], len: m[1].length };
  }
  if (m && m[1][0] === state.char && m[1].length >= state.len) {
    if (line.slice(m[0].length).trim() === '') return null;
  }
  return state;
}

function splitSections(text) {
  const out = Object.create(null);
  const seen = new Set();
  const duplicates = [];
  const lines = text.split('\n');
  let fence = null;
  let current = null;
  let buf = [];
  let discard = false;
  const flush = () => {
    if (current !== null && !discard) out[current] = buf.join('\n');
  };
  for (const line of lines) {
    const inFenceBefore = fence !== null;
    fence = updateFence(fence, line);
    const isFenceLine = inFenceBefore || fence !== null;
    if (!isFenceLine) {
      const m = line.match(/^## (.+)$/);
      if (m) {
        flush();
        current = m[1].trim();
        buf = [];
        discard = false;
        if (seen.has(current)) {
          if (!duplicates.includes(current)) duplicates.push(current);
          discard = true;
        } else {
          seen.add(current);
        }
        continue;
      }
    }
    if (current !== null) buf.push(line);
  }
  flush();
  return { sections: out, duplicates };
}

function linesOutsideFences(text) {
  const out = [];
  let fence = null;
  for (const line of text.split('\n')) {
    const inFenceBefore = fence !== null;
    fence = updateFence(fence, line);
    if (!inFenceBefore && fence === null) out.push(line);
  }
  return out;
}

const TITLE_RE = /›\s*(?:`"([^"]+)"`|`'([\s\S]+?)'`|`([^`]+)`|"([^"]+)"|'([^']+)')/;
const TEST_PATH_CORE = String.raw`(?:\.{0,2}\/)*[^\s\x60()]+\.test\.[cm]?[jt]sx?(?:#[^\s\x60()]*)?|(?:\.{0,2}\/)*(?:[^\s\x60()]*\/)?test_[A-Za-z0-9_]+\.py(?:#[^\s\x60()]*)?|(?:\.{0,2}\/)*[^\s\x60()]+\.test\.scala(?:#[^\s\x60()]*)?`;
const TEST_LINK_RE = new RegExp(
  String.raw`\[[^\]]*\]\((${TEST_PATH_CORE})(?:\s+(?:"[^"]*"|'[^']*'))?\)`,
  'g',
);
const TEST_PATH_RE = new RegExp(TEST_PATH_CORE, 'g');
const LINK_RE = /\[([^\]]+)\]\(([^)\s]+)(?:\s+(?:"[^"]*"|'[^']*'))?\)/g;
const TIER_LABEL_RE = /(?<![A-Za-z])(?:Beginner|Medior|Senior|Junior)(?![A-Za-z])/i;

function normalizeTitle(s) {
  return s.replace(/\s+/g, ' ').trim();
}

function unwrapAst(node) {
  let cur = node;
  while (
    cur &&
    (cur.type === 'ParenthesizedExpression' ||
      cur.type === 'TSAsExpression' ||
      cur.type === 'TSSatisfiesExpression' ||
      cur.type === 'TSNonNullExpression' ||
      cur.type === 'TSTypeAssertion' ||
      cur.type === 'TypeCastExpression')
  ) {
    cur = cur.expression;
  }
  return cur;
}

function astKeyName(node) {
  if (!node) return null;
  if (node.type === 'Identifier') return node.name;
  if (node.type === 'Literal') {
    if (typeof node.value === 'string' || typeof node.value === 'number') {
      return String(node.value);
    }
    return null;
  }
  if (node.type === 'TemplateLiteral' && node.expressions.length === 0) {
    const q = node.quasis[0];
    if (!q) return null;
    const val = q.value;
    if (typeof val === 'string') return val;
    return typeof val?.cooked === 'string' ? val.cooked : (val?.raw ?? null);
  }
  return null;
}

function memberPropertyName(node) {
  if (!node) return null;
  if (!node.computed && node.property?.type === 'Identifier') return node.property.name;
  return astKeyName(node.property);
}

function isFalseLiteral(node) {
  const cur = unwrapAst(node);
  return cur?.type === 'Literal' && cur.value === false;
}

function staticTruthy(node) {
  const cur = unwrapAst(node);
  if (!cur) return undefined;
  if (cur.type === 'Literal') return Boolean(cur.value);
  if (cur.type === 'TemplateLiteral' && cur.expressions.length === 0) {
    const q = cur.quasis[0];
    const val = q?.value;
    const text = typeof val === 'string' ? val : (val?.cooked ?? val?.raw ?? '');
    return Boolean(text);
  }
  if (cur.type === 'Identifier') {
    if (cur.name === 'undefined' || cur.name === 'NaN') return false;
    return undefined;
  }
  if (cur.type === 'UnaryExpression') {
    if (cur.operator === 'void') return false;
    if (cur.operator === '!') {
      const inner = staticTruthy(cur.argument);
      return inner === undefined ? undefined : !inner;
    }
  }
  if (cur.type === 'CallExpression' || cur.type === 'OptionalCallExpression') {
    const callee = unwrapAst(cur.callee);
    if (callee?.type === 'Identifier' && cur.arguments?.length === 1) {
      if (callee.name === 'Boolean') {
        const inner = staticTruthy(cur.arguments[0]);
        return inner === undefined ? undefined : Boolean(inner);
      }
      if (callee.name === 'Number' || callee.name === 'BigInt') {
        const arg = unwrapAst(cur.arguments[0]);
        if (arg?.type === 'Literal') {
          const v = Number(arg.value);
          if (!Number.isNaN(v)) return Boolean(v);
        }
      }
      if (callee.name === 'String') {
        const arg = unwrapAst(cur.arguments[0]);
        if (arg?.type === 'Literal') return Boolean(String(arg.value));
      }
    }
  }
  if (cur.type === 'LogicalExpression') {
    const left = staticTruthy(cur.left);
    if (cur.operator === '&&') {
      if (left === false) return false;
      const right = staticTruthy(cur.right);
      if (left === true) return right;
      if (right === false) return false;
      return undefined;
    }
    if (cur.operator === '||') {
      if (left === true) return true;
      const right = staticTruthy(cur.right);
      if (left === false) return right;
      if (right === true) return true;
      return undefined;
    }
  }
  if (cur.type === 'BinaryExpression') {
    const left = unwrapAst(cur.left);
    const right = unwrapAst(cur.right);
    if (left?.type === 'Literal' && right?.type === 'Literal') {
      if (cur.operator === '===') return left.value === right.value;
      if (cur.operator === '!==') return left.value !== right.value;
      if (cur.operator === '==') return left.value == right.value;
      if (cur.operator === '!=') return left.value != right.value;
      if (cur.operator === '<') return left.value < right.value;
      if (cur.operator === '<=') return left.value <= right.value;
      if (cur.operator === '>') return left.value > right.value;
      if (cur.operator === '>=') return left.value >= right.value;
    }
  }
  return undefined;
}

function functionReturnsFalse(node) {
  const fn = unwrapAst(node);
  if (!fn || (fn.type !== 'FunctionExpression' && fn.type !== 'ArrowFunctionExpression')) {
    return false;
  }
  const body = fn.body;
  if (!body) return false;
  if (body.type !== 'BlockStatement') {
    return body.type === 'Literal' && body.value === false;
  }
  const ret = body.body?.find((stmt) => stmt.type === 'ReturnStatement');
  return ret?.argument?.type === 'Literal' && ret.argument.value === false;
}

function objectDisablesTest(node) {
  const obj = unwrapAst(node);
  if (!obj || obj.type !== 'ObjectExpression') return false;
  for (const prop of obj.properties) {
    if (prop.type === 'SpreadElement' || prop.type === 'SpreadProperty') return true;
    const key = astKeyName(prop.key);
    if (prop.computed && key === null) return true;
    if (key === 'skip' || key === 'todo') {
      if (prop.type === 'Property' && prop.kind === 'get') {
        if (!functionReturnsFalse(prop.value)) return true;
        continue;
      }
      if (prop.type === 'Property' && prop.kind === 'set') continue;
      if (prop.type === 'Property') {
        if (prop.method) return true;
        if (!isFalseLiteral(prop.value)) return true;
      } else {
        return true;
      }
    }
  }
  return false;
}

function optionsDisableTestArgs(args, constObjects = new Map()) {
  for (const rawArg of args.slice(1)) {
    const arg = unwrapAst(rawArg);
    if (!arg) continue;
    if (arg.type === 'ObjectExpression' && objectDisablesTest(arg)) return true;
    if (
      arg.type === 'Identifier' &&
      constObjects.has(arg.name) &&
      objectDisablesTest(constObjects.get(arg.name))
    ) {
      return true;
    }
  }
  return false;
}

function callbackSkipsTest(args) {
  const callback = args
    .map((arg) => unwrapAst(arg))
    .reverse()
    .find(
      (arg) => arg && (arg.type === 'ArrowFunctionExpression' || arg.type === 'FunctionExpression'),
    );
  if (!callback) return false;
  const firstParam = callback.params?.[0];
  if (!firstParam) return false;
  const contextNames = new Set();
  const skipAliases = new Set();
  const arrayContainers = new Set();
  const objectContainers = new Set();
  const skipFunctions = new Set();
  const localHelpers = new Map();
  const bindSkipLocals = (pattern) => {
    if (pattern?.type !== 'ObjectPattern') return;
    for (const prop of pattern.properties ?? []) {
      if (prop.type !== 'Property') continue;
      const key = prop.key?.type === 'Identifier' ? prop.key.name : prop.key?.value;
      const local = prop.value?.type === 'Identifier' ? prop.value.name : null;
      if (/^(?:skip|todo|only)$/.test(key) && local) skipAliases.add(local);
    }
  };
  if (firstParam.type === 'Identifier') contextNames.add(firstParam.name);
  if (firstParam.type === 'ObjectPattern') bindSkipLocals(firstParam);

  const rootIdentifierOf = (node) => {
    let n = unwrapAst(node);
    while (
      n &&
      (n.type === 'MemberExpression' ||
        n.type === 'OptionalMemberExpression' ||
        n.type === 'ChainExpression')
    ) {
      n = unwrapAst(n.object ?? n.expression);
    }
    return n?.type === 'Identifier' ? n.name : null;
  };
  const exprIsContext = (node) => {
    const n = unwrapAst(node);
    return n?.type === 'Identifier' && contextNames.has(n.name);
  };
  const exprIsSkip = (node) => {
    const n = unwrapAst(node);
    if (!n) return false;
    if (n.type === 'Identifier') return skipAliases.has(n.name);
    if (n.type === 'MemberExpression' || n.type === 'OptionalMemberExpression') {
      const prop = memberPropertyName(n);
      if (n.object?.type === 'Identifier' && contextNames.has(n.object.name)) {
        return isDisablingModifier(prop);
      }
      const root = rootIdentifierOf(n);
      if (root && (arrayContainers.has(root) || objectContainers.has(root))) return true;
      const obj = unwrapAst(n.object);
      if (obj?.type === 'ArrayExpression') {
        return (obj.elements ?? []).some((element) => element && exprHasSkip(element));
      }
      if (obj?.type === 'ObjectExpression') {
        return (obj.properties ?? []).some(
          (propNode) =>
            propNode.type === 'Property' &&
            exprHasSkip(propNode.value) &&
            (prop === null || prop === undefined || astKeyName(propNode.key) === prop),
        );
      }
      return false;
    }
    if (n.type === 'CallExpression' || n.type === 'OptionalCallExpression') {
      const callee = unwrapAst(n.callee);
      if (callee?.type === 'Identifier' && skipFunctions.has(callee.name)) return true;
      if (callee?.type === 'MemberExpression' && memberPropertyName(callee) === 'bind') {
        return exprIsSkip(callee.object);
      }
      if (callee?.type === 'MemberExpression' && memberPropertyName(callee) === 'call') {
        // `.call` evaluated as an expression is not a skip call; the call itself is handled below.
        return false;
      }
      return false;
    }
    return false;
  };
  function exprHasSkip(node) {
    const n = unwrapAst(node);
    if (!n) return false;
    if (n.type === 'Identifier') {
      return skipAliases.has(n.name) || arrayContainers.has(n.name) || objectContainers.has(n.name);
    }
    if (n.type === 'ArrayExpression') {
      return (n.elements ?? []).some((element) => element && exprHasSkip(element));
    }
    if (n.type === 'ObjectExpression') {
      return (n.properties ?? []).some(
        (prop) => prop.type === 'Property' && exprHasSkip(prop.value),
      );
    }
    if (n.type === 'MemberExpression' || n.type === 'OptionalMemberExpression') {
      return exprIsSkip(n);
    }
    if (n.type === 'CallExpression' || n.type === 'OptionalCallExpression') {
      return exprIsSkip(n);
    }
    return false;
  }
  const bindPatternAsSkip = (pattern) => {
    if (!pattern) return;
    if (pattern.type === 'Identifier') {
      skipAliases.add(pattern.name);
    } else if (pattern.type === 'ArrayPattern') {
      for (const element of pattern.elements ?? []) bindPatternAsSkip(element);
    } else if (pattern.type === 'ObjectPattern') {
      for (const prop of pattern.properties ?? []) {
        if (prop.type === 'Property') bindPatternAsSkip(prop.value);
        else if (prop.type === 'RestElement') bindPatternAsSkip(prop.argument);
      }
    } else if (pattern.type === 'RestElement') {
      bindPatternAsSkip(pattern.argument);
    } else if (pattern.type === 'AssignmentPattern') {
      bindPatternAsSkip(pattern.left);
    }
  };
  const skipReturningFunction = (node) => {
    const fn = unwrapAst(node);
    if (
      !fn ||
      (fn.type !== 'ArrowFunctionExpression' &&
        fn.type !== 'FunctionExpression' &&
        fn.type !== 'FunctionDeclaration')
    ) {
      return false;
    }
    const body = fn.body;
    if (!body) return false;
    if (body.type !== 'BlockStatement') return exprIsSkip(body);
    let returnsSkip = false;
    visitUpdates(body, (node) => {
      if (node.type === 'ReturnStatement' && node.argument && exprIsSkip(node.argument)) {
        returnsSkip = true;
      }
    });
    return returnsSkip;
  };
  const registerDeclarator = (decl) => {
    const init = unwrapAst(decl.init);
    if (!init) return;
    if (decl.id?.type === 'Identifier') {
      const name = decl.id.name;
      if (exprIsSkip(init)) {
        skipAliases.add(name);
      } else if (exprIsContext(init)) {
        contextNames.add(name);
      } else if (init.type === 'ArrayExpression') {
        if (exprHasSkip(init)) arrayContainers.add(name);
      } else if (init.type === 'ObjectExpression') {
        if (exprHasSkip(init)) objectContainers.add(name);
      } else if (init.type === 'Identifier') {
        if (arrayContainers.has(init.name)) arrayContainers.add(name);
        else if (objectContainers.has(init.name)) objectContainers.add(name);
        else if (contextNames.has(init.name)) contextNames.add(name);
      }
      if (init.type === 'ArrowFunctionExpression' || init.type === 'FunctionExpression') {
        localHelpers.set(name, init);
        if (skipReturningFunction(init)) skipFunctions.add(name);
      }
    } else if (decl.id?.type === 'ObjectPattern') {
      if (exprIsContext(init)) bindSkipLocals(decl.id);
      else if (exprHasSkip(init)) bindPatternAsSkip(decl.id);
    } else if (decl.id?.type === 'ArrayPattern') {
      if (exprHasSkip(init)) bindPatternAsSkip(decl.id);
    }
  };
  const visitUpdates = (node, fn) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const item of node) visitUpdates(item, fn);
      return;
    }
    if (typeof node.type !== 'string') return;
    fn(node);
    for (const key of Object.keys(node)) {
      if (['type', 'start', 'end', 'loc', 'range', 'extra'].includes(key)) continue;
      const val = node[key];
      if (Array.isArray(val)) visitUpdates(val, fn);
      else if (val && typeof val === 'object' && typeof val.type === 'string') {
        visitUpdates(val, fn);
      }
    }
  };
  // Propagate aliases, destructuring, containers, and assignments to a fixed point.
  for (let round = 0; round < 20; round += 1) {
    const before =
      contextNames.size +
      skipAliases.size +
      arrayContainers.size +
      objectContainers.size +
      skipFunctions.size +
      localHelpers.size;
    visitUpdates(callback.body, (node) => {
      if (node.type === 'VariableDeclarator') {
        registerDeclarator(node);
      } else if (
        node.type === 'AssignmentExpression' &&
        (node.operator === '=' || node.operator === '??=')
      ) {
        registerDeclarator({ id: node.left, init: node.right });
      } else if (node.type === 'FunctionDeclaration' && node.id) {
        localHelpers.set(node.id.name, node);
        if (skipReturningFunction(node)) skipFunctions.add(node.id.name);
      }
    });
    const after =
      contextNames.size +
      skipAliases.size +
      arrayContainers.size +
      objectContainers.size +
      skipFunctions.size +
      localHelpers.size;
    if (after === before) break;
  }
  const isSkipCall = (node) => {
    if (!node) return false;
    if (node.type !== 'CallExpression' && node.type !== 'OptionalCallExpression') return false;
    const callee = unwrapAst(node.callee);
    if (!callee) return false;
    if (exprIsSkip(callee)) return true;
    if (callee.type === 'MemberExpression' || callee.type === 'OptionalMemberExpression') {
      const prop = memberPropertyName(callee);
      if (prop === 'call' || prop === 'apply') {
        return exprIsSkip(callee.object);
      }
    }
    if (callee.type === 'Identifier') {
      const helper = localHelpers.get(callee.name);
      if (helper) {
        const params = (helper.params ?? []).map((p) => (p?.type === 'Identifier' ? p.name : null));
        let passesSkip = false;
        visitUpdates(helper.body, (inner) => {
          if (passesSkip) return;
          if (inner.type !== 'CallExpression' && inner.type !== 'OptionalCallExpression') {
            return;
          }
          const innerCallee = unwrapAst(inner.callee);
          if (innerCallee?.type !== 'Identifier') return;
          const idx = params.indexOf(innerCallee.name);
          if (idx === -1) return;
          const arg = node.arguments?.[idx];
          if (arg && (exprIsSkip(arg) || exprHasSkip(arg))) passesSkip = true;
        });
        if (passesSkip) return true;
      }
    }
    return false;
  };
  let found = false;
  visitUpdates(callback.body, (node) => {
    if (isSkipCall(node)) found = true;
  });
  return found;
}

function importedTestKind(name) {
  if (name === 'test' || name === 'it') return 'test';
  if (name === 'describe' || name === 'suite') return 'describe';
  return null;
}

function isDisablingModifier(name) {
  return typeof name === 'string' && /^(?:skip|todo|only)(?:If)?$/.test(name);
}

function parseCallChain(expr, aliases, namespaces) {
  const node = unwrapAst(expr);
  if (!node) return null;
  if (node.type === 'Identifier') {
    return aliases.get(node.name) ?? null;
  }
  if (node.type === 'TaggedTemplateExpression') {
    return parseCallChain(node.tag, aliases, namespaces);
  }
  if (node.type === 'CallExpression' || node.type === 'OptionalCallExpression') {
    return parseCallChain(node.callee, aliases, namespaces);
  }
  if (node.type === 'MemberExpression' || node.type === 'OptionalMemberExpression') {
    const prop = memberPropertyName(node);
    if (node.object?.type === 'Identifier' && node.object.name === 'Deno') {
      if (prop === 'test') return { kind: 'test', disabled: false };
      return null;
    }
    if (node.object?.type === 'Identifier' && namespaces.has(node.object.name)) {
      const kind = importedTestKind(prop);
      return kind ? { kind, disabled: false } : null;
    }
    const base = parseCallChain(node.object, aliases, namespaces);
    if (!base) return null;
    if (prop === null) return { kind: base.kind, disabled: true };
    return { kind: base.kind, disabled: base.disabled || isDisablingModifier(prop) };
  }
  return null;
}

function isNodeTestRequireCall(node) {
  const call = unwrapAst(node);
  if (!call || (call.type !== 'CallExpression' && call.type !== 'OptionalCallExpression')) {
    return false;
  }
  const callee = unwrapAst(call.callee);
  const arg = unwrapAst(call.arguments?.[0]);
  return (
    callee?.type === 'Identifier' &&
    callee.name === 'require' &&
    arg?.type === 'Literal' &&
    arg.value === 'node:test'
  );
}

function stripPythonStringsAndComments(source) {
  let out = '';
  let i = 0;
  while (i < source.length) {
    const ch = source[i];
    if (ch === '#') {
      while (i < source.length && source[i] !== '\n') {
        out += ' ';
        i += 1;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      const triple = source.slice(i, i + 3) === ch + ch + ch;
      const quoteLen = triple ? 3 : 1;
      const quoteSeq = triple ? ch + ch + ch : ch;
      out += ' '.repeat(quoteLen);
      i += quoteLen;
      while (i < source.length) {
        if (source[i] === '\\' && i + 1 < source.length) {
          out += source[i] === '\n' ? '\n' : ' ';
          out += source[i + 1] === '\n' ? '\n' : ' ';
          i += 2;
          continue;
        }
        if (source.slice(i, i + quoteLen) === quoteSeq) {
          out += ' '.repeat(quoteLen);
          i += quoteLen;
          break;
        }
        out += source[i] === '\n' ? '\n' : ' ';
        i += 1;
      }
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
}

function declaredPytestTitles(testText) {
  const titles = new Set();
  const cleaned = stripPythonStringsAndComments(testText);
  const lines = cleaned.split('\n');
  const stack = [];
  let pendingSkip = false;
  let decoratorParenDepth = 0;
  const parenDelta = (line) => {
    let delta = 0;
    for (const ch of line) {
      if (ch === '(') delta += 1;
      else if (ch === ')') delta -= 1;
    }
    return delta;
  };
  for (let idx = 0; idx < lines.length; idx += 1) {
    const rawLine = lines[idx];
    const trimmed = rawLine.trim();
    if (decoratorParenDepth > 0) {
      decoratorParenDepth += parenDelta(rawLine);
      if (decoratorParenDepth <= 0) decoratorParenDepth = 0;
      continue;
    }
    if (trimmed === '') continue;
    const indent = rawLine.match(/^[ \t]*/)?.[0].replace(/\t/g, '        ').length ?? 0;
    while (stack.length > 0 && stack[stack.length - 1].indent >= indent) stack.pop();
    if (trimmed.startsWith('@')) {
      if (/\b(?:skip|skipif|xfail|expectedFailure)\b/i.test(trimmed)) pendingSkip = true;
      const delta = parenDelta(trimmed);
      if (delta > 0) decoratorParenDepth = delta;
      continue;
    }
    const isDef = /^(?:async\s+)?def\s+(test_[A-Za-z0-9_]+)\s*\(/.test(trimmed);
    const isClass = /^class\s+[A-Za-z_][A-Za-z0-9_]*\b/.test(trimmed);
    if (isDef) {
      const nameMatch = trimmed.match(/^(?:async\s+)?def\s+(test_[A-Za-z0-9_]+)\s*\(/);
      const parent = stack[stack.length - 1];
      const activeAtModule = indent === 0 && stack.length === 0;
      const activeMethod =
        indent > 0 && parent?.kind === 'class' && parent.indent === 0 && stack.length === 1;
      if ((activeAtModule || activeMethod) && !pendingSkip) {
        titles.add(normalizeTitle(nameMatch[1]));
      }
    }
    pendingSkip = false;
    const opensBlock = trimmed.endsWith(':');
    if (opensBlock) {
      let kind = 'other';
      if (isDef || /^(?:async\s+)?def\b/.test(trimmed)) kind = 'def';
      else if (isClass) kind = 'class';
      stack.push({ indent, kind });
    }
  }
  return titles;
}

/** Titles of munit tests in the body of a class. A file that can skip a test proves nothing. */
function declaredMunitTitles(testText) {
  const source = testText.replace(/\/\*[\s\S]*?\*\//g, '');
  if (/\bmunitIgnore\b|\bassume\(|@(?:\w+\.)*Ignore\b/.test(source)) return new Set();
  const tests = source.matchAll(/^ {2}(?:test|property)\("([^"\n]+)"\)\s*\{/gm);
  return new Set([...tests].map((match) => normalizeTitle(match[1])));
}

function declaredTitles(testText, path = '') {
  if (path.endsWith('.py')) return declaredPytestTitles(testText);
  if (path.endsWith('.scala')) return declaredMunitTitles(testText);
  const titles = new Set();
  const aliases = new Map();
  for (const name of ['test', 'it']) aliases.set(name, { kind: 'test', disabled: false });
  for (const name of ['describe', 'suite'])
    aliases.set(name, { kind: 'describe', disabled: false });
  const namespaces = new Set();
  const constObjects = new Map();
  let program = null;
  for (const filename of ['test.tsx', 'test.ts']) {
    try {
      const res = parseSync(filename, testText, { sourceType: 'unambiguous' });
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
  for (const stmt of program.body ?? []) {
    if (stmt.type === 'ImportDeclaration' && stmt.source?.value === 'node:test') {
      for (const spec of stmt.specifiers ?? []) {
        if (spec.type === 'ImportNamespaceSpecifier') {
          namespaces.add(spec.local.name);
        } else if (spec.type === 'ImportSpecifier') {
          const imported =
            spec.imported.type === 'Identifier' ? spec.imported.name : spec.imported.value;
          const kind = importedTestKind(imported);
          if (kind) aliases.set(spec.local.name, { kind, disabled: false });
        }
      }
      continue;
    }
    if (stmt.type !== 'VariableDeclaration') continue;
    for (const decl of stmt.declarations ?? []) {
      const init = unwrapAst(decl.init);
      if (isNodeTestRequireCall(init)) {
        if (decl.id?.type === 'Identifier') {
          namespaces.add(decl.id.name);
        } else if (decl.id?.type === 'ObjectPattern') {
          for (const prop of decl.id.properties ?? []) {
            if (prop.type !== 'Property') continue;
            const key = prop.key?.type === 'Identifier' ? prop.key.name : prop.key?.value;
            const local = prop.value?.type === 'Identifier' ? prop.value.name : null;
            const kind = importedTestKind(key);
            if (kind && local) aliases.set(local, { kind, disabled: false });
          }
        }
        continue;
      }
      if (init?.type === 'MemberExpression') {
        const obj = unwrapAst(init.object);
        const prop = memberPropertyName(init);
        if (isNodeTestRequireCall(obj)) {
          const kind = importedTestKind(prop);
          if (kind && decl.id?.type === 'Identifier') {
            aliases.set(decl.id.name, { kind, disabled: false });
          }
          continue;
        }
      }
      if (init?.type === 'ObjectExpression' && decl.id?.type === 'Identifier') {
        constObjects.set(decl.id.name, init);
      }
      if (decl.id?.type === 'Identifier' && init) {
        const chain = parseCallChain(init, aliases, namespaces);
        if (chain) aliases.set(decl.id.name, chain);
      }
    }
  }
  const staticTitle = (argNode) => {
    const arg = unwrapAst(argNode);
    if (!arg) return null;
    if (arg.type === 'Literal' && typeof arg.value === 'string') return arg.value;
    if (arg.type === 'TemplateLiteral' && arg.expressions.length === 0) {
      const q = arg.quasis[0];
      if (!q) return null;
      const val = q.value;
      if (typeof val === 'string') return val;
      return typeof val?.cooked === 'string' ? val.cooked : (val?.raw ?? null);
    }
    return null;
  };
  const isFunctionNode = (node) =>
    node &&
    (node.type === 'FunctionDeclaration' ||
      node.type === 'FunctionExpression' ||
      node.type === 'ArrowFunctionExpression');
  const calledHelpers = new Map();
  for (const stmt of program.body ?? []) {
    if (stmt.type === 'FunctionDeclaration' && stmt.id?.type === 'Identifier') {
      calledHelpers.set(stmt.id.name, stmt);
    }
    if (stmt.type === 'VariableDeclaration') {
      for (const decl of stmt.declarations ?? []) {
        if (decl.id?.type === 'Identifier' && isFunctionNode(decl.init)) {
          calledHelpers.set(decl.id.name, decl.init);
        }
      }
    }
  }
  const visitedHelpers = new Set();
  const visitHelper = (name) => {
    if (visitedHelpers.has(name)) return;
    const fn = calledHelpers.get(name);
    if (!fn) return;
    visitedHelpers.add(name);
    if (fn.body) visit(fn.body);
  };
  const visit = (node) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const item of node) visit(item);
      return;
    }
    if (typeof node.type !== 'string') return;
    if (isFunctionNode(node)) return;
    if (node.type === 'IfStatement') {
      const truthy = staticTruthy(node.test);
      if (truthy === false) {
        visit(node.alternate);
        return;
      }
      if (truthy === true) {
        visit(node.consequent);
        return;
      }
      visit(node.test);
      visit(node.consequent);
      visit(node.alternate);
      return;
    }
    if (node.type === 'ConditionalExpression') {
      const truthy = staticTruthy(node.test);
      if (truthy === false) {
        visit(node.alternate);
        return;
      }
      if (truthy === true) {
        visit(node.consequent);
        return;
      }
    }
    if (node.type === 'LogicalExpression') {
      const leftTruthy = staticTruthy(node.left);
      visit(node.left);
      if (node.operator === '&&' && leftTruthy === false) return;
      if (node.operator === '||' && leftTruthy === true) return;
      visit(node.right);
      return;
    }
    if (node.type === 'WhileStatement' || node.type === 'DoWhileStatement') {
      const truthy = staticTruthy(node.test);
      if (truthy === false) return;
      visit(node.test);
      visit(node.body);
      return;
    }
    if (node.type === 'ForStatement') {
      if (node.test && staticTruthy(node.test) === false) {
        visit(node.init);
        visit(node.test);
        visit(node.update);
        return;
      }
      visit(node.init);
      visit(node.test);
      visit(node.update);
      visit(node.body);
      return;
    }
    if (node.type === 'CallExpression' || node.type === 'OptionalCallExpression') {
      const args = node.arguments ?? [];
      const chain = parseCallChain(node.callee, aliases, namespaces);
      if (chain) {
        if (chain.disabled) return;
        if (optionsDisableTestArgs(args, constObjects)) return;
        if (chain.kind === 'test') {
          if (callbackSkipsTest(args)) return;
          const title = staticTitle(args[0]);
          if (typeof title === 'string') titles.add(normalizeTitle(title));
          return;
        }
        if (chain.kind === 'describe') {
          const cb = args
            .map((arg) => unwrapAst(arg))
            .reverse()
            .find((arg) => isFunctionNode(arg));
          if (cb?.body) visit(cb.body);
          return;
        }
      }
      const bareCallee = unwrapAst(node.callee);
      if (bareCallee?.type === 'Identifier') visitHelper(bareCallee.name);
      for (const arg of args) {
        const a = unwrapAst(arg);
        if (!isFunctionNode(a)) visit(a);
      }
      return;
    }
    if (node.type === 'TemplateLiteral') return;
    for (const key of Object.keys(node)) {
      if (
        [
          'type',
          'start',
          'end',
          'loc',
          'extra',
          'leadingComments',
          'trailingComments',
          'innerComments',
          'range',
          'errors',
          'comments',
          'tokens',
          'directives',
        ].includes(key)
      ) {
        continue;
      }
      const val = node[key];
      if (Array.isArray(val)) {
        for (const item of val) if (item && typeof item === 'object') visit(item);
      } else if (val && typeof val === 'object' && typeof val.type === 'string') {
        visit(val);
      }
    }
  };
  visit(program);
  return titles;
}

function cleanTitleFromMatch(m) {
  return normalizeTitle(m[1] ?? m[2] ?? m[3] ?? m[4] ?? m[5] ?? '');
}

function stripFragment(pathText) {
  return pathText.replace(/^`+|`+$/g, '').split('#')[0];
}

function markSpan(mask, start, end) {
  for (let k = Math.max(0, start); k < Math.min(mask.length, end); k++) mask[k] = true;
}

function markInlineCode(mask, text) {
  let i = 0;
  while (i < text.length) {
    if (text[i] !== '`') {
      i++;
      continue;
    }
    let run = 0;
    while (text[i + run] === '`') run++;
    let j = i + run;
    let found = -1;
    while (j < text.length) {
      if (text[j] === '`') {
        let r = 0;
        while (text[j + r] === '`') r++;
        if (r === run) {
          found = j;
          break;
        }
        j += r;
      } else j++;
    }
    if (found !== -1) {
      markSpan(mask, i, found + run);
      i = found + run;
    } else {
      i += run;
    }
  }
}

function isValueQuoteContext(proof, idx) {
  const before = proof.slice(Math.max(0, idx - 100), idx);
  if (
    /(?:\b(?:asserts?|returns?|emits?|produces?|prints?|logs?|throws?|rejects?|writes?|sets?|yields?|equals?)\s+(?:[A-Za-z_]+\s+)?(?:is\s+)?)$/i.test(
      before,
    )
  ) {
    return true;
  }
  const clauseStart = Math.max(before.lastIndexOf(';'), before.lastIndexOf('. '));
  const clause = before.slice(clauseStart + 1);
  return (
    /\b(?:asserts?|returns?|emits?|produces?|prints?|logs?|throws?|rejects?)\b/i.test(clause) &&
    /\b(?:for|with|by|on|of)\s*$/i.test(clause)
  );
}

function isProseQuoteContext(proof, idx) {
  const before = proof.slice(Math.max(0, idx - 60), idx);
  if (/\b(?:only\s+)?models?\b[^.;:]*$/i.test(before)) return true;
  if (/\bunit\s+test\s*$/i.test(before)) return true;
  return false;
}

function hasTestRefOutsideCode(text) {
  const codeMask = new Array(text.length).fill(false);
  markInlineCode(codeMask, text);
  const linkSpans = [];
  for (const m of text.matchAll(new RegExp(TEST_LINK_RE.source, 'g'))) {
    const idx = m.index ?? 0;
    if (codeMask[idx]) continue;
    return true;
  }
  for (const m of text.matchAll(new RegExp(TEST_PATH_RE.source, 'g'))) {
    const idx = m.index ?? 0;
    if (!codeMask[idx]) continue;
    if (linkSpans.some(([a, b]) => idx >= a && idx < b)) continue;
    return true;
  }
  return false;
}

function collectTitleCandidates(proof, isNonExec = false) {
  const candidates = [];
  const codeMask = new Array(proof.length).fill(false);
  markInlineCode(codeMask, proof);
  const mask = new Array(proof.length).fill(false);
  const add = (raw, index, end, kind, extra = {}) => {
    const title = normalizeTitle(raw);
    if (title) candidates.push({ title, index, end, kind, ...extra });
  };
  const isMasked = (idx) => mask[idx] === true;

  const linkSpansInitial = [];
  for (const m of proof.matchAll(new RegExp(TEST_LINK_RE.source, 'g'))) {
    const idx = m.index ?? 0;
    if (codeMask[idx]) continue;
    linkSpansInitial.push([idx, idx + m[0].length]);
  }
  let hasTestRef = linkSpansInitial.length > 0;
  if (!hasTestRef) {
    for (const m of proof.matchAll(new RegExp(TEST_PATH_RE.source, 'g'))) {
      const idx = m.index ?? 0;
      if (!linkSpansInitial.some(([a, b]) => idx >= a && idx < b)) {
        hasTestRef = true;
        break;
      }
    }
  }

  // 1. Arrow titles (`› "title"`), plus quoted titles chained with commas or "and [test]".
  const arrowRe = new RegExp(TITLE_RE.source, 'g');
  for (const m of proof.matchAll(arrowRe)) {
    const arrowIndex = m.index ?? 0;
    if (codeMask[arrowIndex]) continue;
    const title = cleanTitleFromMatch(m);
    let p = arrowIndex + m[0].length;
    add(title, arrowIndex, p, 'arrow', { anchorIndex: arrowIndex });
    markSpan(mask, arrowIndex, p);
    while (p < proof.length) {
      const rest = proof.slice(p);
      const mm = rest.match(
        /^\s*(?:,\s*(?:and\s+)?|and\s+)(?:tests?\s+)?(?:`"([^"]+)"`|`'([\s\S]+?)'`|"([^"]+)"|'([^']+)')/i,
      );
      if (!mm) break;
      const raw = mm[1] ?? mm[2] ?? mm[3] ?? mm[4] ?? '';
      const consumed = mm[0].length;
      const end = p + consumed;
      const rawOffset = rest.indexOf(raw);
      add(raw, p + Math.max(0, rawOffset), end, 'arrow', { anchorIndex: arrowIndex });
      markSpan(mask, p, end);
      p = end;
    }
  }

  // 2. Backtick-wrapped quoted titles: `'Title'` and `"Title"`.
  if (!isNonExec || hasTestRef) {
    const dashIndex = proof.indexOf('—');
    for (const qm of proof.matchAll(/`'([\s\S]+?)'`|`"([^"]+)"`/g)) {
      const idx = qm.index ?? 0;
      const raw = qm[1] ?? qm[2] ?? '';
      if (dashIndex !== -1 && idx > dashIndex) continue;
      if (isValueQuoteContext(proof, idx)) continue;
      const end = idx + qm[0].length;
      add(raw, idx, end, 'quoted');
      markSpan(mask, idx, end);
    }
  }

  // 3. Plain or backtick-wrapped quoted titles directly following an explicit test word,
  //    chained with commas or "and". Single-word prose quotes without a test ref are ignored.
  const testWordRe = /(?<![.\w])tests?(?![.\w])/gi;
  for (const tw of proof.matchAll(testWordRe)) {
    const wordIdx = tw.index ?? 0;
    if (isMasked(wordIdx) || codeMask[wordIdx]) continue;
    let p = wordIdx + tw[0].length;
    let first = true;
    const pending = [];
    while (p < proof.length) {
      const rest = proof.slice(p);
      const lead = first ? rest.match(/^\s*(?:[:=]\s*)?/) : rest.match(/^\s*(?:,\s*)?(?:and\s+)?/i);
      if (!lead) break;
      const qpos = p + lead[0].length;
      if (qpos >= proof.length || isMasked(qpos) || codeMask[qpos]) break;
      const ch = proof[qpos];
      let title = null;
      let end = qpos;
      if (ch === '"' || ch === "'") {
        let j = qpos + 1;
        while (j < proof.length && proof[j] !== ch) {
          if (proof[j] === '\\') j += 2;
          else j++;
        }
        if (j < proof.length) {
          title = proof.slice(qpos + 1, j);
          end = j + 1;
        }
      } else if (ch === '`') {
        let j = qpos + 1;
        while (j < proof.length && proof[j] !== '`') {
          if (proof[j] === '\\') j += 2;
          else j++;
        }
        if (j < proof.length) {
          const inner = proof.slice(qpos + 1, j);
          const wrapped = inner.match(/^(['"])([\s\S]+)\1$/);
          if (wrapped) {
            title = wrapped[2];
            end = j + 1;
          } else {
            break;
          }
        }
      }
      if (title === null) break;
      if (isProseQuoteContext(proof, qpos)) break;
      pending.push({ title, start: qpos, end });
      p = end;
      const nextRest = proof.slice(p);
      if (!/^\s*(?:,\s*(?:and\s+)?|and\s+)/i.test(nextRest)) break;
      first = false;
    }
    for (const item of pending) {
      markSpan(mask, item.start, item.end);
      if (!hasTestRef && !/\s/.test(item.title)) continue;
      add(item.title, item.start, item.end, 'quoted');
    }
  }

  // 4. Plain quoted titles when a test file is cited: mask inline code and all Markdown links,
  //    then treat non-value quotes as candidate titles.
  if (hasTestRef) {
    const plainMask = mask.slice();
    markInlineCode(plainMask, proof);
    for (const lm of proof.matchAll(new RegExp(LINK_RE.source, 'g'))) {
      const lmIdx = lm.index ?? 0;
      markSpan(plainMask, lmIdx, lmIdx + lm[0].length);
    }
    const plainQuoteRe =
      /(?<![A-Za-z0-9_'"`])"([^"\n]+)"(?![A-Za-z0-9_'"`])|(?<![A-Za-z0-9_'"`])'([^'\n]+)'(?![A-Za-z0-9_'"`])/g;
    for (const qm of proof.matchAll(plainQuoteRe)) {
      const idx = qm.index ?? 0;
      if (plainMask[idx]) continue;
      const dashIndex2 = proof.indexOf('—');
      if (dashIndex2 !== -1 && idx > dashIndex2) continue;
      if (isValueQuoteContext(proof, idx) || isProseQuoteContext(proof, idx)) continue;
      const raw = qm[1] ?? qm[2] ?? '';
      const end = idx + qm[0].length;
      add(raw, idx, end, 'quoted');
      markSpan(plainMask, idx, end);
    }
  }
  return candidates;
}

const STUDIO_SECTION = 'Study Cases: Common Failure Modes vs. Production Practice';
const EXPERT_SECTION = 'Expert and Niche Boundary Cases';
const CONTINUITY_SECTION = 'Continuity';
const LEADINS = [
  '- **Naive assumption / failure mode:**',
  '- **Mechanism and observable signal:**',
  '- **Production practice and trade-off:**',
];

function extractMasteryLadder(studyText) {
  const lines = studyText.split('\n');
  let fence = null;
  let start = -1;
  let level = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const inFenceBefore = fence !== null;
    fence = updateFence(fence, line);
    if (inFenceBefore || fence !== null) continue;
    if (start === -1) {
      const m = line.match(/^(#{1,4})\s+(.*)$/);
      if (m && /mastery ladder/i.test(m[2])) {
        start = i + 1;
        level = m[1].length;
      }
    } else {
      const m = line.match(/^(#{1,4})\s+/);
      if (m && m[1].length <= level) {
        return { found: true, text: lines.slice(start, i).join('\n') };
      }
    }
  }
  if (start === -1) return { found: false, text: '' };
  return { found: true, text: lines.slice(start).join('\n') };
}

function hasBoundedToken(haystack, needle) {
  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?<![\\w.-])${escaped}(?![\\w.-])`).test(haystack);
}

function ghSlug(text) {
  return text
    .replace(/<[^>]+>/g, '')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, '')
    .replace(/ /g, '-');
}

function headingAnchors(text) {
  const set = new Set();
  const seen = new Map();
  const entries = [];
  let fence = null;
  for (const rawLine of text.split('\n')) {
    const inFenceBefore = fence !== null;
    fence = updateFence(fence, rawLine);
    if (inFenceBefore || fence !== null) continue;
    const h = rawLine.match(/^#{1,6}\s+(.*?)\s*#*\s*$/);
    if (!h) continue;
    const headingText = h[1]
      .split(/(`[^`]*`)/)
      .map((part) =>
        part.startsWith('`')
          ? part.slice(1, -1)
          : part.replace(/\*\*|__/g, '').replace(/(^|\s)[*_]|[*_](\s|$)/g, '$1$2'),
      )
      .join('');
    const base = ghSlug(headingText);
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    const slug = n === 0 ? base : `${base}-${n}`;
    set.add(slug);
    entries.push({ slug, text: headingText });
  }
  return { set, entries };
}

function isIllegalListLine(line) {
  if (/^\s+[-*+]\s/.test(line)) return true;
  if (/^[*+]\s/.test(line)) return true;
  if (/^\s*[-*+]\t/.test(line)) return true;
  if (/^\s*\d+[.)]\s/.test(line)) return true;
  return false;
}

async function main() {
  const roots = process.argv.slice(2);
  if (roots.length === 0) roots.push('.');
  const cwd = process.cwd();
  const cache = new Map();
  async function getText(path) {
    if (!cache.has(path)) cache.set(path, (await readFile(path, 'utf8')).replace(/\r\n/g, '\n'));
    return cache.get(path);
  }
  const titleCache = new Map();
  async function getDeclaredTitles(path) {
    if (!titleCache.has(path)) titleCache.set(path, declaredTitles(await getText(path), path));
    return titleCache.get(path);
  }
  const anchorCache = new Map();
  async function getAnchors(path) {
    if (!anchorCache.has(path)) anchorCache.set(path, headingAnchors(await getText(path)));
    return anchorCache.get(path);
  }
  const issues = [];
  const moduleFiles = [];
  for (const root of roots) {
    for await (const file of walk(root)) {
      if (/[/\\]modules[/\\]\d+[^/\\]*\.md$/.test(file)) moduleFiles.push(resolve(file));
    }
  }
  const byTrack = new Map();
  for (const file of new Set(moduleFiles)) {
    const trackKey = dirname(dirname(file));
    if (!byTrack.has(trackKey)) byTrack.set(trackKey, []);
    byTrack.get(trackKey).push(file);
  }
  for (const files of byTrack.values()) files.sort((a, b) => a.localeCompare(b));

  function addIssue(file, msg) {
    issues.push({ file, msg });
  }

  function resolveTarget(moduleFile, target, isLink) {
    const moduleDir = dirname(moduleFile);
    const trackDir = dirname(moduleDir);
    const clean = stripFragment(target);
    if (isLink) return resolve(moduleDir, clean);
    let resolved = resolve(moduleDir, clean);
    if (!existsSync(resolved)) resolved = resolve(trackDir, clean);
    if (!existsSync(resolved)) resolved = resolve(trackDir, 'examples', 'ts', clean);
    return resolved;
  }

  async function validateProof(proof, file, rel, label) {
    const isNonExec = /^non-executable\b/i.test(proof);
    const refs = [];
    const linkSpans = [];
    const codeMask = new Array(proof.length).fill(false);
    markInlineCode(codeMask, proof);
    for (const m of proof.matchAll(TEST_LINK_RE)) {
      const index = m.index ?? 0;
      if (codeMask[index]) continue;
      const end = index + m[0].length;
      linkSpans.push([index, end]);
      refs.push({ path: stripFragment(m[1]), index, end, isLink: true, isCode: false });
    }
    for (const m of proof.matchAll(TEST_PATH_RE)) {
      const index = m.index ?? 0;
      const end = index + m[0].length;
      const insideLink = linkSpans.some(([a, b]) => index >= a && index < b);
      if (insideLink) continue;
      refs.push({
        path: stripFragment(m[0]),
        index,
        end,
        isLink: false,
        isCode: codeMask[index] === true,
      });
    }
    refs.sort((a, b) => a.index - b.index);
    for (const ref of refs) {
      const resolved = resolveTarget(file, ref.path, ref.isLink);
      ref.resolved = resolved;
      if (!existsSync(resolved)) {
        addIssue(rel, `${label} references missing test file ${ref.path}`);
      } else if (
        /(?:^|\/)integration\//.test(resolved.replace(/\\/g, '/')) ||
        /\.integration\.[cm]?[jt]sx?$/.test(resolved)
      ) {
        addIssue(
          rel,
          `${label} references integration-only test file excluded from hermetic npm test: ${ref.path}`,
        );
      }
    }
    const candidates = collectTitleCandidates(proof, isNonExec);
    const uniqueCandidates = [];
    const seenCand = new Set();
    for (const c of candidates) {
      const key = `${c.kind}:${c.index}:${c.title}`;
      if (!seenCand.has(key)) {
        seenCand.add(key);
        uniqueCandidates.push(c);
      }
    }

    const pairCandidate = (cand) => {
      if (refs.length === 0) return null;
      if (cand.kind === 'arrow') {
        const anchor = cand.anchorIndex ?? cand.index;
        const before = refs.filter((r) => r.end <= anchor);
        if (before.length === 0) return null;
        const last = before[before.length - 1];
        const between = proof.slice(last.end, anchor);
        if (!/^[\s`]*$/.test(between)) return null;
        return last;
      }
      let best = null;
      let bestDist = Infinity;
      let bestIsBefore = false;
      for (const r of refs) {
        let dist;
        let isBefore = false;
        if (cand.index >= r.end) {
          dist = cand.index - r.end;
          isBefore = true;
        } else if (cand.end <= r.index) {
          dist = r.index - cand.end;
        } else {
          dist = 0;
        }
        if (dist < bestDist || (dist === bestDist && isBefore && !bestIsBefore)) {
          best = r;
          bestDist = dist;
          bestIsBefore = isBefore;
        }
      }
      return best;
    };

    if (isNonExec) {
      if (!/^non-executable\s+—\s+\S+/.test(proof)) {
        addIssue(
          rel,
          `${label} non-executable proof needs "non-executable — <specific reason>": ${proof.slice(0, 120)}`,
        );
      }
      for (const ref of refs) {
        const paired = uniqueCandidates.some((c) => pairCandidate(c) === ref);
        const after = proof.slice(ref.end, ref.end + 50);
        const before = proof.slice(Math.max(0, ref.index - 50), ref.index);
        const modelingContext =
          /^(?:only\s+)?models?\b/i.test(after.replace(/^[`'"]*\s*/, '')) ||
          /\bmodels?\s+(?:only\s+)?$/i.test(before);
        if (!paired && !modelingContext) {
          addIssue(
            rel,
            `${label} test-file reference inside non-executable proof without a paired declared test title: ${ref.path}`,
          );
        }
      }
      for (const cand of uniqueCandidates) {
        const ref = pairCandidate(cand);
        if (!ref) {
          addIssue(
            rel,
            `${label} test title has no paired test file reference: "${cand.title.slice(0, 120)}"`,
          );
          continue;
        }
        if (!existsSync(ref.resolved)) continue;
        const titles = await getDeclaredTitles(ref.resolved);
        if (!titles.has(cand.title)) {
          addIssue(
            rel,
            `${label} quoted test title not declared as an active leaf test in ${ref.path}: "${cand.title.slice(0, 120)}"`,
          );
        }
      }
      return;
    }

    const arrowCandidates = uniqueCandidates.filter((c) => c.kind === 'arrow');
    const linkedRefs = refs.filter((r) => r.isLink);
    if (arrowCandidates.length === 0 || refs.length === 0) {
      addIssue(
        rel,
        `${label} executable proof lacks an exact test title or test file path: ${proof.slice(0, 140)}`,
      );
      return;
    }
    if (linkedRefs.length === 0) {
      addIssue(
        rel,
        `${label} executable proof must link its test file in Markdown: ${proof.slice(0, 120)}`,
      );
    }
    for (const ref of refs) {
      const paired = uniqueCandidates.some((c) => pairCandidate(c) === ref);
      if (!paired) {
        addIssue(
          rel,
          `${label} test-file reference in executable proof without a paired declared test title: ${ref.path}`,
        );
      }
    }
    for (const cand of uniqueCandidates) {
      const ref = pairCandidate(cand);
      if (!ref) {
        addIssue(rel, `${label} test title has no paired test file: "${cand.title.slice(0, 120)}"`);
        continue;
      }
      if (!existsSync(ref.resolved)) continue;
      const titles = await getDeclaredTitles(ref.resolved);
      if (!titles.has(cand.title)) {
        addIssue(
          rel,
          `${label} test title not declared as an active leaf test in ${ref.path}: "${cand.title.slice(0, 120)}"`,
        );
      }
    }
  }

  let modules = 0;
  for (const file of new Set(moduleFiles)) {
    modules++;
    const text = await getText(file);
    const { sections: secs, duplicates: duplicateSections } = splitSections(text);
    const rel = relative(cwd, file);
    if (duplicateSections.length > 0) {
      addIssue(rel, `duplicate section heading(s): ${duplicateSections.join(', ')}`);
    }
    const studio = secs[STUDIO_SECTION];
    const expert = secs[EXPERT_SECTION];
    const continuity = secs[CONTINUITY_SECTION];

    if (TIER_LABEL_RE.test(text)) {
      addIssue(rel, 'module contains an audience-tier label (Beginner/Medior/Senior/Junior)');
    }
    if (!studio) addIssue(rel, 'missing Study Cases section');
    if (!expert) addIssue(rel, 'missing Expert and Niche Boundary Cases section');
    if (!continuity) addIssue(rel, 'missing Continuity section');
    const drillHeading = Object.keys(secs).find((heading) =>
      /^(?:\d+\.\s*)?Interview Drill\b/i.test(heading),
    );
    if (!drillHeading) {
      addIssue(rel, 'missing Interview Drill section');
    } else {
      const drillCount = (secs[drillHeading].match(/<details\b/gi) ?? []).length;
      if (drillCount < 5 || drillCount > 10) {
        addIssue(
          rel,
          `Interview Drill must contain 5–10 questions with <details> answers (found ${drillCount})`,
        );
      }
    }

    if (studio) {
      const studioLines = linesOutsideFences(studio);
      const studioBody = studioLines.join('\n');
      for (const line of studioLines) {
        if (isIllegalListLine(line)) {
          addIssue(rel, `Study Cases must use "- " bullets at column 0: ${line.slice(0, 100)}`);
        }
      }
      const caseHeads = [...studioBody.matchAll(/^\*\*Case (\d+): (.+?)\*\*\s*$/gm)];
      if (caseHeads.length < 2) {
        addIssue(
          rel,
          `Study Cases must have at least 2 **Case N: <title>** cases (found ${caseHeads.length})`,
        );
      }
      const seenTitles = new Set();
      for (let ci = 0; ci < caseHeads.length; ci++) {
        const num = Number(caseHeads[ci][1]);
        if (num !== ci + 1) {
          addIssue(
            rel,
            `Study Case numbers must be sequential starting at 1 (found Case ${caseHeads[ci][1]} at position ${ci + 1})`,
          );
        }
        const titleKey = caseHeads[ci][2].trim().toLowerCase();
        if (seenTitles.has(titleKey)) {
          addIssue(rel, `Study Cases duplicate case title: ${caseHeads[ci][2].trim()}`);
        }
        seenTitles.add(titleKey);
        const start = caseHeads[ci].index;
        const end = ci + 1 < caseHeads.length ? caseHeads[ci + 1].index : studioBody.length;
        const block = studioBody.slice(start, end);
        const leadins = block.split('\n').filter((l) => /^[-*+]\s/.test(l));
        if (leadins.length !== 3) {
          addIssue(
            rel,
            `Study Case ${caseHeads[ci][1]} must have exactly 3 bullets (found ${leadins.length})`,
          );
        }
        for (let li = 0; li < 3; li++) {
          if (!leadins[li]?.startsWith(LEADINS[li])) {
            addIssue(
              rel,
              `Study Case ${caseHeads[ci][1]} bullet ${li + 1} must start with ${LEADINS[li]}`,
            );
          }
        }
      }
      for (const line of studioLines) {
        const proofMatches = [...line.matchAll(/Proof:/g)];
        if (proofMatches.length > 1) {
          addIssue(rel, 'Study Cases line has multiple Proof: markers');
        }
        const hasLink = [...line.matchAll(TEST_LINK_RE)].length > 0;
        const hasPath = [...line.matchAll(TEST_PATH_RE)].length > 0;
        if (proofMatches.length > 0) {
          const proofIdx = proofMatches[0].index ?? 0;
          if (hasTestRefOutsideCode(line.slice(0, proofIdx))) {
            addIssue(rel, 'Study Cases test citation before Proof: must be inside the Proof: tail');
          }
          await validateProof(
            line.slice(proofIdx + 'Proof:'.length).trim(),
            file,
            rel,
            'Study Case',
          );
        } else if (hasLink || hasPath) {
          await validateProof(line.trim(), file, rel, 'Study Case');
        }
      }
    }

    if (expert) {
      const expertLines = linesOutsideFences(expert);
      for (const line of expertLines) {
        if (isIllegalListLine(line)) {
          addIssue(rel, `Expert must use "- " bullets at column 0: ${line.slice(0, 100)}`);
        }
      }
      const bullets = expertLines.filter((l) => l.startsWith('- '));
      if (bullets.length < 2 || bullets.length > 4) {
        addIssue(rel, `Expert must have 2-4 bullets (found ${bullets.length})`);
      }
      const seenExpertTitles = new Set();
      for (const bullet of bullets) {
        if (!bullet.startsWith('- **') || !bullet.includes(' — Trigger:**')) {
          addIssue(
            rel,
            `Expert bullet must use canonical "- **<Title> — Trigger:**" form: ${bullet.slice(0, 100)}`,
          );
        }
        const titleMatch = bullet.match(/^- \*\*(.+?) — Trigger:\*\*/);
        if (titleMatch) {
          const titleKey = titleMatch[1].trim().toLowerCase();
          if (seenExpertTitles.has(titleKey)) {
            addIssue(rel, `Expert duplicate bullet title: ${titleMatch[1].trim()}`);
          }
          seenExpertTitles.add(titleKey);
        }
        for (const lead of [
          '**Observable signal:**',
          '**Blast radius:**',
          '**Decision/containment rule:**',
        ]) {
          if (!bullet.includes(lead)) {
            addIssue(rel, `Expert bullet missing bold ${lead}: ${bullet.slice(0, 100)}`);
          }
        }
        const proofMatches = [...bullet.matchAll(/Proof:/g)];
        if (proofMatches.length === 0) {
          addIssue(rel, `Expert bullet missing Proof: ${bullet.slice(0, 100)}`);
          continue;
        }
        if (proofMatches.length > 1) {
          addIssue(rel, `Expert bullet has multiple Proof: markers: ${bullet.slice(0, 100)}`);
        }
        const proofIdx = proofMatches[0].index ?? 0;
        if (hasTestRefOutsideCode(bullet.slice(0, proofIdx))) {
          addIssue(rel, 'Expert test citation before Proof: must be inside the Proof: tail');
        }
        await validateProof(bullet.slice(proofIdx + 'Proof:'.length).trim(), file, rel, 'Expert');
      }
      for (const line of expertLines) {
        if (line.trim() === '' || line.startsWith('- ')) continue;
        const proofMatches = [...line.matchAll(/Proof:/g)];
        if (proofMatches.length > 1) {
          addIssue(rel, 'Expert line has multiple Proof: markers');
        }
        const hasLink = [...line.matchAll(TEST_LINK_RE)].length > 0;
        const hasPath = [...line.matchAll(TEST_PATH_RE)].length > 0;
        if (proofMatches.length > 0) {
          const proofIdx = proofMatches[0].index ?? 0;
          if (hasTestRefOutsideCode(line.slice(0, proofIdx))) {
            addIssue(rel, 'Expert non-bullet test citation before Proof: must be inside Proof:');
          }
          await validateProof(
            line.slice(proofIdx + 'Proof:'.length).trim(),
            file,
            rel,
            'Expert non-bullet line',
          );
        } else if (hasLink || hasPath) {
          await validateProof(line.trim(), file, rel, 'Expert non-bullet line');
        }
      }
    }

    if (continuity) {
      const continuityClean = linesOutsideFences(continuity).join('\n');
      const continuityMask = new Array(continuityClean.length).fill(false);
      markInlineCode(continuityMask, continuityClean);
      const links = [];
      for (const m of continuityClean.matchAll(LINK_RE)) {
        const idx = m.index ?? 0;
        if (continuityMask[idx]) continue;
        links.push({ label: m[1], target: m[2].replace(/^<|>$/g, ''), index: idx });
      }
      const hasStudyPath = links.some((l) => stripFragment(l.target) === '../STUDY-PATH.md');
      if (!hasStudyPath) {
        addIssue(rel, 'Continuity missing a ../STUDY-PATH.md link');
      }
      for (const { label, target } of links) {
        const modNum = label.match(/(?:^|[·(\s—–[\]:])Module\s+(\d+)(?=\s|[:.,;/—–)\]]|$)/);
        const targetMod =
          target.match(/modules\/(\d+)-[^)#]*\.md/) || target.match(/(?:^|\/)(\d+)-[^)#]*\.md/);
        const tmodNum = targetMod ? (targetMod[1] ?? targetMod[2]) : null;
        if (modNum && tmodNum && Number(modNum[1]) !== Number(tmodNum)) {
          addIssue(
            rel,
            `Continuity label says Module ${modNum[1]} but target is module ${tmodNum}: ${label.slice(0, 100)}`,
          );
        }
        const secParts = label.match(
          /(?:^|[·(\s—–[\]:])Module\s+\d+\s+§\s*(\d+(?:\.\d+)*)([\s\S]*)$/,
        );
        if (secParts && target.includes('#') && !/^https?:\/\//.test(target)) {
          const num = secParts[1];
          let rest = (secParts[2] ?? '').replace(/^[\s:—-]+/, '');
          const cut = rest.search(/\s*(?:\(|·)/);
          if (cut !== -1) rest = rest.slice(0, cut);
          const labelTitle = rest.trim();
          const fragRaw = target.slice(target.indexOf('#') + 1);
          const frag = decodeURIComponent(fragRaw).toLowerCase();
          const prefixes = [num.replace(/\./g, '-'), num.replace(/\./g, '')];
          const targetRel = stripFragment(target);
          const targetPath = targetRel === '' ? file : resolve(dirname(file), targetRel);
          const anchors =
            existsSync(targetPath) && statSync(targetPath).isFile()
              ? await getAnchors(targetPath)
              : null;
          const entry = anchors ? anchors.entries.find((e) => e.slug === frag) : null;
          let matches = false;
          if (entry) {
            const headingNum = entry.text.match(/^(\d+(?:\.\d+)*)(?:[.)]|:)?(?:\s|$)/);
            if (headingNum) {
              matches = headingNum[1] === num;
            } else {
              const numEsc = num.replace(/\./g, '\\.');
              const hasNum = new RegExp(`(?:^|\\s)${numEsc}(?::|\\s|$)`).test(entry.text);
              const hasTitle =
                !labelTitle || entry.text.toLowerCase().includes(labelTitle.toLowerCase());
              matches = hasNum && hasTitle;
            }
          } else if (labelTitle) {
            const titleSlug = ghSlug(`${num} ${labelTitle}`);
            matches = frag === titleSlug || frag.startsWith(`${titleSlug}-`);
          } else {
            matches = prefixes.some((p) => frag === p);
          }
          if (!matches) {
            addIssue(
              rel,
              `Continuity label says §${num} but target anchor does not match that section: ${label.slice(0, 100)}`,
            );
          }
        }
        if (
          /(?:^|\/)readme\.md(?:#.*)?$/i.test(target) &&
          !/pending[- ]owning[- ]module gap|pending-owner-gap/i.test(label)
        ) {
          addIssue(
            rel,
            `Continuity cross-track link points at a bare README: ${label.slice(0, 90)}`,
          );
        }
        const trackPrefixMatch = stripFragment(target).match(
          /(?:^|\/)([^/]+)\/modules\/\d+-[^/]+\.md$/,
        );
        if (trackPrefixMatch) {
          const targetPath = resolve(dirname(file), stripFragment(target));
          const ownTrackDir = resolve(dirname(file), '..');
          if (!targetPath.startsWith(`${ownTrackDir}/`)) {
            const owningTrack = trackPrefixMatch[1];
            if (!label.includes(`${owningTrack} · `)) {
              addIssue(
                rel,
                `Continuity cross-track link label must include "${owningTrack} · " prefix: ${label.slice(0, 100)}`,
              );
            }
          }
        }
      }
      const routeLines = continuityClean
        .split('\n')
        .filter((l) => /^\s*(?:[-*+]\s+)?\*\*Route next:\*\*/.test(l));
      if (routeLines.length > 1) {
        addIssue(rel, 'Continuity has duplicate Route next lines');
      }
      for (const routeLine of routeLines) {
        const routeLink = routeLine.match(new RegExp(LINK_RE.source));
        if (!routeLink) {
          addIssue(rel, 'Route next line has no markdown link to the next stop');
        } else {
          const target = routeLink[2].replace(/^<|>$/g, '');
          if (!/\.md(?:#.*)?$/.test(target)) {
            addIssue(
              rel,
              `Route next target is not a module Markdown link: ${target.slice(0, 80)}`,
            );
          } else {
            const clean = stripFragment(target);
            const targetPath = resolve(dirname(file), clean);
            if (targetPath === resolve(file)) {
              addIssue(rel, `Route next links to itself: ${target.slice(0, 80)}`);
            }
            if (!existsSync(targetPath)) {
              addIssue(rel, `Route next target does not exist: ${target.slice(0, 80)}`);
            }
          }
        }
      }
    }
  }

  // Bidirectional numeric Previous/Next chain per track.
  for (const files of byTrack.values()) {
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const text = await getText(file);
      const { sections: chainSecs } = splitSections(text);
      const continuity = linesOutsideFences(chainSecs[CONTINUITY_SECTION] ?? '').join('\n');
      const rel = relative(cwd, file);
      const prevLines = continuity
        .split('\n')
        .filter((l) => /^\s*(?:[-*+]\s+)?\*\*Previous module:\*\*/.test(l));
      const nextLines = continuity
        .split('\n')
        .filter((l) => /^\s*(?:[-*+]\s+)?\*\*Next module:\*\*/.test(l));
      if (prevLines.length > 1) addIssue(rel, 'Continuity has duplicate Previous module lines');
      if (nextLines.length > 1) addIssue(rel, 'Continuity has duplicate Next module lines');
      const expectedPrev = i > 0 ? files[i - 1] : null;
      const expectedNext = i + 1 < files.length ? files[i + 1] : null;
      const validateNav = (lines, expected, name) => {
        if (lines.length === 0) {
          if (expected) addIssue(rel, `${name} link missing; must be ${expected}`);
          return;
        }
        for (const line of lines) {
          const lm = line.match(new RegExp(LINK_RE.source));
          const target = lm ? lm[2].replace(/^<|>$/g, '') : null;
          const resolved = target ? resolve(dirname(file), stripFragment(target)) : null;
          if (expected) {
            if (resolved !== expected) {
              addIssue(rel, `${name} link ${target ?? 'missing'} must be ${expected}`);
            }
          } else if (resolved !== null) {
            addIssue(
              rel,
              `${name} link ${target} must be absent for the ${
                name === 'Previous' ? 'first' : 'last'
              } module`,
            );
          }
        }
      };
      validateNav(prevLines, expectedPrev, 'Previous module');
      validateNav(nextLines, expectedNext, 'Next module');
    }
  }

  // Track-level docs: STUDY-PATH ladder, module coverage, and tier-label scan.
  for (const [trackDir, files] of byTrack.entries()) {
    const trackRel = relative(cwd, trackDir);
    const studyPath = join(trackDir, 'STUDY-PATH.md');
    if (!existsSync(studyPath)) {
      addIssue(trackRel, 'missing STUDY-PATH.md');
    } else {
      const studyText = await getText(studyPath);
      const ladder = extractMasteryLadder(studyText);
      if (!ladder.found) {
        addIssue(relative(cwd, studyPath), 'STUDY-PATH.md has no Mastery Ladder section');
      } else {
        const ladderClean = linesOutsideFences(ladder.text).join('\n');
        const ladderLines = ladderClean.split('\n');
        const moduleNames = files.map((f) => basename(f));
        for (const file of files) {
          const name = basename(file);
          const rows = ladderLines.filter((line) => {
            if (!hasBoundedToken(line, name)) return false;
            let first = null;
            let firstIdx = Infinity;
            for (const mn of moduleNames) {
              const tokenRe = new RegExp(
                `(?<![\\w.-])${mn.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w.-])`,
              );
              const idx = line.search(tokenRe);
              if (idx !== -1 && idx < firstIdx) {
                firstIdx = idx;
                first = mn;
              }
            }
            return first === name;
          });
          if (rows.length === 0) {
            addIssue(
              relative(cwd, studyPath),
              `STUDY-PATH.md Mastery Ladder does not reference module ${name}`,
            );
          } else {
            let expertLinked = false;
            let studyLinked = false;
            for (const row of rows) {
              const rowMask = new Array(row.length).fill(false);
              markInlineCode(rowMask, row);
              for (const m of row.matchAll(LINK_RE)) {
                if (rowMask[m.index ?? 0]) continue;
                const target = m[2].replace(/^<|>$/g, '').trim();
                if (/^https?:\/\//.test(target)) continue;
                const hashIdx = target.indexOf('#');
                if (hashIdx === -1) continue;
                if (resolve(dirname(studyPath), stripFragment(target)) !== resolve(file)) continue;
                const anchor = target.slice(hashIdx + 1).toLowerCase();
                if (anchor === 'expert-and-niche-boundary-cases') expertLinked = true;
                if (anchor === 'study-cases-common-failure-modes-vs-production-practice') {
                  studyLinked = true;
                }
              }
              if (expertLinked && studyLinked) break;
            }
            if (!expertLinked) {
              addIssue(
                relative(cwd, studyPath),
                `STUDY-PATH.md Mastery Ladder row for ${name} lacks an Expert-section anchor`,
              );
            }
            if (!studyLinked) {
              addIssue(
                relative(cwd, studyPath),
                `STUDY-PATH.md Mastery Ladder row for ${name} lacks a Study Cases anchor`,
              );
            }
          }
        }
      }
    }
    const moduleSet = new Set(files);
    for await (const md of walk(trackDir)) {
      const resolved = resolve(md);
      if (moduleSet.has(resolved)) continue;
      const mdText = await getText(resolved);
      if (TIER_LABEL_RE.test(mdText)) {
        addIssue(
          relative(cwd, resolved),
          'contains an audience-tier label (Beginner/Medior/Senior/Junior)',
        );
      }
    }
  }

  for (const i of issues) console.log(`FAIL ${i.file}: ${i.msg}`);
  console.log(`proof-check: ${modules} module(s), ${issues.length} issue(s)`);
  process.exitCode = issues.length ? 1 : 0;
}

await main();
