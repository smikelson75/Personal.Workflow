// Every decision of `gate-suites.mjs`: the suite run of a phase Gate, its trace, its rerun after `Late Fix`es, and the
// Phases to re-verify before Branch Landing. No file, Git, or process access: the repository is read and changed, and
// the tests are started, only through the `port` object that the caller passes.
// Files: read(path) -> text or null; exists(path); isDir(path), which follows a link; planSlugs() -> sorted;
// phaseFiles(slug) -> the names in the plan folder; filesUnder(entries) -> the files under them, globs expanded;
// expand(glob) -> its sorted files, or undefined without `fs.globSync`; repositoryFiles() -> tracked and new files;
// insideRepository(location) -> the repository path of the file it names, or null.
// Results: openResults(slug, phase) -> { gitPath, head } with the folder created, or null; resultsAt(slug, phase) ->
// the same without creating it; clearResults(slug, phase); tapNames(slug, phase) -> sorted `.tap` names;
// readResult(slug, phase, name) -> text or null; start(slug, phase, { command, name, append }) -> { status } or
// { failed }.
// Git and record: atRev(rev, path) -> text or null; ignoresCase(); fixLog() -> { commits } or { failed };
// lateSince(slug, phase, since); standing(slug, phase); recordedPhases(); modifiedProducts() -> { slugs } or
// { failed }; mainMerges() -> shas, oldest first, or null; isAncestor(sha, head); readRecord(slug, phase);
// writeRecord(slug, phase, record).
// Platform: cmd, true when a shell start runs cmd.exe; reporter, the TAP reporter of the Node runner steps.
import { selectFixCommits } from './fix-commits-core.mjs';
import { segments } from './gate-core.mjs';
import { changedShared, lateEntry, sharedList } from './late-fix-core.mjs';
import {
  aloneRuns,
  breakLines,
  covers,
  deferralNote,
  gateSettings,
  judge,
  latestCompleted,
  mergeResults,
  partChain,
  partCommand,
  readPassFile,
  readRuns,
  readTap,
  report,
  rerunResult,
  resultCounts,
  reverifyLines,
  splitSuite,
  traceIds,
  traceReport,
} from './gate-suites-core.mjs';
import { isTestFile, oracleEntries, ownTests, parseCards } from './own-tests-core.mjs';
import { headerLines, pickRunner, readSuite, scopeRunner } from './suite-line-core.mjs';
import { phaseRows } from './plan-rows-core.mjs';
import { openBreak, withSuite } from './phase-record-core.mjs';

