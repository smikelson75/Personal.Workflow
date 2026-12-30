// Oracle edit check: tells /pull-work whether a fixture, regression, or call test-fix Card's uncommitted Oracle edit
// keeps every locked assertion, whether a move Card's edit moved exactly its cases, and whether a Card whose draft
// missed gets its one retry.
// Read-only: it reads the plan, the phase file, and changed files, writes nothing, and runs only git diff, ls-files,
// ls-tree, cat-file, and config --bool.
// check exits 0: pass line. 1: fail lines. retry exits 0: keep or restore, and the Brief line. 1: no retry.
// Both exit 2: usage on stderr. 3: stop line.
// Usage (run from the repository root):
//   node oracle-edit.mjs check <slug> <SNN>
//   node oracle-edit.mjs retry <slug> <SNN> [--miss "<text>"]...
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { foldPath } from './gate-core.mjs';
import { pathsAtRef } from './lint-paths.mjs';
import { backticked, findMisses, lockedRemovals, parseCard, parseDiff, retryOf, under } from './oracle-edit-core.mjs';

const USAGE = [
  'usage: node oracle-edit.mjs check <slug> <SNN>',
  'usage: node oracle-edit.mjs retry <slug> <SNN> [--miss "<text>"]...',
].join('\n');
const CARD_ID = /^S\d{2,}$/;

// A stop (exit 3): one line for stdout.
class EditStop extends Error {
  constructor(reason) {
    super(`Oracle edit stopped: ${reason}`);
  }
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
    'diff',
    '-U0',
    '--inter-hunk-context=0',
    '--text',
    '--no-renames',
    '--no-color',
    '--no-ext-diff',
    '--no-textconv',
    '--src-prefix=a/',
    '--dst-prefix=b/',
    base,
    '--',
    ...paths,
  ]);
  return [...parseDiff(diff), ...untracked(paths).flatMap(untrackedLines)];
}

// git config exits 1 when the key is unset.
function ignoresCase() {
  try {
    return git(['config', '--bool', 'core.ignorecase']).trim() === 'true';
  } catch (err) {
    if (err.status === 1) return false;
    throw err;
  }
}

// The text of `path` at the base and in the working tree; a side without the file is empty.
function bothTexts(base, path) {
  const atBase = names(git(['ls-tree', '-z', '--name-only', base, '--', path])).length > 0;
  return [
    atBase ? git(['cat-file', 'blob', `${base}:${path}`]) : '',
    existsSync(path) ? readFileSync(path, 'utf8') : '',
  ];
}

// The texts of each old file and unit suite of a move Card, keyed as on the Card; a side without the file is null.
// Both sides are read under the name that Git lists, which may differ from the Card's in letter case.
function moveTexts(base, moves, ignoreCase) {
  const listed = names(git(['ls-files', '-z', '--cached', '--others', '--exclude-standard']));
  const fold = (path) => foldPath(path, ignoreCase);
  const nameNow = (path) => (listed.includes(path) ? path : (listed.find((name) => fold(name) === fold(path)) ?? path));
  const textsOf = (path) => {
    const [atBase] = pathsAtRef(process.cwd(), base, [path], ignoreCase);
    const now = nameNow(path);
    return [
      atBase === undefined ? null : git(['cat-file', 'blob', `${base}:${atBase}`]),
      existsSync(now) ? readFileSync(now, 'utf8') : null,
    ];
  };
  const paths = new Set(moves.flatMap(({ path, to }) => [path, ...to]));
  return new Map([...paths].map((path) => [path, textsOf(path)]));
}

// The texts that the check of the Card's scope reads.
function scopeTexts({ scope, moves }, base, ofCard, ignoreCase) {
  if (scope === 'move') return moveTexts(base, moves, ignoreCase);
  return new Map(scope === 'call' ? ofCard.map((path) => [path, bothTexts(base, path)]) : []);
}

