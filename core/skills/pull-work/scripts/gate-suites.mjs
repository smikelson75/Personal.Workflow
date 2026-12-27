// Runs the suite step of a phase Gate: the whole suite line once, the active Product's part and each sibling Product's
// paths in a run of its own, then each failing test once by itself. Results and the local record go to
// `git rev-parse --git-path workflow-core/gate/<slug>-<PNN>`; nothing is written to the working tree.
// `rerun` runs only the open breaks and the own tests of the `Late Fix`es since the full run, or the whole suite again
// when one of them changed a file that suite.workflow.json lists.
// Exit 0: no open break. Exit 1: an open break. Exit 2: usage on stderr. Exit 3: stop line.
// Usage: node gate-suites.mjs run <slug> <PNN> | trace <slug> <PNN> | rerun <slug> <PNN> | landing   (run from the repository root)
import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { selectFixCommits } from './fix-commits-core.mjs';
import { readCommits } from './fix-commits.mjs';
import { segments } from './gate-core.mjs';
import { changedShared, lateEntry, sharedList } from './late-fix-core.mjs';
import { lateSince } from './late-fix.mjs';
import {
  aloneRuns,
  breakLines,
  covers,
  deferralNote,
  gateSettings,
  judge,
  latestCompleted,
  mergeResults,
  partCommand,
  readPassFile,
  readRuns,
  readTap,
  report,
  rerunResult,
  reverifyLines,
  splitSuite,
  stepCommands,
  traceIds,
  traceReport,
  cmdQuotes,
} from './gate-suites-core.mjs';
import { oracleEntries, ownTests, parseCards } from './own-tests-core.mjs';
import { headerLines, pickRunner, readSuite, scopeRunner } from './suite-line-core.mjs';
import { modifiedProducts, phaseRows } from './land.mjs';
import { openBreak, withSuite } from './phase-record-core.mjs';
import { readRecord, standingFor, writeRecord } from './phase-record.mjs';

