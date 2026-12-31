// `modules` names, for each module that a `planned` Card edits, the public functions that only tests use or nothing
// uses, and each module it cannot read. `tests` names the functions that a `planned` Card's locked unit suites use and
// its `Public functions` field does not list. `phase` names the same hits as `modules`, for the modules of the `planned`
// Cards that the branch changed since `main`. Run it at the repository root. It writes nothing.
// Exit 0: done. Exit 1: `tests` found an unlisted function. Exit 2: usage on stderr. Exit 3: stop line.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { plannedCards } from '../../work-planner/scripts/card-review-core.mjs';
import { isTestFile } from './fixture-leak.mjs';
import { foldPath, globRegex } from './gate-core.mjs';
import { matchesEntry } from './lint-core.mjs';
import { cardSection } from './lint-exception-core.mjs';
import { fromRoot } from './lint-paths-core.mjs';
import { ignoresCase } from './lint-paths.mjs';
import { readModule } from './module-reader-core.mjs';
import { isTestFile as isTestName, oracleEntries, parseCards } from './own-tests-core.mjs';
import {
  changedNamed,
  moduleHits,
  readPublicFunctions,
  suiteLines,
  UNLISTED,
  usersOf,
} from './public-functions-core.mjs';

const PLANS = '.workflow/plans';
const USAGE = [
  'usage: node public-functions.mjs modules <slug> <PNN>',
  '       node public-functions.mjs tests <slug> <PNN>',
  '       node public-functions.mjs phase <slug> <PNN>',
].join('\n');
const SLUG = /^[a-z0-9][a-z0-9-]*$/;
const PHASE = /^P\d{2,}$/;
const JAVASCRIPT = /\.[cm]?js$/;
const HITS = { tests: 'Public only for tests', unused: 'Public but unused' };

// A reason to stop with exit 3.
class Stop extends Error {}

function git(...args) {
  const res = spawnSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (res.status !== 0) throw new Stop(`git ${args[0]} failed`);
  return res.stdout.split('\0').filter(Boolean);
}

const readText = (path) => {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return null;
  }
};

