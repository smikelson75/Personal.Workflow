// Oracle edit check: tells /pull-work whether a fixture or regression test-fix Card's uncommitted Oracle edit keeps every locked assertion.
// Read-only: it reads the plan, the phase file, and untracked files, writes nothing, and runs only git diff and git ls-files.
// Exit 0: pass line. Exit 1: fail lines. Exit 2: usage on stderr. Exit 3: stop line.
// Usage: node oracle-edit.mjs check <slug> <SNN>   (run from the repository root)
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { codeSpans } from './gate-core.mjs';

const USAGE = 'usage: node oracle-edit.mjs check <slug> <SNN>';
const CARD_ID = /^S\d{2,}$/;
const HUNK = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/;
const TAG = /\[(R\d+-\d+|Q-[a-z0-9-]+)\]/g;

// A stop (exit 3): one line for stdout.
class EditStop extends Error {
  constructor(reason) {
    super(`Oracle edit stopped: ${reason}`);
  }
}

function backticked(text) {
  return codeSpans(text).map((span) => span.replace(/\/+$/, ''));
}

const under = (path, roots) => roots.some((root) => path === root || path.startsWith(`${root}/`));

// The `## <id> - ...` Card's check inputs, or null when there is no such Card.
export function parseCard(text, id) {
  const card = text.split(/^(?=## )/m).find((c) => c.startsWith(`## ${id} - `));
  if (card === undefined) return null;
  const field = (name) => new RegExp(`^- \\*\\*${name}:\\*\\*(.*)$`, 'm').exec(card)?.[1].trim() ?? '';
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
        else miss(path, line, `new case tag ${id} is not in Adds`);
      }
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

// --literal-pathspecs keeps a Card or Oracle path from being read as a pattern.
function git(args) {
  return execFileSync('git', ['--literal-pathspecs', '-c', 'core.quotepath=false', ...args], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

const names = (output) => output.split('\0').filter((name) => name !== '');
const untracked = (paths) => names(git(['ls-files', '-z', '--others', '--exclude-standard', '--', ...paths]));

function untrackedLines(path) {
  const text = readFileSync(path, 'utf8').split(/\r?\n/);
  if (text.at(-1) === '') text.pop();
  return text.map((line, index) => ({ path, sign: '+', line: index + 1, text: line }));
}

// The removed and added lines under the Card paths. With no path, git would diff the whole tree.
function cardLines(base, paths) {
  if (paths.length === 0) return [];
  // The flags override user config and attributes that would hide or reshape lines.
  const diff = git([
    'diff', '-U0', '--inter-hunk-context=0', '--text', '--no-renames', '--no-color', '--no-ext-diff', '--no-textconv',
    '--src-prefix=a/', '--dst-prefix=b/', base, '--', ...paths,
  ]);
  return [...parseDiff(diff), ...untracked(paths).flatMap(untrackedLines)];
}

function readInputs(slug, id) {
  const planDir = `.workflow/plans/${slug}`;
  let plan;
  try {
    plan = readFileSync(`${planDir}/plan.md`, 'utf8');
  } catch {
    throw new EditStop(`missing ${planDir}/plan.md`);
  }
  const phase = readdirSync(planDir).filter((n) => /^phase-\d+\.md$/.test(n)).sort().at(-1);
  if (phase === undefined) throw new EditStop('no phase file');
  const text = readFileSync(`${planDir}/${phase}`, 'utf8');
  const card = parseCard(text, id);
  if (card === null) throw new EditStop(`no Card ${id}`);
  if (card.kind !== 'test-fix' || !['fixture', 'regression'].includes(card.scope)) {
    throw new EditStop(`${id} is not a fixture or regression test-fix Card`);
  }
  const oracle = backticked(/^- Oracle: (.*)$/m.exec(plan)?.[1] ?? '');
  if (oracle.length === 0) throw new EditStop('no Oracle line');
  const lane = /^- Lane: (\S+)/m.exec(plan)?.[1];
  const locked = /^- Tests locked: `([0-9a-f]{7,40})`/m.exec(plan)?.[1];
  const base = lane === 'small' || locked === undefined ? 'HEAD' : locked;
  const header = text.split(/^## S\d+ /m)[0];
  const assertSource = /^ {2}- assert: `(.+)`\s*$/m.exec(header)?.[1];
  // Without the regex a fixture edit cannot be judged, so it must not pass.
  if (card.scope === 'fixture' && assertSource === undefined) throw new Error('no assert line in the phase header');
  const assertRe = assertSource === undefined ? null : new RegExp(assertSource);
  return { card, oracle, base, assertRe };
}

function check(slug, id) {
  const { card, oracle, base, assertRe } = readInputs(slug, id);
  const changed = [
    ...names(git(['diff', '--name-only', '-z', '--no-renames', base, '--', ...oracle])),
    ...untracked(oracle),
  ];
  const misses = findMisses({ ...card, changed, lines: cardLines(base, card.paths), assertRe });
  if (misses.length === 0) return { code: 0, lines: [`Oracle edit check: pass (${card.scope})`] };
  return { code: 1, lines: misses.map((miss) => `Oracle edit check: fail - ${miss}`) };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2);
  const [verb, slug, id] = argv;
  if (argv.length !== 3 || verb !== 'check' || !CARD_ID.test(id)) {
    process.stderr.write(`${USAGE}\n`);
    process.exitCode = 2;
  } else {
    try {
      const { code, lines } = check(slug, id);
      process.stdout.write(`${lines.join('\n')}\n`);
      process.exitCode = code;
    } catch (err) {
      if (err instanceof EditStop) {
        process.stdout.write(`${err.message}\n`);
        process.exitCode = 3;
      } else {
        process.stderr.write(`${err.message}\n`);
        process.exitCode = 1;
      }
    }
  }
}