const USAGE = 'usage: node gate-suites.mjs run <slug> <PNN> | trace <slug> <PNN> | rerun <slug> <PNN> | landing';
const PLANS = '.workflow/plans';
const SHARED_FILE = 'suite.workflow.json';
const SELECT_SPAN = /(?<![^\n]) {2}- run:[^\n]*\bselect(?: with)? `([^`\n]+)`/;
const TEST_FILE = /\.(?:test|spec)\.[^/]+$/;
const LATER_FILE = /^(alone|rerun)-(\d+)\.tap$/;

class Stop extends Error {}

function readText(path) {
  try {
    return fs.readFileSync(path, 'utf8');
  } catch {
    return null;
  }
}

function planSlugs() {
  try {
    return fs.readdirSync(PLANS).sort();
  } catch {
    return [];
  }
}

const oraclesOf = (slug) => oracleEntries(readText(`${PLANS}/${slug}/plan.md`) ?? '');

// True when a shell start runs cmd.exe: on Windows, unless ComSpec names another shell.
const startsInCmd =
  process.platform === 'win32' && /^cmd(?:\.exe)?$/i.test((process.env.ComSpec ?? 'cmd.exe').split(/[\\/]/).pop());

// The text a shell start runs for a stored command line. Only a line with a single quote is rewritten for cmd.exe.
export const startedLine = (line) => (startsInCmd && line.includes("'") ? cmdQuotes(line) : line);

const expand =
  fs.globSync &&
  ((glob) =>
    fs
      .globSync(glob)
      .map((file) => file.replaceAll('\\', '/'))
      .sort());

// The trimmed output of a git command, or null when it fails.
function git(...args) {
  const result = spawnSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return result.status === 0 ? result.stdout.trim() : null;
}

// Runs one command with its output in `<name>.tap` and `<name>.err`, added to them with `flag` `a`; returns its exit
// status.
function start(command, folder, name, flag = 'w') {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const out = fs.openSync(join(folder, `${name}.tap`), flag);
  const err = fs.openSync(join(folder, `${name}.err`), flag);
  const options = { env, stdio: ['ignore', out, err] };
  try {
    const [program, ...args] = command.argv ?? [];
    const result = command.argv
      ? spawnSync(program, args, options)
      : spawnSync(command.shell, { ...options, shell: true });
    const label = command.argv?.join(' ') ?? command.shell;
    if (result.error) throw new Stop(`cannot start ${label}: ${result.error.code ?? result.error.message}`);
    if (result.signal) throw new Stop(`${label} ended by signal ${result.signal}`);
    return result.status;
  } finally {
    fs.closeSync(out);
    fs.closeSync(err);
  }
}

// The suite line of a Phase and its split, or a stop without a phase file or a suite line.
function readLine(slug, phase) {
  const file = `${PLANS}/${slug}/phase-${phase.slice(1)}.md`;
  const phaseText = readText(file);
  if (phaseText === null) throw new Stop(`no phase file ${file}`);
  const settings = gateSettings(phaseText, phase);
  const { suite } = settings;
  if (suite === null) throw new Stop(`no Gate suite line in ${file}`);
  const others = planSlugs()
    .filter((other) => other !== slug)
    .map((other) => ({ slug: other, oracles: oraclesOf(other) }));
  const active = oraclesOf(slug);
  const header = headerLines(phaseText);
  const marked = header.marker !== null;
  const read = readSuite(suite, { exists: (path) => fs.existsSync(path) });
  const split = splitSuite(read, { suite, marked, active, others, expand });
  return { ...settings, phaseText, header, marked, active, others, read, split };
}

// The test files a split line selects, or null for a line that is marked or not splittable.
function filesSelected(split) {
  if (split.whole) return null;
  const parts = [...(split.own === null ? [] : [split.own]), ...split.siblings.map(({ part }) => part)];
  return selectedFiles(parts.flatMap((part) => part.files));
}

// The commands of every part, built before anything runs so that a stop starts no test. `own` is null when the line
// was split and no path of it is the active Product's; `steps` is the number of steps of a part.
function planRun(slug, phase) {
  const { suite, excludeSpan, known, phaseText, header, marked, active, others, read, split } = readLine(slug, phase);
  const commandOf = (part) => ({ command: commandFor(part, { known, excludeSpan }) });
  const own = split.own === null ? [] : [{ name: 'own', ...commandOf(split.own) }];
  return {
    suite,
    known,
    excludeSpan,
    split,
    note: deferralNote(read, { marked, active, others }),
    parts: [...own, ...split.siblings.map(({ slug: name, part }) => ({ name, ...commandOf(part) }))],
    runner: pickRunner({ suite, run: header.run, exists: fs.existsSync }),
    selectForm: SELECT_SPAN.exec(phaseText)?.[1] ?? null,
  };
}

// The command that starts `part`, or a stop when its Known Failures cannot be left out.
function commandFor(part, { known, excludeSpan }) {
  const command = partCommand(part, { known, excludeSpan, cmd: startsInCmd });
  if (command.stop !== undefined) throw new Stop(command.stop);
  return command;
}

// Runs one part, one child per step of its line, all into `<name>-1.tap`. The chain ends at a step that fails and
// names no failing test. Returns the `{ status, text }` of each child.
function runPart({ name, command }, folder) {
  const commands = command.argv === undefined ? stepCommands(command.shell).map((shell) => ({ shell })) : [command];
  const runs = [];
  let seen = 0;
  for (const [index, step] of commands.entries()) {
    const status = start(step, folder, `${name}-1`, index === 0 ? 'w' : 'a');
    const all = readText(join(folder, `${name}-1.tap`)) ?? '';
    const text = all.slice(seen);
    seen = all.length;
    runs.push({ status, text });
    if (status !== 0 && !readTap(text).results.some((result) => result.failed)) break;
  }
  return runs;
}

// The results folder of a Phase, created when it is missing, with HEAD.
function openResults(slug, phase) {
  const gitPath = git('rev-parse', '--git-path', `workflow-core/gate/${slug}-${phase}`);
  const head = git('rev-parse', 'HEAD');
  if (gitPath === null || head === null) throw new Stop('cannot read HEAD from git');
  const folder = resolve(gitPath);
  fs.mkdirSync(folder, { recursive: true });
  return { gitPath: gitPath.replaceAll('\\', '/'), head, folder };
}

// Deletes the `.tap` and `.err` files of the folder.
function clearResults(folder) {
  for (const name of fs.readdirSync(folder)) {
    if (/\.(tap|err)$/.test(name)) fs.rmSync(join(folder, name), { force: true });
  }
}

// The `Fix commit:` lines of the commits since the last full run, at `since`, or since the start commit.
function fixLines(slug, phase, since) {
  try {
    return selectFixCommits(readCommits(), slug, phase, since);
  } catch (error) {
    throw new Stop(`cannot read the git log: ${error.stderr?.trim() || error.message}`);
  }
}

// The test files the words of a split line select: a named or matched file as it is, and of a folder its test files,
// or every file when it holds none by that name. Sorted.
function selectedFiles(words) {
  const selected = words.flatMap((word) => {
    const found = [...filesOf([word])];
    const tests = fs.statSync(word, { throwIfNoEntry: false })?.isDirectory()
      ? found.filter((file) => TEST_FILE.test(file))
      : [];
    return tests.length > 0 ? tests : found;
  });
  return [...new Set(selected)].sort();
}

// Every tracked or new test file of the repository.
function repositoryTests() {
  const listed = git('ls-files', '-z', '--cached', '--others', '--exclude-standard');
  return listed === null ? [] : listed.split('\0').filter((file) => TEST_FILE.test(file));
}

// A path or title as it is compared: with every `\` removed.
const plainText = (text) => text.replaceAll('\\', '');

// The repository path of the file a `location:` names, or null when it names no file inside the repository.
function insideRepository(location) {
  if (location === null) return null;
  const path = location.startsWith('file:') ? fileURLToPath(location) : location;
  if (!fs.existsSync(path)) return null;
  const inside = relative(fs.realpathSync.native('.'), fs.realpathSync.native(path));
  return inside === '' || inside.startsWith('..') || isAbsolute(inside) ? null : inside.replaceAll('\\', '/');
}

// The failing tests with the files that hold them, each test once; `lost` says that one was found in no file.
function locate(failing, files) {
  const candidates = files ?? repositoryTests();
  const texts = new Map();
  const textOf = (file) => {
    if (!texts.has(file)) texts.set(file, plainText(readText(file) ?? ''));
    return texts.get(file);
  };
  const holding = (title) =>
    plainText(title) === '' ? [] : candidates.filter((file) => textOf(file).includes(plainText(title)));
  const found = new Map();
  let lost = false;
  for (const test of failing) {
    const file = insideRepository(test.location);
    const paths = file === null ? holding(test.title) : [file];
    if (paths.length === 0) lost = true;
    else found.set(JSON.stringify([paths, test.title]), { ...test, paths });
  }
  return { tests: [...found.values()], lost };
}

// The option that selects `ids`: Node's name pattern, else the form on the Harness run line, or null without one.
function selectOption(runner, form, ids) {
  const joined = ids.join('|');
  if (runner.node) return `--test-name-pattern="\\[(${joined})\\]"`;
  return form === null ? null : form.replaceAll(/<regex>|<ids>/g, () => joined);
}

// The command that runs one file by itself, and whether it runs the whole file.
function aloneCommand({ path, ids, whole }, plan) {
  const { runner, selectForm } = plan;
  const select = whole ? null : selectOption(runner, selectForm, ids);
  const line = scopeRunner(runner, [path], { select: select ?? '' });
  const steps = segments(line);
  const runnerAt = runner.before === '' ? 0 : segments(runner.before).length;
  const part = { text: line, steps, runnerAt, direct: steps.length === 1, split: true };
  return { command: commandFor(part, plan), whole: select === null };
}

// Runs each file of `selected` once, one child at a time, into `alone-<n>.tap`. Without a usable runner nothing runs.
function runAlone(selected, plan, folder) {
  const runs = new Map();
  if (plan.runner.stop !== undefined) return runs;
  for (const [index, entry] of selected.entries()) {
    const name = `alone-${index + 1}`;
    const { command, whole } = aloneCommand(entry, plan);
    const status = start(command, folder, name);
    const { results } = readTap(readText(join(folder, `${name}.tap`)) ?? '');
    runs.set(entry.path, { status, whole, results });
  }
  return runs;
}

function runSuites(slug, phase) {
  const plan = planRun(slug, phase);
  const { gitPath, head, folder } = openResults(slug, phase);
  const record = readRecord(slug, phase);
  const since = record.suite?.head ?? null;
  clearResults(folder);
  writeRecord(slug, phase, withSuite(record, null));

  const ran = readRuns(
    plan.parts.flatMap((part) => runPart(part, folder)),
    plan.known,
  );
  const files = filesSelected(plan.split);
  const { tests, lost } = locate(ran.failing, files);
  const { breaks, alone } = judge(tests, runAlone(aloneRuns(tests), plan, folder));
  const unnamed = ran.unnamed || lost;
  const suite = { head, command: plan.suite, files, ended: true, breaks, alone, unnamed };
  writeRecord(slug, phase, withSuite(readRecord(slug, phase), suite));

  const open = openBreak(suite);
  return {
    code: open ? 1 : 0,
    lines: report({
      tests: ran.tests,
      breaks,
      alone,
      unnamed,
      fixCommits: open ? fixLines(slug, phase, since) : [],
      folder: gitPath,
      note: plan.note,
    }),
  };
}

// Every Card of each phase file of a Plan.
const planCards = (slug) =>
  fs
    .readdirSync(`${PLANS}/${slug}`)
    .filter((name) => /^phase-\d+\.md$/.test(name))
    .flatMap((name) => parseCards(readText(`${PLANS}/${slug}/${name}`) ?? ''));

// The own tests of the Cards `ids` of a Phase as `{ id, paths }`, one path each; `id` is null for a whole file.
function lateOwnTests(slug, phase, ids) {
  const cards = parseCards(readText(`${PLANS}/${slug}/phase-${phase.slice(1)}.md`) ?? '');
  const context = { cards, planCards: planCards(slug), oracles: planSlugs().flatMap(oraclesOf) };
  return cards
    .filter((card) => ids.includes(card.id))
    .flatMap((card) => ownTests(card, context).lines ?? [])
    .flatMap((line) =>
      line.paths
        .map((path) => path.replace(/^\.\//, ''))
        .filter((path) => fs.existsSync(path))
        .flatMap((path) => (line.ids.length === 0 ? [null] : line.ids).map((id) => ({ id, paths: [path] }))),
    );
}

// What the shared file list, read at the commit before each round, says about the `Late Fix` commits: `invalid` with
// the detail, `missing` without a list, and the listed files they `changed`.
function sharedState(commits) {
  const ignoreCase = git('config', '--bool', 'core.ignorecase') === 'true';
  const found = { invalid: null, missing: false, changed: new Set() };
  for (const preFix of new Set(commits.map(({ card }) => card.preFix))) {
    if (preFix === null) continue;
    const text = git('show', `${preFix}:${SHARED_FILE}`);
    if (text === null) {
      found.missing = true;
      continue;
    }
    const { shared, detail } = sharedList(text);
    if (detail !== undefined) {
      found.invalid = detail;
      continue;
    }
    const paths = commits.filter(({ card }) => card.preFix === preFix).flatMap((commit) => commit.paths);
    for (const path of changedShared(shared, paths, ignoreCase)) found.changed.add(path);
  }
  return found;
}

// The lines that open a `rerun`, and whether the whole suite takes its place. The line for a missing list is printed
// once per Phase.
function rerunScope(commits, { unnamed, noList }) {
  const { invalid, missing, changed } = sharedState(commits);
  const lines = [];
  if (missing && !noList) lines.push(`Shared files: no list at ${SHARED_FILE}`);
  if (invalid !== null) {
    lines.push(`Shared files: ${SHARED_FILE} is not valid - ${invalid}; full suite runs again`);
  }
  if (!unnamed) lines.push(...[...changed].map((path) => `Shared file changed: ${path} - full suite runs again`));
  return { lines, full: unnamed || invalid !== null || changed.size > 0, missing };
}

// Runs one command per file into `rerun-<n>.tap`, numbered after those of earlier reruns.
function runSelected(selected, plan, folder) {
  const numbers = tapNames(folder)
    .map((name) => LATER_FILE.exec(name))
    .filter((match) => match?.[1] === 'rerun')
    .map((match) => Number(match[2]));
  const last = Math.max(0, ...numbers);
  return selected.map((entry, index) => {
    const name = `rerun-${last + index + 1}`;
    const { command, whole } = aloneCommand(entry, plan);
    const status = start(command, folder, name);
    return { path: entry.path, whole, status, text: readText(join(folder, `${name}.tap`)) ?? '' };
  });
}

// Runs the open breaks and the own tests of the `Late Fix` Cards `ids`, and saves what is still open.
function runRerun(slug, phase, ids) {
  const plan = planRun(slug, phase);
  if (plan.runner.stop !== undefined) throw new Stop(`no usable runner - ${plan.runner.stop}`);
  const { gitPath, head, folder } = openResults(slug, phase);
  const record = readRecord(slug, phase);
  const breaks = record.suite.breaks.map(({ path, id }) => ({ id, paths: [path] }));
  const selected = aloneRuns([...breaks, ...lateOwnTests(slug, phase, ids)]);
  const { suite, tests, failed } = rerunResult(record.suite, runSelected(selected, plan, folder), plan.known);
  writeRecord(slug, phase, { ...record, suite, late: { ...lateEntry(record), rerun: head } });

  if (!openBreak(suite)) return { code: 0, lines: [`Late Fix rerun: pass - ${tests} tests`] };
  return {
    code: 1,
    lines: [
      `Late Fix rerun: fail - ${failed} of ${tests} tests`,
      ...fixLines(slug, phase, suite.head),
      ...breakLines(suite),
      `Suite results: ${gitPath}`,
    ],
  };
}

function rerunSuites(slug, phase) {
  const record = readRecord(slug, phase);
  if (record.suite?.ended !== true) throw new Stop('no full run to rerun');
  const since = lateSince(slug, phase, record.suite.head);
  if (since === null) throw new Stop('cannot read the commits since the full run from git');
  const { noList } = lateEntry(record);
  const scope = rerunScope(since.commits, { unnamed: record.suite.unnamed === true, noList });
  if (scope.missing && !noList) {
    writeRecord(slug, phase, { ...record, late: { ...lateEntry(record), noList: true } });
  }
  const result = scope.full ? runSuites(slug, phase) : runRerun(slug, phase, since.completed);
  return { code: result.code, lines: [...scope.lines, ...result.lines] };
}

// The files under `entries` (globs expanded, folders walked, skipping node_modules and .git), forward-slashed.
function filesOf(entries) {
  const files = new Set();
  const walk = (path) => {
    let stat;
    try {
      stat = fs.statSync(path);
    } catch {
      return;
    }
    if (stat.isFile()) {
      files.add(path);
      return;
    }
    if (!stat.isDirectory()) return;
    for (const name of fs.readdirSync(path).sort()) {
      if (name !== 'node_modules' && name !== '.git') walk(`${path}/${name}`);
    }
  };
  for (const entry of entries) {
    const bareEntry = entry.replace(/^\.\//, '').replace(/\/+$/, '');
    if (/[*?[{]/.test(bareEntry)) {
      if (expand !== undefined) expand(bareEntry).forEach(walk);
    } else {
      walk(bareEntry);
    }
  }
  return files;
}

// `isForeign(title)` for a whole pass: true when the title, with every `\` removed, is found in the text of a file
// under another Plan's Oracle that the active Plan's Oracle does not cover. An unreadable file holds nothing.
function foreignCheck(slug) {
  const active = filesOf(oraclesOf(slug));
  const siblingEntries = planSlugs()
    .filter((other) => other !== slug)
    .flatMap((other) => oraclesOf(other));
  const foreign = [...filesOf(siblingEntries)].filter((file) => !active.has(file));
  const texts = foreign.map((file) => (readText(file) ?? '').replaceAll('\\', ''));
  return (title) => {
    const plain = title.replaceAll('\\', '');
    return texts.some((text) => text.includes(plain));
  };
}

// The sorted `.tap` names of the results folder; none when the folder cannot be read.
function tapNames(folder) {
  try {
    return fs
      .readdirSync(folder)
      .filter((name) => name.endsWith('.tap'))
      .sort();
  } catch {
    return [];
  }
}

// The later result files of the folder of one kind, `alone` or `rerun`, in the order they were written.
const laterResults = (folder, kind) =>
  tapNames(folder)
    .map((name) => LATER_FILE.exec(name))
    .filter((match) => match?.[1] === kind)
    .sort((a, b) => Number(a[2]) - Number(b[2]))
    .map(([name]) => readTap(readText(join(folder, name)) ?? '').results);

// The files of the full run as `{ name, text, pass }`.
const fullRunFiles = (folder) =>
  tapNames(folder)
    .filter((name) => !LATER_FILE.test(name))
    .map((name) => {
      const text = readText(join(folder, name));
      return { name, text, pass: text === null ? null : readPassFile(name, text) };
    });

// Why the saved results of a Phase cannot be traced, or null when they stand.
function staleCause(slug, phase, entries, head) {
  const { suite } = readRecord(slug, phase);
  const holds = entries.some(({ name, pass }) => /^own-\d+\.tap$/.test(name) && pass !== null && !pass.skip);
  if (!suite || !holds) return 'no results for this pass';
  if (standingFor(slug, phase) !== null) {
    return `results are from ${String(suite.head).slice(0, 7)} and HEAD is ${head.slice(0, 7)}`;
  }
  const broken = entries.find(({ text, pass }) => text === null || (!pass.skip && !pass.complete));
  if (broken === undefined) return null;
  return `${broken.name} ${broken.text === null ? 'cannot be read' : 'is cut off'}`;
}

// Traces the IDs of a Phase header against the saved results of the last full run. Starts no test.
function traceSuites(slug, phase) {
  const file = `${PLANS}/${slug}/phase-${phase.slice(1)}.md`;
  const phaseText = readText(file) ?? '';
  const ids = traceIds(phaseText);
  if (ids.length === 0) return { code: 3, lines: [`Traceability stopped: no scenario IDs in ${file}`] };
  const stopped = (cause) => ({ code: 3, lines: [`Traceability stopped: no suite results - ${cause}`] });
  const gitPath = git('rev-parse', '--git-path', `workflow-core/gate/${slug}-${phase}`);
  const head = git('rev-parse', 'HEAD');
  if (gitPath === null || head === null) return stopped('cannot read HEAD from git');
  const folder = resolve(gitPath);
  const entries = fullRunFiles(folder);
  const cause = staleCause(slug, phase, entries, head);
  if (cause !== null) return stopped(cause);
  const { suite } = readRecord(slug, phase);
  const files = mergeResults({
    files: entries.map(({ pass }) => pass).filter((pass) => !pass.skip),
    alone: laterResults(folder, 'alone'),
    passed: suite.alone.map(({ title }) => title),
    rerun: laterResults(folder, 'rerun'),
  });
  const isForeign = suite.files === null ? foreignCheck(slug) : undefined;
  const traced = traceReport({ ids, files, known: gateSettings(phaseText, phase).known, isForeign });
  return traced.code === 0 && openBreak(suite) ? { code: 1, lines: breakLines(suite) } : traced;
}

// The `{ slug, phase }` of every record folder.
function recordedPhases() {
  const gitPath = git('rev-parse', '--git-path', 'workflow-core/gate');
  if (gitPath === null) return [];
  let names;
  try {
    names = fs.readdirSync(resolve(gitPath));
  } catch {
    return [];
  }
  return names.flatMap((name) => {
    const found = /^([a-z0-9][a-z0-9-]*)-(P\d{2,})$/.exec(name);
    return found === null ? [] : [{ slug: found[1], phase: found[2] }];
  });
}

// The suite results of every Phase that stand on this branch and have no open break.
const standingRuns = () =>
  recordedPhases().flatMap(({ slug, phase }) => {
    const { suite } = readRecord(slug, phase);
    return standingFor(slug, phase) === null && !openBreak(suite) ? [suite] : [];
  });

// The suite line of a Phase as `covers` reads it; a line that cannot be read is covered by no run.
function lineOf(slug, phase) {
  try {
    const { suite, split } = readLine(slug, phase);
    return { command: suite, files: filesSelected(split) };
  } catch (error) {
    if (error instanceof Stop || error.message.startsWith('cannot quote ')) return { command: null, files: null };
    throw error;
  }
}

// The latest Phase of a Product that the branch completed, or null.
function completedOnBranch(slug) {
  const text = readText(`${PLANS}/${slug}/plan.md`);
  if (text === null) return null;
  const onMain = phaseRows(git('show', `main:${PLANS}/${slug}/plan.md`) ?? '');
  return latestCompleted(new Map([...phaseRows(text)].filter(([id]) => onMain.get(id) !== 'completed')));
}

// The head of the Phase's own run with no open break, or null.
function passedHead(slug, phase) {
  const { suite } = readRecord(slug, phase);
  return suite?.ended === true && !openBreak(suite) ? suite.head : null;
}

// The Phases to re-verify before Branch Landing: the latest Phase the branch completed of each modified Product, when no
// standing results cover it. Starts no test and writes nothing.
function landing() {
  let products;
  try {
    products = modifiedProducts();
  } catch (error) {
    throw new Stop(error.message.split(/\r?\n/).join(' '));
  }
  const runs = standingRuns();
  const phases = products.flatMap((slug) => {
    const phase = completedOnBranch(slug);
    if (phase === null) return [];
    const line = lineOf(slug, phase);
    return [{ slug, phase, covered: runs.some((found) => covers(found, line)), passed: passedHead(slug, phase) }];
  });
  const merges = git('rev-list', '--first-parent', '--merges', '--reverse', 'main..HEAD');
  if (merges === null) throw new Stop('cannot list the merges of main from git');
  return {
    code: 0,
    lines: reverifyLines({
      phases,
      merges: merges.split('\n').filter((line) => line !== ''),
      isAncestor: (sha, head) => git('merge-base', '--is-ancestor', sha, head) !== null,
    }),
  };
}

function run(argv) {
  const [verb, slug, phase, ...rest] = argv;
  if (verb === 'landing' && argv.length !== 1) return { code: 2 };
  const common = /^[a-z0-9][a-z0-9-]*$/.test(slug ?? '') && /^P\d{2,}$/.test(phase ?? '') && rest.length === 0;
  if (verb === 'trace') return common ? traceSuites(slug, phase) : { code: 2 };
  const step = { run: runSuites, rerun: rerunSuites }[verb];
  if (verb !== 'landing' && !(step !== undefined && common)) return { code: 2 };
  try {
    return verb === 'landing' ? landing() : step(slug, phase);
  } catch (error) {
    if (error instanceof Stop || error.message.startsWith('cannot quote ')) {
      return { code: 3, lines: [`Gate suites stopped: ${error.message}`] };
    }
    throw error;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { code, lines } = run(process.argv.slice(2));
  if (code === 2) process.stderr.write(`${USAGE}\n`);
  else process.stdout.write(`${lines.join('\n')}\n`);
  process.exitCode = code;
}