// The `Oracle` paths of every Plan.
const readOracles = () =>
  readdirSync(PLANS, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .flatMap((entry) => oracleEntries(readText(`${PLANS}/${entry.name}/plan.md`) ?? ''))
    .map(fromRoot);

// The `planned` Cards of the Phase, each with the text of its section.
function cardsOf(slug, phase) {
  const phaseFile = `${PLANS}/${slug}/phase-${phase.slice(1)}.md`;
  if (!existsSync(phaseFile)) throw new Stop(`no phase file ${phaseFile}`);
  const planned = plannedCards(readText(`${PLANS}/${slug}/plan.md`) ?? '', phase);
  if (planned === null) throw new Stop(`no ${phase} slices in ${PLANS}/${slug}/plan.md`);
  const phaseText = readText(phaseFile) ?? '';
  const cards = parseCards(phaseText);
  return planned.map((id) => {
    const card = cards.find((other) => other.id === id);
    if (card === undefined) throw new Stop(`no Card ${id} in ${phaseFile}`);
    return { ...card, section: cardSection(phaseText, id) };
  });
}

// The `edit` paths of the Cards.
const editedPaths = (cards) =>
  cards.flatMap((card) => card.files.filter((path) => !card.created.includes(path) && !card.deleted.includes(path)));

// `production`, `test`, or null for a file that counts for nothing.
function kindOf(path, { tracked, oracles, ignoreCase }) {
  if (matchesEntry(path, oracles, ignoreCase) || isTestFile(path)) return 'test';
  const isWorkflow = foldPath(path, ignoreCase).startsWith('.workflow/');
  return tracked && !isWorkflow ? 'production' : null;
}

// The paths of the modules: each once, a glob as the tracked files it matches, without tests and `.workflow/` files.
function modulePaths(entries, tracked, context) {
  const { ignoreCase } = context;
  const expanded = entries.flatMap((entry) => {
    if (!/[*?]/.test(entry)) return [entry];
    const pattern = globRegex(foldPath(fromRoot(entry), ignoreCase));
    return tracked.filter((path) => pattern.test(foldPath(path, ignoreCase)));
  });
  const unique = new Map(expanded.map((path) => [foldPath(fromRoot(path), ignoreCase), path]));
  return [...unique.values()]
    .filter((path) => kindOf(fromRoot(path), { ...context, tracked: true }) === 'production')
    .sort();
}

// Every JavaScript file that uses count from, as `{ path, kind, module }`.
function readFiles(tracked, context) {
  const listed = [
    ...tracked.map((path) => ({ path, tracked: true })),
    ...git('ls-files', '-z', '--others', '--exclude-standard').map((path) => ({ path, tracked: false })),
  ];
  return listed
    .filter(({ path }) => JAVASCRIPT.test(path))
    .map((file) => ({ path: file.path, kind: kindOf(file.path, { ...context, tracked: file.tracked }) }))
    .filter(({ kind }) => kind !== null)
    .sort((a, b) => a.path.localeCompare(b.path))
    .flatMap((file) => {
      const source = readText(file.path);
      return source === null ? [] : [{ ...file, module: readModule(source) }];
    });
}

// One module of a Card as `{ card, reason }` when it cannot be read, else as `{ card, path, files, hits }`.
function readCardModule(card, files, ignoreCase) {
  const path = fromRoot(card);
  const extension = posix.extname(path);
  if (extension !== '.mjs') {
    const kind = extension || 'a file with no extension';
    return { card, reason: `no reader for ${kind}` };
  }
  const source = readText(path);
  if (source === null) return { card, reason: 'cannot be read' };
  const key = foldPath(path, ignoreCase);
  const others = files.filter((file) => foldPath(file.path, ignoreCase) !== key);
  const all = [...others, { path, kind: 'production', module: readModule(source) }];
  return { card, path, files: all, hits: moduleHits({ path, files: all, ignoreCase }) };
}

// The module paths, read against every tracked and untracked JavaScript file.
function readModules(paths, context) {
  if (paths.length === 0) return [];
  const files = readFiles(git('ls-files', '-z'), context);
  return paths.map((path) => readCardModule(path, files, context.ignoreCase));
}

const moduleLines = ({ card, reason, hits }) =>
  reason === undefined
    ? hits.map(({ name, hit }) => `${HITS[hit]}: ${card}: ${name}`)
    : [`Not checked: ${card} - ${reason}`];

// The modules that the `edit` entries name, each as `readCardModule` returns it, and the context they were read in.
function editedModules(entries) {
  if (entries.length === 0) return { read: [] };
  const context = { oracles: readOracles(), ignoreCase: ignoresCase(process.cwd()) };
  const tracked = git('ls-files', '-z');
  return { read: readModules(modulePaths(entries, tracked, context), context), context };
}

const modules = (slug, phase) => editedModules(editedPaths(cardsOf(slug, phase))).read.flatMap(moduleLines);

// What `modules` reports for the Cards `ids`: `hits` as `{ path, name, lockedBy }`, with `lockedBy` the files inside an
// `Oracle` that use the name, and `unread`, the paths it does not check. `{ stopped }` with the reason of a stop.
export function moduleFacts(slug, phase, ids) {
  try {
    const cards = cardsOf(slug, phase).filter((card) => ids.includes(card.id));
    const { read, context } = editedModules(editedPaths(cards));
    const lockedBy = (path, name, files) =>
      usersOf({ path, name, files, ignoreCase: context.ignoreCase }).filter((user) =>
        matchesEntry(user, context.oracles, context.ignoreCase),
      );
    const hits = read
      .filter(({ reason }) => reason === undefined)
      .flatMap(({ card, path, files, hits: found }) =>
        found.map(({ name }) => ({ path: card, name, lockedBy: lockedBy(path, name, files) })),
      );
    return { hits, unread: read.filter(({ reason }) => reason !== undefined).map(({ card }) => card) };
  } catch (error) {
    if (!(error instanceof Stop)) throw error;
    return { stopped: error.message };
  }
}

// The paths that the branch changed since the merge base with `main`, without the deleted ones.
function changedSinceMain() {
  const res = spawnSync('git', ['merge-base', 'main', 'HEAD'], { encoding: 'utf8' });
  if (res.status !== 0) throw new Stop('cannot compare with main');
  const base = res.stdout.trim();
  return git('diff', '--name-only', '--no-renames', '--diff-filter=d', '-z', base, 'HEAD');
}

// Every Card of the Phase file, whatever its status.
function allCardsOf(slug, phase) {
  const phaseFile = `${PLANS}/${slug}/phase-${phase.slice(1)}.md`;
  if (!existsSync(phaseFile)) throw new Stop(`no phase file ${phaseFile}`);
  return parseCards(readText(phaseFile) ?? '');
}

// The lines of the modules that the Cards of the Phase create or edit and the branch changed.
function phaseLines(slug, phase) {
  const changed = changedSinceMain();
  const cards = allCardsOf(slug, phase);
  const context = { oracles: readOracles(), ignoreCase: ignoresCase(process.cwd()) };
  const named = changedNamed({
    files: cards.flatMap((card) => card.files.map(fromRoot)),
    deleted: cards.flatMap((card) => card.deleted.map(fromRoot)),
    changed,
    ignoreCase: context.ignoreCase,
  });
  return readModules(modulePaths(named, changed, context), context).flatMap(moduleLines);
}

// The files of one `Acceptance tests` entry: the file itself, or the test files in a folder.
function entryFiles(entry) {
  const path = fromRoot(entry).replace(/\/+$/, '');
  if (!statSync(path, { throwIfNoEntry: false })?.isDirectory()) return [path];
  return readdirSync(path, { recursive: true })
    .map((name) => `${path}/${name.replaceAll('\\', '/')}`)
    .filter((file) => isTestName(file) && statSync(file).isFile());
}

// The locked unit suites of a Card: its `Acceptance tests` under a `unit/` folder directly inside an `Oracle` path.
function unitSuites(card, oracles, ignoreCase) {
  const roots = oracles.map((oracle) => `${oracle.replace(/\/+$/, '')}/unit`);
  const files = card.tests.flatMap(entryFiles).filter((path) => matchesEntry(path, roots, ignoreCase));
  return [...new Set(files)];
}

// One suite as `suiteLines` takes it, or the line that says why it cannot be read.
function readSuite(path, card) {
  const extension = posix.extname(path);
  if (extension !== '.mjs') return `Not checked: ${path} - no reader for ${extension || 'a file with no extension'}`;
  const source = readText(path);
  if (source === null) return `Not checked: ${path} - cannot be read`;
  return { path, card: card.id, module: readModule(source), listed: readPublicFunctions(card.section) };
}

function tests(slug, phase) {
  const cards = cardsOf(slug, phase);
  const ignoreCase = ignoresCase(process.cwd());
  const own = oracleEntries(readText(`${PLANS}/${slug}/plan.md`) ?? '').map(fromRoot);
  const read = cards.flatMap((card) => unitSuites(card, own, ignoreCase).map((path) => readSuite(path, card)));
  const context = { oracles: readOracles(), ignoreCase, tracked: true };
  const counts = (path) => kindOf(path, context) === 'production';
  const unread = read.filter((suite) => typeof suite === 'string');
  const suites = read.filter((suite) => typeof suite !== 'string');
  return [...unread, ...suiteLines({ suites, counts, ignoreCase })];
}

const VERBS = { modules, tests, phase: phaseLines };

function main([verb, slug, phase, ...rest]) {
  if (!Object.hasOwn(VERBS, verb ?? '') || !SLUG.test(slug ?? '') || !PHASE.test(phase ?? '') || rest.length > 0) {
    console.error(USAGE);
    return 2;
  }
  try {
    const lines = VERBS[verb](slug, phase);
    for (const line of lines) console.log(line);
    return lines.some((line) => line.startsWith(`${UNLISTED}: `)) ? 1 : 0;
  } catch (error) {
    if (!(error instanceof Stop)) throw error;
    console.log(`public-functions: ${error.message}`);
    return 3;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
