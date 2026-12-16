// Pure parsing of a Card and a diff, and the miss list, for oracle-edit.mjs.
import { codeSpans } from './gate-core.mjs';

const HUNK = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/;
const TAG = /\[(R\d+-\d+|Q-[a-z0-9-]+)\]/g;
// A case title opener: text with no quote or `(` before one `(`, then an optional `name =`, then a quote and the tag.
const OPENER = /^[^'"`(]*\(\s*(?:\w+\s*=\s*)?['"`]\[(R\d+-\d+|Q-[a-z0-9-]+)\]/;

export function backticked(text) {
  return codeSpans(text).map((span) => span.replace(/\/+$/, ''));
}

const under = (path, roots) => roots.some((root) => path === root || path.startsWith(`${root}/`));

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
    esc.length === 3 ? String.fromCharCode(parseInt(esc, 8)) : C_ESCAPES[esc]);
}

// The misses in path then line order, with the Adds ID misses last.
export function findMisses({ scope, paths, adds, changed, lines, assertRe }) {
  const located = changed
    .filter((path) => !under(path, paths))
    .map((path) => ({ path, line: 0, miss: `${path} outside the Card's Acceptance tests` }));
  const miss = (path, line, what) => located.push({ path, line, miss: `${path}:${line} ${what}` });
  const tagged = new Set();
  for (const { path, sign, line, text } of lines) {
    if (scope === 'fixture') {
      if (text.search(assertRe) !== -1) miss(path, line, 'assert line changed');
    } else if (sign === '-') {
      miss(path, line, 'locked line removed or changed');
    } else {
      for (const [, id] of text.matchAll(TAG)) {
        if (adds.includes(id)) tagged.add(id);
      }
      const opener = OPENER.exec(text);
      if (opener !== null && !adds.includes(opener[1])) miss(path, line, `new case tag ${opener[1]} is not in Adds`);
    }
  }
  located.sort((a, b) => (a.path === b.path ? a.line - b.line : a.path < b.path ? -1 : 1));
  const misses = located.map((entry) => entry.miss);
  if (scope === 'regression') {
    if (adds.length === 0) misses.push('no Adds line');
    misses.push(...adds.filter((id) => !tagged.has(id)).map((id) => `${id} has no new case`));
  }
  return misses;
}
