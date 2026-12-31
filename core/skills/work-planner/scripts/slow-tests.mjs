// Reads and checks the Slow Test List, .workflow/slow-tests.json, and prints its counts or the entries that the
// options select (R217). `fill` adds the slow test files of a Phase's saved full suite run to the list, and `commit`
// commits the list alone. `fill` also sets a file back to `moved` when every case of it that the run holds is approved
// to stay by a completed move Card. `moved` and `stays` set the state of the files that the `Moves` of a move Card name. Run it
// at the repository root.
// Exit 0: done. Exit 2: usage or an unknown Plan on stderr, or a list that is not valid. Exit 3: `list`, `moved`, or
// `stays` has no list, or `fill`, `commit`, `moved`, or `stays` stopped.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cardSection } from '../../pull-work/scripts/lint-exception-core.mjs';
import { moveGaps, readMoves } from '../../pull-work/scripts/moved-cases-core.mjs';
import { readTap } from '../../pull-work/scripts/gate-suites-core.mjs';
import { fullRunFiles, insideRepository } from '../../pull-work/scripts/gate-suites.mjs';
import { foldPath } from '../../pull-work/scripts/gate-core.mjs';
import { fromRoot } from '../../pull-work/scripts/lint-paths-core.mjs';
import { ignoresCase } from '../../pull-work/scripts/lint-paths.mjs';
import { isTestFile, oracleEntries } from '../../pull-work/scripts/own-tests-core.mjs';
import { readRecord, recordFolder } from '../../pull-work/scripts/phase-record.mjs';
import { phaseRows } from '../../pull-work/scripts/plan-rows-core.mjs';
import { completedMoves, fillList, topTimes } from './slow-fill-core.mjs';
import {
  countsLine,
  entryLine,
  formatList,
  namesSource,
  parseList,
  selectEntries,
  setStates,
} from './slow-tests-core.mjs';

const LIST_PATH = '.workflow/slow-tests.json';
const PLANS = '.workflow/plans';
const USAGE = [
  'usage: node slow-tests.mjs list [--product <slug>] [--state <waiting|moved|stays>] [--top <n>] [--for <path>]...',
  '       node slow-tests.mjs fill <slug> <PNN> | commit <slug>',
  '       node slow-tests.mjs moved <slug> <PNN> <SNN> | stays <slug> <PNN> <SNN>',
].join('\n');
const SLUG = /^[a-z0-9][a-z0-9-]*$/;
const PHASE = /^P\d{2,}$/;
const CARD = /^S\d{2,}$/;

// What the value of each option must be.
const OPTIONS = {
  '--product': () => true,
  '--state': (value) => ['waiting', 'moved', 'stays'].includes(value),
  '--top': (value) => /^\d+$/.test(value) && Number(value) >= 1,
  '--for': () => true,
};

// The `Oracle` paths of every Plan.
function readOracles() {
  if (!existsSync(PLANS)) return [];
  return readdirSync(PLANS, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(`${PLANS}/${entry.name}/plan.md`))
    .map((entry) => ({
      slug: entry.name,
      paths: oracleEntries(readFileSync(`${PLANS}/${entry.name}/plan.md`, 'utf8')),
    }));
}

// The phases of every Plan: `{ id, planText, phaseCompleted, text }` for each phase file. A file that cannot be read
// gives no phase.
function readPhases() {
  if (!existsSync(PLANS)) return [];
  return readdirSync(PLANS, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(`${PLANS}/${entry.name}/plan.md`))
    .flatMap((entry) => {
      const folder = `${PLANS}/${entry.name}`;
      const planText = textOf(`${folder}/plan.md`);
      if (planText === null) return [];
      const names = readdirSync(folder);
      return names.flatMap((name) => {
        const match = /^phase-(\d{2,})\.md$/.exec(name);
        const text = match === null ? null : textOf(`${folder}/${name}`);
        if (text === null) return [];
        const id = `P${match[1]}`;
        return [{ id, planText, phaseCompleted: phaseRows(planText).get(id) === 'completed', text }];
      });
    });
}