function readInputs(slug, id) {
  const planDir = `.workflow/plans/${slug}`;
  let plan;
  try {
    plan = readFileSync(`${planDir}/plan.md`, 'utf8');
  } catch {
    throw new EditStop(`missing ${planDir}/plan.md`);
  }
  const phase = readdirSync(planDir)
    .filter((n) => /^phase-\d+\.md$/.test(n))
    .sort()
    .at(-1);
  if (phase === undefined) throw new EditStop('no phase file');
  const text = readFileSync(`${planDir}/${phase}`, 'utf8');
  const card = parseCard(text, id);
  if (card === null) throw new EditStop(`no Card ${id}`);
  if (card.kind !== 'test-fix' || !['fixture', 'regression', 'call', 'move'].includes(card.scope)) {
    throw new EditStop(`${id} is not a fixture, regression, or call test-fix Card`);
  }
  const oracle = backticked(/^- Oracle: ([^\n]*)/m.exec(plan)?.[1] ?? '');
  if (oracle.length === 0) throw new EditStop('no Oracle line');
  const lane = /^- Lane: (\S+)/m.exec(plan)?.[1];
  const locked = /^- Tests locked: `([0-9a-f]{7,40})`/m.exec(plan)?.[1];
  const base = lane === 'small' || locked === undefined ? 'HEAD' : locked;
  const header = text.split(/(?<![^\n])## S\d+ /)[0];
  const assertSource = /^ {2}- assert: `([^\n]+)`[ \t]*\r?(?=\n|(?![\s\S]))/m.exec(header)?.[1];
  // Without the regex a fixture, call, or move edit cannot be judged, so it must not pass.
  if (card.scope !== 'regression' && assertSource === undefined) throw new Error('no assert line in the phase header');
  const assertRe = assertSource === undefined ? null : new RegExp(assertSource);
  return { card, oracle, base, assertRe };
}

// The Card's uncommitted Oracle edit, and its misses.
function judge(slug, id) {
  const { card, oracle, base, assertRe } = readInputs(slug, id);
  const newFiles = untracked(oracle);
  const changed = [...names(git(['diff', '--name-only', '-z', '--no-renames', base, '--', ...oracle])), ...newFiles];
  const ignoreCase = ignoresCase();
  const ofCard = changed.filter((path) => under(path, card.paths, ignoreCase));
  const texts = scopeTexts(card, base, ofCard, ignoreCase);
  // Git's own paths stand next to the Card's, which may differ from them in letter case; git reads each file once.
  const lines = cardLines(base, [...card.paths, ...ofCard]);
  const misses = findMisses({ ...card, changed, lines, assertRe, newFiles, texts, ignoreCase });
  return { card, base, assertRe, changed, newFiles, ofCard, lines, texts, ignoreCase, misses };
}

function check(slug, id) {
  const { card, misses } = judge(slug, id);
  if (misses.length === 0) return { code: 0, lines: [`Oracle edit check: pass (${card.scope})`] };
  return { code: 1, lines: misses.map((miss) => `Oracle edit check: fail - ${miss}`) };
}

function retry(slug, id, given) {
  const { card, base, assertRe, changed, newFiles, ofCard, lines, texts, ignoreCase, misses } = judge(slug, id);
  // A locked file outside the Card's paths counts too; `check` diffs no such file.
  const outside = changed.filter((path) => !newFiles.includes(path) && !ofCard.includes(path));
  const { scope, moves } = card;
  const all = [...lines, ...cardLines(base, outside)];
  const removedAsserts = lockedRemovals(all, { scope, assertRe, moves, texts, ignoreCase });
  return retryOf({ id, retried: card.retried, removedAsserts, editMisses: misses, given });
}

// The texts of the `--miss` options, or null for a usage error.
function parseMisses(args) {
  const given = [];
  for (let i = 0; i < args.length; i += 2) {
    if (args[i] !== '--miss' || (args[i + 1] ?? '').trim() === '') return null;
    given.push(args[i + 1]);
  }
  return given;
}

// The run that the command line asks for, or null for a usage error.
function command([verb, slug, id, ...options]) {
  if (!CARD_ID.test(id ?? '')) return null;
  if (verb === 'check') return options.length === 0 ? () => check(slug, id) : null;
  const given = verb === 'retry' ? parseMisses(options) : null;
  return given === null ? null : () => retry(slug, id, given);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const run = command(process.argv.slice(2));
  if (run === null) {
    process.stderr.write(`${USAGE}\n`);
    process.exitCode = 2;
  } else {
    try {
      const { code, lines } = run();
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
