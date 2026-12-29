// Pure parsing of a Card and a diff, the miss list, and the retry answer, for oracle-edit.mjs.
import { holdsChangedName, readChangedCalls } from './changed-call-core.mjs';
import { codeSpans, foldPath } from './gate-core.mjs';

const HUNK = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/;
const TAG = /\[(R\d+-\d+|Q-[a-z0-9-]+)\]/g;
// A case title opener: text with no quote or `(` before one `(`, then an optional `name =`, then a quote and the tag.
const OPENER = /^[^'"`(]*\(\s*(?:\w+\s*=\s*)?['"`]\[(R\d+-\d+|Q-[a-z0-9-]+)\]/;

export function backticked(text) {
  return codeSpans(text).map((span) => span.replace(/\/+$/, ''));
}

// True when the Git `path` is one of the Card `roots` or lies under one.
export function under(path, roots, ignoreCase = false) {
  const bare = foldPath(path, ignoreCase);
  return roots.map((root) => foldPath(root, ignoreCase)).some((root) => bare === root || bare.startsWith(`${root}/`));
}

// The `## <id> - ...` Card's check inputs, or null when there is no such Card.
export function parseCard(text, id) {
  const card = text.split(/(?<![^\n])(?=## )/).find((c) => c.startsWith(`## ${id} - `));
  if (card === undefined) return null;
  const field = (name) => new RegExp(`^- \\*\\*${name}:\\*\\*([^\\n]*)`, 'm').exec(card)?.[1].trim() ?? '';
  return {
    kind: field('Kind'),
    scope: field('Scope'),
    paths: backticked(field('Acceptance tests')),
    adds: field('Adds')
      .split(',')
      .map((value) => value.replaceAll('`', '').trim())
      .filter((value) => value !== ''),
    ...readChangedCalls(card),
    retried: /^- \*\*Repair retry:\*\*/m.test(card),
  };
}

// Every removed and added line of a `git diff -U0`: removed lines carry old file numbers, added lines new ones.
export function parseDiff(diffText) {
  const lines = [];
  let oldPath = '';
  let newPath = '';
  let oldLine = 0;
  let newLine = 0;
  let oldLeft = 0;
  let newLeft = 0;
  // A header path, without the quotes or the trailing tab git may put around it, and without its a/ or b/.
  const headerPath = (raw) => unquote(raw.replace(/\r?\t?$/, '')).slice(2);
  for (const raw of diffText.split('\n')) {
    const text = raw.replace(/\r$/, '');
    // Inside a hunk the header counts decide, so a removed `-- x` line is not read as a `---` header.
    if (oldLeft > 0 && raw.startsWith('-')) {
      lines.push({ path: oldPath, sign: '-', line: oldLine, text: text.slice(1) });
      oldLine += 1;
      oldLeft -= 1;
    } else if (newLeft > 0 && raw.startsWith('+')) {
      lines.push({ path: newPath, sign: '+', line: newLine, text: text.slice(1) });
      newLine += 1;
      newLeft -= 1;
    } else if (raw.startsWith('--- ')) {
      oldPath = headerPath(raw.slice(4));
    } else if (raw.startsWith('+++ ')) {
      newPath = headerPath(raw.slice(4));
    } else {
      const hunk = HUNK.exec(raw);
      if (hunk === null) continue;
      oldLine = Number(hunk[1]);
      oldLeft = Number(hunk[2] ?? 1);
      newLine = Number(hunk[3]);
      newLeft = Number(hunk[4] ?? 1);
    }
  }
  return lines;
}

const C_ESCAPES = { '\\': '\\', '"': '"', a: '\x07', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t', v: '\v' };

// A header path in double quotes, with git's C-style escapes decoded; an unquoted path is returned as it is.
function unquote(raw) {
  const quoted = /^"([\s\S]*)"$/.exec(raw);
  if (quoted === null) return raw;
  return quoted[1].replace(/\\(\\|"|[abfnrtv]|[0-7]{3})/g, (_, esc) =>
    esc.length === 3 ? String.fromCharCode(parseInt(esc, 8)) : C_ESCAPES[esc],
  );
}

// Why the changed `path` of a call Card may not change, or null. `texts` holds its text at the base and now.
function callPathMiss(path, { newFiles, texts, calls }) {
  if (newFiles.includes(path)) return `${path} is a new file`;
  if (calls.length === 0 || holdsChangedName(texts.get(path), calls)) return null;
  return `${path} calls no changed function`;
}

// The located miss of a changed path as a whole, or null.
function pathMiss(path, input) {
  const { scope, paths, ignoreCase } = input;
  let miss = null;
  if (!under(path, paths, ignoreCase)) miss = `${path} outside the Card's Acceptance tests`;
  else if (scope === 'call') miss = callPathMiss(path, input);
  return miss === null ? null : { path, line: 0, miss };
}

// What one added line of a regression Card breaks; every Adds ID it names is put into `tagged`.
function addedLineMisses(text, adds, tagged) {
  for (const [, id] of text.matchAll(TAG)) {
    if (adds.includes(id)) tagged.add(id);
  }
  const opener = OPENER.exec(text);
  return opener === null || adds.includes(opener[1]) ? [] : [`new case tag ${opener[1]} is not in Adds`];
}

function lineMisses({ sign, text }, { scope, adds, assertRe }, tagged) {
  if (scope !== 'regression') return text.search(assertRe) === -1 ? [] : ['assert line changed'];
  return sign === '-' ? ['locked line removed or changed'] : addedLineMisses(text, adds, tagged);
}

// The misses of the Card's own fields, which have no path.
function fieldMisses({ scope, adds, calls, bad }, tagged) {
  if (scope === 'regression') {
    const none = adds.length === 0 ? ['no Adds line'] : [];
    return [...none, ...adds.filter((id) => !tagged.has(id)).map((id) => `${id} has no new case`)];
  }
  if (scope !== 'call') return [];
  if (calls.length === 0 && bad.length === 0) return ['no Changed calls line'];
  return bad.map((text) => `Changed calls line not usable: ${text}`);
}

function byPathThenLine(a, b) {
  if (a.path === b.path) return a.line - b.line;
  return a.path < b.path ? -1 : 1;
}

// The misses in path then line order, with the Adds ID or Changed calls misses last.
export function findMisses({ calls = [], bad = [], newFiles = [], texts = new Map(), ignoreCase = false, ...rest }) {
  const input = { ...rest, calls, bad, newFiles, texts, ignoreCase };
  const located = input.changed.map((path) => pathMiss(path, input)).filter((entry) => entry !== null);
  const tagged = new Set();
  for (const changedLine of input.lines) {
    const { path, line } = changedLine;
    for (const what of lineMisses(changedLine, input, tagged)) {
      located.push({ path, line, miss: `${path}:${line} ${what}` });
    }
  }
  located.sort(byPathThenLine);
  return [...located.map((entry) => entry.miss), ...fieldMisses(input, tagged)];
}

// A --miss text that leaves the draft usable: the lint, format, and exception lines of focused-lint.mjs.
const KEPT_GIVEN = /^(?:lint|format|exception): /;

const isTagMiss = (miss) =>
  miss.endsWith('has no new case') || (miss.includes('new case tag ') && miss.endsWith(' is not in Adds'));

// The exit code and stdout lines of `retry`; the first rule that matches decides. `editMisses` are the misses of
// `check`, `given` the --miss texts, and `removedAsserts` the removed locked assertion lines as { path, line }.
export function retryOf({ id, retried, removedAsserts, editMisses, given }) {
  if (retried) return { code: 1, lines: [`Retry: none - ${id} already had its retry`] };
  const [removed] = [...removedAsserts].sort(byPathThenLine);
  if (removed !== undefined) {
    return { code: 1, lines: [`Retry: none - locked assertion line changed: ${removed.path}:${removed.line}`] };
  }
  const others = given.map((text) => text.replace(/\s+/g, ' ').trim());
  const misses = [...editMisses, ...others];
  if (misses.length === 0) return { code: 3, lines: [`Oracle edit stopped: no miss for ${id}`] };
  const keep = editMisses.every(isTagMiss) && others.every((text) => KEPT_GIVEN.test(text));
  const [verdict, label] = keep ? ['keep', 'Tag retry'] : ['restore', 'Repair retry'];
  return { code: 0, lines: [`Retry: ${verdict}`, `${label}: ${id} - ${misses.join('; ')}`] };
}