// The list and what it is checked against: `entries` when it is valid, `detail` when it is not, `missing` without a
// file.
export function readSlowTests() {
  const context = { oracles: readOracles(), ignoreCase: ignoresCase(process.cwd()) };
  if (!existsSync(LIST_PATH)) return { text: null, ...context, missing: true };
  const text = readFileSync(LIST_PATH, 'utf8');
  return { text, ...context, ...parseList(text, context) };
}

// The options as `{ product, state, top, sources }`, or null for wrong usage.
function parseOptions(args) {
  const values = new Map();
  for (let i = 0; i < args.length; i += 2) {
    const [name, value] = args.slice(i, i + 2);
    if (!Object.hasOwn(OPTIONS, name) || !value || value.startsWith('--') || !OPTIONS[name](value)) return null;
    if (name !== '--for' && values.has(name)) return null;
    values.set(name, [...(values.get(name) ?? []), value]);
  }
  const top = values.get('--top')?.[0];
  return {
    product: values.get('--product')?.[0],
    state: values.get('--state')?.[0],
    top: top === undefined ? undefined : Number(top),
    sources: values.get('--for')?.map((path) => fromRoot(path.replaceAll('\\', '/'))),
  };
}

// A function that is true for a test file that names one of `sources`; undefined without sources. Case is folded
// when the file system ignores it.
function namesAny(sources, ignoreCase) {
  if (sources === undefined) return undefined;
  return (path) => {
    let text;
    try {
      text = foldPath(readFileSync(path, 'utf8'), ignoreCase);
    } catch {
      return false;
    }
    return sources.some((source) => namesSource(text, foldPath(source, ignoreCase)));
  };
}

function list(args) {
  const options = parseOptions(args);
  if (options === null) {
    console.error(USAGE);
    return 2;
  }
  const read = readSlowTests();
  const { product, sources } = options;
  if (product !== undefined && !read.oracles.some((plan) => plan.slug === product)) {
    console.error(`slow-tests: no Plan ${product}`);
    return 2;
  }
  if (read.missing) {
    console.log('No Slow Test List');
    return 3;
  }
  if (read.detail !== undefined) {
    console.log(`Slow Test List not valid - ${read.detail}`);
    return 2;
  }
  if (args.length === 0) {
    console.log(countsLine(read.entries));
    return 0;
  }
  const selected = selectEntries(read.entries, { ...read, ...options, names: namesAny(sources, read.ignoreCase) });
  for (const entry of selected) console.log(entryLine(entry));
  return 0;
}

// The file a result names: the one its `started:` line names, else the test file its `location:` names.
function caseFile({ started, location }) {
  if (started) return insideRepository(started);
  const file = insideRepository(location);
  return file !== null && isTestFile(file) ? file : null;
}

// The top-level results of the saved full run as `{ title, ms, file }`.
function fullRunCases(folder) {
  return fullRunFiles(folder).flatMap(({ text }) => {
    if (text === null) return [];
    const times = topTimes(text);
    return readTap(text)
      .results.filter((result) => result.top)
      .map((result, index) => ({ title: result.title, ms: times[index], file: caseFile(result) }));
  });
}

const stopped = (reason) => {
  console.log(`Slow Test List stopped: ${reason}`);
  return 3;
};

// Writes the list when the run changes its entries, and prints what it did.
function update(read, cases, moves) {
  const before = read.entries ?? [];
  const { entries, added, lost } = fillList(before, { ...read, cases, exists: existsSync, moves });
  const text = formatList(entries);
  if (text !== formatList(before)) {
    mkdirSync(dirname(LIST_PATH), { recursive: true });
    writeFileSync(LIST_PATH, text);
    const waiting = entries.filter((entry) => entry.state === 'waiting').length;
    console.log(`Slow tests: ${added} added, ${waiting} waiting`);
  }
  for (const title of lost) console.log(`Slow test without a file: ${title}`);
}

