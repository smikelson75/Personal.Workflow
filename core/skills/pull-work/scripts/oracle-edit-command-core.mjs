// The decisions of oracle-edit.mjs: `check` and `retry` of one Card. The repository is reached only through `port`:
//   read(path, { required }): the text of a working-tree file, or null when there is none; with `required`, a read
//     that fails throws its error instead of returning null
//   phaseFiles(slug): the file names of the Plan folder
//   untracked(paths), changedNames(base, paths): file names under `paths`
//   diff(base, paths): the `git diff -U0` text of `paths` against `base`
//   namesAt(base, paths, ignoreCase): the names of `paths` as the commit holds them
//   textAt(base, path): the text of a file at the commit, or null when the commit does not hold it
//   files(): the tracked and untracked paths
//   ignoresCase(): core.ignorecase of the repository
import { foldPath } from './gate-core.mjs';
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

function untrackedLines(port, path) {
  const text = port.read(path, { required: true }).split(/\r?\n/);
  if (text.at(-1) === '') text.pop();
  return text.map((line, index) => ({ path, sign: '+', line: index + 1, text: line }));
}

// The removed and added lines under the Card paths. With no path, git would diff the whole tree.
function cardLines(port, base, paths) {
  if (paths.length === 0) return [];
  const diff = port.diff(base, paths);
  return [...parseDiff(diff), ...port.untracked(paths).flatMap((path) => untrackedLines(port, path))];
}

// The text of `path` at the base and in the working tree; a side without the file is empty.
function bothTexts(port, base, path) {
  return [port.textAt(base, path) ?? '', port.read(path) ?? ''];
}

// The texts of each old file and unit suite of a move Card, keyed as on the Card; a side without the file is null.
// Both sides are read under the name that Git lists, which may differ from the Card's in letter case.
function moveTexts(port, base, moves, ignoreCase) {
  const listed = port.files();
  const fold = (path) => foldPath(path, ignoreCase);
  const nameNow = (path) => (listed.includes(path) ? path : (listed.find((name) => fold(name) === fold(path)) ?? path));
  const textsOf = (path) => {
    const [atBase] = port.namesAt(base, [path], ignoreCase);
    const now = nameNow(path);
    return [atBase === undefined ? null : port.textAt(base, atBase), port.read(now)];
  };
  const paths = new Set(moves.flatMap(({ path, to }) => [path, ...to]));
  return new Map([...paths].map((path) => [path, textsOf(path)]));
}

// The texts that the check of the Card's scope reads.
function scopeTexts(port, { scope, moves }, base, { ofCard, ignoreCase }) {
  if (scope === 'move') return moveTexts(port, base, moves, ignoreCase);
  return new Map(scope === 'call' ? ofCard.map((path) => [path, bothTexts(port, base, path)]) : []);
}

// The text of the Plan; one that is missing or cannot be read stops.
function readPlan(port, path) {
  let plan = null;
  try {
    plan = port.read(path);
  } catch {
    // An unreadable Plan stops like a missing one.
  }
  if (plan === null) throw new EditStop(`missing ${path}`);
  return plan;
}

function readInputs(port, slug, id) {
  const planDir = `.workflow/plans/${slug}`;
  const plan = readPlan(port, `${planDir}/plan.md`);
  const phase = port
    .phaseFiles(slug)
    .filter((n) => /^phase-\d+\.md$/.test(n))
    .sort()
    .at(-1);
  if (phase === undefined) throw new EditStop('no phase file');
  const text = port.read(`${planDir}/${phase}`, { required: true });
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
function judge(port, slug, id) {
  const { card, oracle, base, assertRe } = readInputs(port, slug, id);
  const newFiles = port.untracked(oracle);
  const changed = [...port.changedNames(base, oracle), ...newFiles];
  const ignoreCase = port.ignoresCase();
  const ofCard = changed.filter((path) => under(path, card.paths, ignoreCase));
  const texts = scopeTexts(port, card, base, { ofCard, ignoreCase });
  // Git's own paths stand next to the Card's, which may differ from them in letter case; git reads each file once.
  const lines = cardLines(port, base, [...card.paths, ...ofCard]);
  const misses = findMisses({ ...card, changed, lines, assertRe, newFiles, texts, ignoreCase });
  return { card, base, assertRe, changed, newFiles, ofCard, lines, texts, ignoreCase, misses };
}

function check(port, slug, id) {
  const { card, misses } = judge(port, slug, id);
  if (misses.length === 0) return { code: 0, lines: [`Oracle edit check: pass (${card.scope})`] };
  return { code: 1, lines: misses.map((miss) => `Oracle edit check: fail - ${miss}`) };
}

function retry(port, slug, id, given) {
  const { card, base, assertRe, changed, newFiles, ofCard, lines, texts, ignoreCase, misses } = judge(port, slug, id);
  // A locked file outside the Card's paths counts too; `check` diffs no such file.
  const outside = changed.filter((path) => !newFiles.includes(path) && !ofCard.includes(path));
  const { scope, moves } = card;
  const all = [...lines, ...cardLines(port, base, outside)];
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
function command(port, [verb, slug, id, ...options]) {
  if (!CARD_ID.test(id ?? '')) return null;
  if (verb === 'check') return options.length === 0 ? () => check(port, slug, id) : null;
  const given = verb === 'retry' ? parseMisses(options) : null;
  return given === null ? null : () => retry(port, slug, id, given);
}

// Runs one command line of `oracle-edit.mjs` (the words after the script name) against `port`, and returns the exit
// code and the whole stdout and stderr text.
export function oracleEdit(args, port) {
  const run = command(port, args);
  if (run === null) return { code: 2, stdout: '', stderr: `${USAGE}\n` };
  try {
    const { code, lines } = run();
    return { code, stdout: `${lines.join('\n')}\n`, stderr: '' };
  } catch (err) {
    if (!(err instanceof EditStop)) throw err;
    return { code: 3, stdout: `${err.message}\n`, stderr: '' };
  }
}
