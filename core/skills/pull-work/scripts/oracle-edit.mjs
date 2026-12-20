// Oracle edit check: tells /pull-work whether a fixture or regression test-fix Card's uncommitted Oracle edit keeps every locked assertion.
// Read-only: it reads the plan, the phase file, and untracked files, writes nothing, and runs only git diff and git ls-files.
// Exit 0: pass line. Exit 1: fail lines. Exit 2: usage on stderr. Exit 3: stop line.
// Usage: node oracle-edit.mjs check <slug> <SNN>   (run from the repository root)
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { backticked, findMisses, parseCard, parseDiff } from './oracle-edit-core.mjs';

const USAGE = 'usage: node oracle-edit.mjs check <slug> <SNN>';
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
  const oracle = backticked(/^- Oracle: ([^\n]*)/m.exec(plan)?.[1] ?? '');
  if (oracle.length === 0) throw new EditStop('no Oracle line');
  const lane = /^- Lane: (\S+)/m.exec(plan)?.[1];
  const locked = /^- Tests locked: `([0-9a-f]{7,40})`/m.exec(plan)?.[1];
  const base = lane === 'small' || locked === undefined ? 'HEAD' : locked;
  const header = text.split(/(?<![^\n])## S\d+ /)[0];
  const assertSource = /^ {2}- assert: `([^\n]+)`[ \t]*\r?(?=\n|(?![\s\S]))/m.exec(header)?.[1];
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