function fill(slug, phase) {
  const read = readSlowTests();
  if (read.detail !== undefined) {
    console.log(`Slow Test List not valid - ${read.detail}`);
    return 2;
  }
  let folder;
  try {
    folder = recordFolder(slug, phase);
  } catch (error) {
    return stopped(error.message);
  }
  if (readRecord(slug, phase).suite?.ended !== true) {
    console.log('Slow tests: not measured - no full suite run that ended');
    return 0;
  }
  const cases = fullRunCases(folder);
  if (cases.every(({ ms }) => ms === null)) {
    console.log('Slow tests: not measured - the results hold no times');
    return 0;
  }
  update(read, cases, completedMoves(readPhases()));
  return 0;
}

// The text of a file, or null when there is none.
function textOf(path) {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return null;
  }
}

// The changes that `verb` takes from the `Moves` of a Card as `{ changes }`, or `{ reason }` to stop.
function cardChanges(verb, { slug, phase, card }) {
  const phasePath = `${PLANS}/${slug}/phase-${phase.slice(1)}.md`;
  const section = cardSection(textOf(phasePath) ?? '', card);
  if (section === null) return { reason: `no Card ${card} in ${phasePath}` };
  const { moves, kept, bad } = readMoves(section);
  if (bad.length > 0) return { reason: `Moves line not usable: ${bad[0]}` };
  if (verb === 'stays') return { changes: kept.map(({ path, reason }) => ({ path, state: 'stays', reason })) };
  const [gap] = moves.flatMap((entry) => moveGaps(entry, textOf));
  if (gap !== undefined) return { reason: gap };
  return { changes: moves.map(({ path, to }) => ({ path, state: 'moved', to })) };
}

// `moved` and `stays`: writes the list only when an entry changes.
function setState(verb, names) {
  const read = readSlowTests();
  if (read.missing) {
    console.log('No Slow Test List');
    return 3;
  }
  if (read.detail !== undefined) {
    console.log(`Slow Test List not valid - ${read.detail}`);
    return 2;
  }
  const { changes, reason } = cardChanges(verb, names);
  if (reason !== undefined) return stopped(reason);
  const { entries, changed, fault } = setStates(read.entries, changes, read);
  if (fault !== undefined) return stopped(fault);
  if (changed === 0) return 0;
  writeFileSync(LIST_PATH, formatList(entries));
  const waiting = entries.filter((entry) => entry.state === 'waiting').length;
  console.log(`Slow tests: ${changed} ${verb}, ${waiting} waiting`);
  return 0;
}

// Runs git; `failed` is the first line of its error when its exit status is none of `expected`.
function git(args, expected = [0]) {
  const result = spawnSync('git', args, { encoding: 'utf8' });
  if (expected.includes(result.status)) return { status: result.status, stdout: result.stdout };
  const error = (result.stderr || result.stdout || result.error?.message || '').trim();
  return { failed: error.split(/\r?\n/)[0] };
}

// Commits the list alone when it differs from HEAD; other staged files stay staged.
function commit(slug) {
  const changed = git(['status', '--porcelain', '--untracked-files=all', '--', LIST_PATH]);
  if (changed.failed !== undefined) return stopped(changed.failed);
  if (changed.stdout === '') return 0;
  const added = git(['add', '--', LIST_PATH]);
  if (added.failed !== undefined) return stopped(added.failed);
  const differs = git(['diff', '--cached', '--quiet', 'HEAD', '--', LIST_PATH], [0, 1]);
  if (differs.failed !== undefined) return stopped(differs.failed);
  if (differs.status === 0) return 0;
  const made = git(['commit', '-m', `docs(${slug}): update slow test list`, '--', LIST_PATH]);
  if (made.failed !== undefined) return stopped(made.failed);
  console.log('Slow Test List committed');
  return 0;
}

function main([verb, ...args]) {
  if (verb === 'list') return list(args);
  const [slug, phase, card] = args;
  const namesCard = args.length === 3 && SLUG.test(slug) && PHASE.test(phase) && CARD.test(card);
  if ((verb === 'moved' || verb === 'stays') && namesCard) return setState(verb, { slug, phase, card });
  if (verb === 'fill' && args.length === 2 && SLUG.test(slug) && PHASE.test(phase)) return fill(slug, phase);
  if (verb === 'commit' && args.length === 1 && SLUG.test(slug)) return commit(slug);
  console.error(USAGE);
  return 2;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