const USAGE = 'usage: node gate-suites.mjs run <slug> <PNN> | trace <slug> <PNN> | rerun <slug> <PNN> | landing';
const PLANS = '.workflow/plans';
const SHARED_FILE = 'suite.workflow.json';
const SELECT_SPAN = /(?<![^\n]) {2}- run:[^\n]*\bselect(?: with)? `([^`\n]+)`/;
const TEST_FILE = /\.(?:test|spec)\.[^/]+$/;
const MARKDOWN_FILE = /\.(?:md|markdown)$/i;
const LATER_FILE = /^(alone|rerun)-(\d+)\.tap$/;
class Stop extends Error {}

const oraclesOf = (port, slug) => oracleEntries(port.read(`${PLANS}/${slug}/plan.md`) ?? '');

// Starts one command with its output in the results of the Phase; returns its exit status.
function start(port, slug, phase, { command, name, append = false }) {
  const started = port.start(slug, phase, { command, name, append });
  if (started.failed !== undefined) throw new Stop(started.failed);
  return started.status;
}

// The suite line of a Phase and its split, or a stop without a phase file or a suite line.
function readLine(port, slug, phase) {
  const file = `${PLANS}/${slug}/phase-${phase.slice(1)}.md`;
  const phaseText = port.read(file);
  if (phaseText === null) throw new Stop(`no phase file ${file}`);
  const settings = gateSettings(phaseText, phase);
  const { suite } = settings;
  if (suite === null) throw new Stop(`no Gate suite line in ${file}`);
  const others = port
    .planSlugs()
    .filter((other) => other !== slug)
    .map((other) => ({ slug: other, oracles: oraclesOf(port, other) }));
  // A glob entry holds its files.
  const active = oraclesOf(port, slug).flatMap((entry) =>
    /[*?[{]/.test(entry) ? [...port.filesUnder([entry])] : [entry],
  );
  const header = headerLines(phaseText);
  const marked = header.marker !== null;
  const read = readSuite(suite, { exists: (path) => port.exists(path) });
  const split = splitSuite(read, { suite, marked, active, others, expand: port.expand });
  return { ...settings, phaseText, header, marked, active, others, read, split };
}

// The test files a split line selects, or null for a line that is marked or not splittable.
function filesSelected(port, split) {
  if (split.whole) return null;
  const parts = [...(split.own === null ? [] : [split.own]), ...split.siblings.map(({ part }) => part)];
  return selectedFiles(
    port,
    parts.flatMap((part) => part.files),
  );
}

// The commands of every part, built before anything runs so that a stop starts no test. `own` is null when the line
// was split and no path of it is the active Product's; `steps` is the number of steps of a part.
function planRun(port, slug, phase) {
  const { suite, excludeSpan, known, phaseText, header, marked, active, others, read, split } = readLine(
    port,
    slug,
    phase,
  );
  const chainOf = (part) => {
    const { chain, stop } = partChain(part, { known, excludeSpan, cmd: port.cmd, reporter: port.reporter });
    if (stop !== undefined) throw new Stop(stop);
    return { chain };
  };
  const own = split.own === null ? [] : [{ name: 'own', part: split.own }];
  const runParts = [...own, ...split.siblings.map(({ slug: name, part }) => ({ name, part }))];
  return {
    suite,
    known,
    excludeSpan,
    split,
    note: deferralNote(read, { marked, active, others }),
    parts: runParts.map(({ name, part }) => ({ name, ...chainOf(part) })),
    runner: pickRunner({ suite, run: header.run, exists: (path) => port.exists(path) }),
    selectForm: SELECT_SPAN.exec(phaseText)?.[1] ?? null,
  };
}

// The command that starts `part`, or a stop when its Known Failures cannot be left out.
function commandFor(port, part, { known, excludeSpan }) {
  const command = partCommand(part, { known, excludeSpan, cmd: port.cmd, reporter: port.reporter });
  if (command.stop !== undefined) throw new Stop(command.stop);
  return command;
}

// Runs one part, one child per step of its line, or per batch of a step, all into `<name>-1.tap`. The chain ends after a
// step of which a child fails and names no failing test. Returns the `{ status, text }` of each child.
function runPart(port, { slug, phase }, { name, chain }) {
  const runs = [];
  let seen = 0;
  const runChild = (command) => {
    const status = start(port, slug, phase, { command, name: `${name}-1`, append: runs.length > 0 });
    const all = port.readResult(slug, phase, `${name}-1.tap`) ?? '';
    const text = all.slice(seen);
    seen = all.length;
    runs.push({ status, text });
    return status !== 0 && !readTap(text).results.some((result) => result.failed);
  };
  for (const group of chain) {
    if (group.map(runChild).includes(true)) break;
  }
  return runs;
}

// The results folder of a Phase, created when it is missing, with HEAD.
function openResults(port, slug, phase) {
  const results = port.openResults(slug, phase);
  if (results === null) throw new Stop('cannot read HEAD from git');
  return results;
}

// The `Fix commit:` lines of the commits since the last full run, at `since`, or since the start commit.
function fixLines(port, slug, phase, since) {
  const log = port.fixLog();
  if (log.failed !== undefined) throw new Stop(`cannot read the git log: ${log.failed}`);
  return selectFixCommits(log.commits, slug, phase, since);
}

// The test files the words of a split line select: a named or matched file as it is, and of a folder its test files,
// or every file when it holds none by that name. Sorted.
function selectedFiles(port, words) {
  const selected = words.flatMap((word) => {
    const found = [...port.filesUnder([word])];
    const tests = port.isDir(word) ? found.filter((file) => TEST_FILE.test(file)) : [];
    return tests.length > 0 ? tests : found;
  });
  return [...new Set(selected)].sort();
}

const repositoryTests = (port) => port.repositoryFiles().filter((file) => TEST_FILE.test(file));

// A path or title as it is compared: with every `\` removed.
const plainText = (text) => text.replaceAll('\\', '');

// The failing tests with the files that hold them, each test once; `lost` says that one was found in no file.
function locate(port, failing, files) {
  const candidates = files ?? repositoryTests(port);
  const texts = new Map();
  const textOf = (file) => {
    if (!texts.has(file)) texts.set(file, plainText(port.read(file) ?? ''));
    return texts.get(file);
  };
  const holding = (title) =>
    plainText(title) === '' ? [] : candidates.filter((file) => textOf(file).includes(plainText(title)));
  const found = new Map();
  let lost = false;
  for (const test of failing) {
    const file = port.insideRepository(test.started) ?? port.insideRepository(test.location);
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
function aloneCommand(port, { path, ids, whole }, plan) {
  const { runner, selectForm } = plan;
  const select = whole ? null : selectOption(runner, selectForm, ids);
  const line = scopeRunner(runner, [path], { select: select ?? '' });
  const steps = segments(line);
  const runnerAt = runner.before === '' ? 0 : segments(runner.before).length;
  const part = { text: line, steps, runnerAt, direct: steps.length === 1, split: true };
  return { command: commandFor(port, part, plan), whole: select === null };
}

// Runs each file of `selected` once, one child at a time, into `alone-<n>.tap`. Without a usable runner nothing runs.
function runAlone(port, { slug, phase }, selected, plan) {
  const runs = new Map();
  if (plan.runner.stop !== undefined) return runs;
  for (const [index, entry] of selected.entries()) {
    const name = `alone-${index + 1}`;
    const { command, whole } = aloneCommand(port, entry, plan);
    const status = start(port, slug, phase, { command, name });
    const { results } = readTap(port.readResult(slug, phase, `${name}.tap`) ?? '');
    runs.set(entry.path, { status, whole, results });
  }
  return runs;
}

function runSuites(port, slug, phase) {
  const plan = planRun(port, slug, phase);
  const { gitPath, head } = openResults(port, slug, phase);
  const record = port.readRecord(slug, phase);
  const since = record.suite?.head ?? null;
  port.clearResults(slug, phase);
  port.writeRecord(slug, phase, withSuite(record, null));

  const ran = readRuns(
    plan.parts.flatMap((part) => runPart(port, { slug, phase }, part)),
    plan.known,
  );
  const files = filesSelected(port, plan.split);
  const { tests, lost } = locate(port, ran.failing, files);
  const { breaks, alone } = judge(tests, runAlone(port, { slug, phase }, aloneRuns(tests), plan));
  const unnamed = ran.unnamed || lost;
  const suite = { head, command: plan.suite, files, ended: true, breaks, alone, unnamed };
  port.writeRecord(slug, phase, withSuite(port.readRecord(slug, phase), suite));

  const open = openBreak(suite);
  return {
    code: open ? 1 : 0,
    lines: report({
      tests: ran.tests,
      breaks,
      alone,
      unnamed,
      fixCommits: open ? fixLines(port, slug, phase, since) : [],
      folder: gitPath,
      note: plan.note,
    }),
  };
}

// Every Card of each phase file of a Plan.
const planCards = (port, slug) =>
  port
    .phaseFiles(slug)
    .filter((name) => /^phase-\d+\.md$/.test(name))
    .flatMap((name) => parseCards(port.read(`${PLANS}/${slug}/${name}`) ?? ''));

// The own tests of the Cards `ids` of a Phase as `{ id, paths }`, one path each; `id` is null for a whole file.
function lateOwnTests(port, slug, phase, ids) {
  const cards = parseCards(port.read(`${PLANS}/${slug}/phase-${phase.slice(1)}.md`) ?? '');
  const context = {
    cards,
    planCards: planCards(port, slug),
    oracles: port.planSlugs().flatMap((other) => oraclesOf(port, other)),
  };
  return cards
    .filter((card) => ids.includes(card.id))
    .flatMap((card) => ownTests(card, context).lines ?? [])
    .flatMap((line) =>
      line.paths
        .map((path) => path.replace(/^\.\//, ''))
        .filter((path) => port.exists(path))
        .flatMap((path) => (line.ids.length === 0 ? [null] : line.ids).map((id) => ({ id, paths: [path] }))),
    );
}

// What the shared file list, read at the commit before each round, says about the `Late Fix` commits: `invalid` with
// the detail, `missing` without a list, and the listed files they `changed`.
function sharedState(port, commits) {
  const ignoreCase = port.ignoresCase();
  const found = { invalid: null, missing: false, changed: new Set() };
  for (const preFix of new Set(commits.map(({ card }) => card.preFix))) {
    if (preFix === null) continue;
    const text = port.atRev(preFix, SHARED_FILE);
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
function rerunScope(port, commits, { unnamed, noList }) {
  const { invalid, missing, changed } = sharedState(port, commits);
  const lines = [];
  if (missing && !noList) lines.push(`Shared files: no list at ${SHARED_FILE}`);
  if (invalid !== null) {
    lines.push(`Shared files: ${SHARED_FILE} is not valid - ${invalid}; full suite runs again`);
  }
  if (!unnamed) lines.push(...[...changed].map((path) => `Shared file changed: ${path} - full suite runs again`));
  return { lines, full: unnamed || invalid !== null || changed.size > 0, missing };
}

// Runs one command per file into `rerun-<n>.tap`, numbered after those of earlier reruns.
function runSelected(port, { slug, phase }, selected, plan) {
  const numbers = port
    .tapNames(slug, phase)
    .map((name) => LATER_FILE.exec(name))
    .filter((match) => match?.[1] === 'rerun')
    .map((match) => Number(match[2]));
  const last = Math.max(0, ...numbers);
  return selected.map((entry, index) => {
    const name = `rerun-${last + index + 1}`;
    const { command, whole } = aloneCommand(port, entry, plan);
    const status = start(port, slug, phase, { command, name });
    return { path: entry.path, whole, status, text: port.readResult(slug, phase, `${name}.tap`) ?? '' };
  });
}

// Runs the open breaks and the own tests of the `Late Fix` Cards `ids`, and saves what is still open.
function runRerun(port, slug, phase, ids) {
  const plan = planRun(port, slug, phase);
  if (plan.runner.stop !== undefined) throw new Stop(`no usable runner - ${plan.runner.stop}`);
  const { gitPath, head } = openResults(port, slug, phase);
  const record = port.readRecord(slug, phase);
  const breaks = record.suite.breaks.map(({ path, id }) => ({ id, paths: [path] }));
  const selected = aloneRuns([...breaks, ...lateOwnTests(port, slug, phase, ids)]);
  const { suite, tests, failed } = rerunResult(
    record.suite,
    runSelected(port, { slug, phase }, selected, plan),
    plan.known,
  );
  port.writeRecord(slug, phase, { ...record, suite, late: { ...lateEntry(record), rerun: head } });

  if (!openBreak(suite)) return { code: 0, lines: [`Late Fix rerun: pass - ${tests} tests`] };
  return {
    code: 1,
    lines: [
      `Late Fix rerun: fail - ${failed} of ${tests} tests`,
      ...fixLines(port, slug, phase, suite.head),
      ...breakLines(suite),
      `Suite results: ${gitPath}`,
    ],
  };
}

function rerunSuites(port, slug, phase) {
  const record = port.readRecord(slug, phase);
  if (record.suite?.ended !== true) throw new Stop('no full run to rerun');
  const since = port.lateSince(slug, phase, record.suite.head);
  if (since === null) throw new Stop('cannot read the commits since the full run from git');
  const { noList } = lateEntry(record);
  const scope = rerunScope(port, since.commits, { unnamed: record.suite.unnamed === true, noList });
  if (scope.missing && !noList) {
    port.writeRecord(slug, phase, { ...record, late: { ...lateEntry(record), noList: true } });
  }
  const result = scope.full ? runSuites(port, slug, phase) : runRerun(port, slug, phase, since.completed);
  return { code: result.code, lines: [...scope.lines, ...result.lines] };
}

// `isForeign(title)` for a whole pass: true when the title, with every `\` removed, is found in the text of a file
// under another Plan's Oracle that the active Plan's Oracle does not cover. An unreadable file holds nothing.
function foreignCheck(port, slug) {
  const active = port.filesUnder(oraclesOf(port, slug));
  const siblingEntries = port
    .planSlugs()
    .filter((other) => other !== slug)
    .flatMap((other) => oraclesOf(port, other));
  const foreign = [...port.filesUnder(siblingEntries)].filter((file) => !active.has(file));
  const texts = foreign.map((file) => (port.read(file) ?? '').replaceAll('\\', ''));
  return (title) => {
    const plain = title.replaceAll('\\', '');
    return texts.some((text) => text.includes(plain));
  };
}

// A function that calls `read` at its first call and gives that value from then on.
function once(read) {
  let value;
  return () => (value ??= read());
}

// `counts(result, id)` of a trace: `resultCounts` with the files of the repository. `byTitle` says that the line ran
// whole or with a path above the Oracle, and `mixed` that the split own part also runs paths outside every Oracle. The
// files are read once, when a result first needs them.
function titleCheck(port, slug, { byTitle, mixed }) {
  const realFiles = (files) =>
    new Set([...files].map((file) => port.insideRepository(file)).filter((file) => file !== null));
  const activeFiles = once(() => realFiles(port.filesUnder(oraclesOf(port, slug))));
  const plannedFiles = once(() =>
    realFiles(port.filesUnder(port.planSlugs().flatMap((other) => oraclesOf(port, other)))),
  );
  const textsOf = (files) => [...files].map((file) => port.read(file) ?? '');
  const beside = (oracle, wanted) =>
    textsOf(port.repositoryFiles().filter((file) => wanted(file) && !oracle.has(port.insideRepository(file))));
  const isOther = (file) => !isTestFile(file) && !file.startsWith('.workflow/') && !MARKDOWN_FILE.test(file);
  const textsBeside = (oracle) => ({
    outside: once(() => beside(oracle(), isTestFile)),
    other: once(() => beside(oracle(), isOther)),
  });
  const inside = once(() => textsOf(activeFiles()));
  const besideActive = textsBeside(activeFiles);
  const besideEvery = textsBeside(plannedFiles);
  const inOracle = (file) => file !== null && activeFiles().has(file);
  return (result, id) => {
    const file = port.insideRepository(result.location);
    return resultCounts(result.title, id, {
      located: {
        test: file !== null && isTestFile(file),
        inOracle: inOracle(file),
        text: () => (file === null ? '' : (port.read(file) ?? '')),
      },
      started: result.started ? { inOracle: inOracle(port.insideRepository(result.started)) } : null,
      oracleOnly: !byTitle && !mixed,
      later: result.later === true,
      inside,
      ...(byTitle || result.later ? besideActive : besideEvery),
    });
  };
}

// The later result files of a Phase of one kind, `alone` or `rerun`, in the order they were written.
const laterResults = (port, slug, phase, kind) =>
  port
    .tapNames(slug, phase)
    .map((name) => LATER_FILE.exec(name))
    .filter((match) => match?.[1] === kind)
    .sort((a, b) => Number(a[2]) - Number(b[2]))
    .map(([name]) => readTap(port.readResult(slug, phase, name) ?? '').results);

// The files of a full run as `{ name, text, pass }`: of the `.tap` names, those of no later run.
export const passFiles = (names, textOf) =>
  names
    .filter((name) => !LATER_FILE.test(name))
    .map((name) => {
      const text = textOf(name);
      return { name, text, pass: text === null ? null : readPassFile(name, text) };
    });

// Why the saved results of a Phase cannot be traced, or null when they stand.
function staleCause(port, { slug, phase }, entries, head) {
  const { suite } = port.readRecord(slug, phase);
  const holds = entries.some(({ name, pass }) => /^own-\d+\.tap$/.test(name) && pass !== null && !pass.skip);
  if (!suite || !holds) return 'no results for this pass';
  if (port.standing(slug, phase) !== null) {
    return `results are from ${String(suite.head).slice(0, 7)} and HEAD is ${head.slice(0, 7)}`;
  }
  const broken = entries.find(({ text, pass }) => text === null || (!pass.skip && !pass.complete));
  if (broken === undefined) return null;
  return `${broken.name} ${broken.text === null ? 'cannot be read' : 'is cut off'}`;
}

// Traces the IDs of a Phase header against the saved results of the last full run. Starts no test.
function traceSuites(port, slug, phase) {
  const file = `${PLANS}/${slug}/phase-${phase.slice(1)}.md`;
  const phaseText = port.read(file) ?? '';
  const ids = traceIds(phaseText);
  if (ids.length === 0) return { code: 3, lines: [`Traceability stopped: no scenario IDs in ${file}`] };
  const stopped = (cause) => ({ code: 3, lines: [`Traceability stopped: no suite results - ${cause}`] });
  const results = port.resultsAt(slug, phase);
  if (results === null) return stopped('cannot read HEAD from git');
  const entries = passFiles(port.tapNames(slug, phase), (name) => port.readResult(slug, phase, name));
  const cause = staleCause(port, { slug, phase }, entries, results.head);
  if (cause !== null) return stopped(cause);
  const { suite } = port.readRecord(slug, phase);
  const files = mergeResults({
    files: entries.map(({ pass }) => pass).filter((pass) => !pass.skip),
    alone: laterResults(port, slug, phase, 'alone'),
    passed: suite.alone.map(({ title }) => title),
    rerun: laterResults(port, slug, phase, 'rerun'),
  });
  // A whole line, or an own part with a path above the Oracle, can run any file of the repository.
  const own = ownPart(port, slug, phase);
  const byTitle = suite.files === null || own?.unlocated === true;
  const mixed = !byTitle && own?.outside === true;
  const traced = traceReport({
    ids,
    files,
    known: gateSettings(phaseText, phase).known,
    isForeign: byTitle ? foreignCheck(port, slug) : undefined,
    counts: titleCheck(port, slug, { byTitle, mixed }),
  });
  return traced.code === 0 && openBreak(suite) ? { code: 1, lines: breakLines(suite) } : traced;
}

// The suite results of every Phase that stand on this branch and have no open break.
const standingRuns = (port) =>
  port.recordedPhases().flatMap(({ slug, phase }) => {
    const { suite } = port.readRecord(slug, phase);
    return port.standing(slug, phase) === null && !openBreak(suite) ? [suite] : [];
  });

// True for the error of a suite line that cannot be read or split.
const unreadableLine = (error) => error instanceof Stop || error.message.startsWith('cannot quote ');

// The own part of the split suite line, or null without one. A line that cannot be read counts as `unlocated`.
function ownPart(port, slug, phase) {
  try {
    return readLine(port, slug, phase).split.own;
  } catch (error) {
    if (unreadableLine(error)) return { unlocated: true };
    throw error;
  }
}

// The suite line of a Phase as `covers` reads it; a line that cannot be read is covered by no run.
function lineOf(port, slug, phase) {
  try {
    const { suite, split } = readLine(port, slug, phase);
    return { command: suite, files: filesSelected(port, split) };
  } catch (error) {
    if (unreadableLine(error)) return { command: null, files: null };
    throw error;
  }
}

// The latest Phase of a Product that the branch completed, or null.
function completedOnBranch(port, slug) {
  const text = port.read(`${PLANS}/${slug}/plan.md`);
  if (text === null) return null;
  const onMain = phaseRows(port.atRev('main', `${PLANS}/${slug}/plan.md`) ?? '');
  return latestCompleted(new Map([...phaseRows(text)].filter(([id]) => onMain.get(id) !== 'completed')));
}

// The head of the Phase's own run with no open break, or null.
function passedHead(port, slug, phase) {
  const { suite } = port.readRecord(slug, phase);
  return suite?.ended === true && !openBreak(suite) ? suite.head : null;
}

// The Phases to re-verify before Branch Landing: the latest Phase the branch completed of each modified Product, when no
// standing results cover it. Starts no test and writes nothing.
function landing(port) {
  const products = port.modifiedProducts();
  if (products.failed !== undefined) throw new Stop(products.failed.split(/\r?\n/).join(' '));
  const runs = standingRuns(port);
  const phases = products.slugs.flatMap((slug) => {
    const phase = completedOnBranch(port, slug);
    if (phase === null) return [];
    const line = lineOf(port, slug, phase);
    return [{ slug, phase, covered: runs.some((found) => covers(found, line)), passed: passedHead(port, slug, phase) }];
  });
  const merges = port.mainMerges();
  if (merges === null) throw new Stop('cannot list the merges of main from git');
  return {
    code: 0,
    lines: reverifyLines({
      phases,
      merges,
      isAncestor: (sha, head) => port.isAncestor(sha, head),
    }),
  };
}

function run(argv, port) {
  const [verb, slug, phase, ...rest] = argv;
  if (verb === 'landing' && argv.length !== 1) return { code: 2 };
  const common = /^[a-z0-9][a-z0-9-]*$/.test(slug ?? '') && /^P\d{2,}$/.test(phase ?? '') && rest.length === 0;
  if (verb === 'trace') return common ? traceSuites(port, slug, phase) : { code: 2 };
  const step = { run: runSuites, rerun: rerunSuites }[verb];
  if (verb !== 'landing' && !(step !== undefined && common)) return { code: 2 };
  try {
    return verb === 'landing' ? landing(port) : step(port, slug, phase);
  } catch (error) {
    if (unreadableLine(error)) {
      return { code: 3, lines: [`Gate suites stopped: ${error.message}`] };
    }
    throw error;
  }
}

// Runs one command line of `gate-suites.mjs` (the words after the script name) against `port`, and returns the exit code
// and the whole stdout and stderr text.
export function suiteCommand(args, port) {
  const { code, lines } = run(args, port);
  if (code === 2) return { code, stdout: '', stderr: `${USAGE}\n` };
  return { code, stdout: `${lines.join('\n')}\n`, stderr: '' };
}
