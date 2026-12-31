// Every decision of the verbs of `focused-lint.mjs`. No file, Git, or process access: the repository is read and
// changed, and the lint script is started, only through the `port` object that the caller passes.
// Files: read(path) -> text or null, or with { required: true } the error of the read; write(path, text); exists(path); isFolder(path), which follows a link;
// spelled(path) -> the path from the root, in one spelling per file; planSlugs(); expand(entries, ignoreCase) -> the
// paths the lint script gets; keeping(paths, action); stacks() -> the stack ids.
// Lint and Git: setup() -> what `lintSetup` returns; setupStop(command, slug) -> what `setupStop` returns;
// lint(operation, paths, options) -> what `runLint` returns; ignoresCase(); namesAt(ref, paths, ignoreCase) -> the
// names of the paths that `ref` holds; isCommit(ref); changedPaths(); trackedFiles(); differing(); restore(paths);
// commit(subject, paths); head(). Clock: today() -> `YYYY-MM-DD`.
import { addedMisses, isAutonomousFix } from './added-lint-core.mjs';
import { foldPath } from './gate-core.mjs';
import { addedErrors, missLines } from './lint-core.mjs';
import {
  cardSection,
  exceptionMisses,
  readExceptionPlan,
  settingsHits,
  unplannedExceptions,
} from './lint-exception-core.mjs';
import { formatCard } from './lint-format-core.mjs';
import { withLintCheck, withLintStop, withOldErrorsLeft } from './lint-record-core.mjs';
import { LINT_CONFIG_FILE, stopLines } from './lint-stop-core.mjs';
import { entryLine, oldErrors } from './old-lint-core.mjs';
import { oldLint } from './old-lint-step-core.mjs';
import { parseCards } from './own-tests-core.mjs';

const USAGE = [
  'usage: node focused-lint.mjs ready work-planner|pull-work <slug> | remind',
  '       node focused-lint.mjs settings work-planner|pull-work <slug> <path>...',
  '       node focused-lint.mjs check|fix <slug> <PNN> <SNN> [--engineer senior]',
  '       node focused-lint.mjs format <slug> <PNN> <SNN>',
  '       node focused-lint.mjs old work-planner|pull-work <slug> <path>...',
  '       node focused-lint.mjs tests check|fix <slug> <PNN> <SNN>',
  '       node focused-lint.mjs record <slug> <PNN> <SNN> [--stop]',
].join('\n');
const REMINDER = `Reminder: no Lint Config at ${LINT_CONFIG_FILE} - the focused lint check is off; the node-esm code-style add-on turns it on.`;
const COMMANDS = ['work-planner', 'pull-work'];
const OPERATIONS = ['check', 'fix', 'format'];
const TEST_OPERATIONS = ['check', 'fix'];
const SLUG = /^[a-z0-9][a-z0-9-]*$/;
const PHASE = /^P\d{2,}$/;
const CARD = /^S\d{2,}$/;

const print = (code, lines) => ({ code, stdout: lines.length > 0 ? `${lines.join('\n')}\n` : '', stderr: '' });

const usage = () => ({ code: 2, stdout: '', stderr: `${USAGE}\n` });

const NO_RESULT = { files: [], errors: [], unformatted: [], exceptions: [] };

// HEAD in the small lane or without a `Tests locked` sha, else that sha.
function lockedRef(port, slug) {
  // Without a plan there is no lane and no sha.
  const plan = port.read(`.workflow/plans/${slug}/plan.md`) ?? '';
  const lane = /^- Lane: (\S+)/m.exec(plan)?.[1];
  const sha = /^- Tests locked: `([0-9a-f]{7,40})`/m.exec(plan)?.[1];
  return lane === 'small' || sha === undefined ? 'HEAD' : sha;
}

// The files among the `Acceptance tests` entries: no folder, and nothing under one.
function testPaths(port, entries, ignoreCase) {
  const key = (path) => foldPath(port.spelled(path), ignoreCase);
  const folders = entries.filter((entry) => entry.endsWith('/') || port.isFolder(entry)).map(key);
  const files = entries.filter((entry) => {
    const own = key(entry);
    return !folders.some((folder) => folder === '' || own === folder || own.startsWith(`${folder}/`));
  });
  return port.expand(files, ignoreCase);
}

// { locked, names, fresh }: the paths the ref holds, their names there, and every other path.
function splitAtRef(port, ref, paths, ignoreCase) {
  const key = (path) => foldPath(path, ignoreCase);
  const own = paths.map((path) => port.spelled(path));
  const names = port.namesAt(ref, own, ignoreCase);
  const held = new Set(names.map(key));
  const isLocked = (path, index) => held.has(key(own[index]));
  return { names, locked: paths.filter(isLocked), fresh: paths.filter((path, index) => !isLocked(path, index)) };
}

// Returns { result } or { stopped }. An empty list starts no run.
function lint(port, operation, paths, options) {
  if (paths.length === 0) return { result: NO_RESULT };
  const outcome = port.lint(operation, paths, options);
  return outcome.stopped === undefined ? { result: outcome.result } : { stopped: outcome.stopped };
}

// The three runs: { fresh, locked, before } results, or { stopped }.
function lintRuns(port, operation, ref, { fresh, locked, names }) {
  const first = lint(port, operation, fresh);
  if (first.stopped !== undefined) return first;
  const second = lint(port, 'check', locked);
  if (second.stopped !== undefined) return second;
  const { errors, exceptions } = second.result;
  const atRef = errors.length + exceptions.length > 0 ? names : [];
  const third = lint(port, 'check', atRef, { at: ref });
  if (third.stopped !== undefined) return third;
  return { fresh: first.result, locked: second.result, before: third.result };
}

const stop = (line) => ({ code: 3, lines: [line] });

// The `tests` verb: checks a Card's `Acceptance tests`. A file that is not in the locked commit is linted in full; a
// locked file only fails for what it did not have at the lock, and is never written.
// Returns { code, lines }, with the covered `files` unless it stopped, and prints nothing. `setup` is the usable or
// stopped lint setup of the repository.
function lintTests(port, { operation, slug, entries, plan, setup }) {
  const ref = lockedRef(port, slug);
  if (ref !== 'HEAD' && !port.isCommit(ref)) return stop(`focused-lint: cannot read Tests locked ${ref}`);

  const ignoreCase = port.ignoresCase();
  const paths = testPaths(port, entries, ignoreCase);
  // Without a path no lint script starts, so only the setup itself can stop.
  if (paths.length === 0 && setup.stopped !== undefined) return stop(`Lint stopped: ${setup.stopped}`);
  const split = splitAtRef(port, ref, paths, ignoreCase);
  const runs = lintRuns(port, operation, ref, split);
  if (runs.stopped !== undefined) return stop(`Lint stopped: ${runs.stopped}`);

  const { fresh, locked, before } = runs;
  const files = [...fresh.files, ...locked.files];
  const errors = [...fresh.errors, ...addedErrors(locked.errors, before.errors, ignoreCase)];
  const exceptionLines = exceptionMisses({
    files,
    exceptions: [...fresh.exceptions, ...locked.exceptions],
    plan,
    before: before.exceptions,
    ignoreCase,
    locked: split.locked,
  });
  const misses = [...missLines({ files, errors, unformatted: fresh.unformatted }), ...exceptionLines];
  return { code: misses.length > 0 ? 1 : 0, lines: [...misses, `Lint checked: ${files.length} files`], files };
}

// { result } of the check at HEAD of the paths that HEAD holds, an empty result when it holds none, or
// { stopped: <cause> }.
function headResult(port, paths, ignoreCase) {
  const basePaths = port.namesAt('HEAD', paths, ignoreCase);
  if (basePaths.length === 0) return { result: { files: [], errors: [], unformatted: [], exceptions: [] } };
  const outcome = port.lint('check', basePaths, { at: 'HEAD' });
  return outcome.stopped === undefined ? { result: outcome.result } : { stopped: outcome.stopped };
}

// { before } with the exceptions the Card's paths hold at HEAD, or { stopped: <cause> }. Without an exception now,
// none can be new, so nothing is read.
function baseline(port, paths, { files, exceptions }, ignoreCase) {
  if (!exceptions.some((exception) => files.includes(exception.file))) return { before: [] };
  const head = headResult(port, paths, ignoreCase);
  return head.stopped === undefined ? { before: head.result.exceptions } : head;
}

// { files, unplanned } of a `test-fix` Card, from the check of its `Acceptance tests`, or { stopped: <line> }.
function testsCheck(port, { slug, card, plan, setup }) {
  const outcome = lintTests(port, { operation: 'check', slug, entries: card.tests, plan, setup });
  if (outcome.code === 3) return { stopped: outcome.lines[0] };
  return { files: outcome.files.length, unplanned: [] };
}

// { files, unplanned, result } of every other Card, from the check of its lint paths, or { stopped: <line> }.
function filesCheck(port, { card, plan, setup }) {
  const stopped = (cause) => ({ stopped: `Lint stopped: ${cause}` });
  const ignoreCase = port.ignoresCase();
  const paths = port.expand(card.files, ignoreCase);
  // Without a path no lint script starts, so only the setup itself can stop.
  const outcome = paths.length > 0 ? port.lint('check', paths) : setup;
  if (outcome.stopped !== undefined) return stopped(outcome.stopped);
  const result = outcome.result ?? { files: [], exceptions: [] };
  const head = baseline(port, paths, result, ignoreCase);
  if (head.stopped !== undefined) return stopped(head.stopped);
  const unplanned = unplannedExceptions({ ...result, plan, before: head.before, ignoreCase });
  return { files: result.files.length, unplanned, result };
}

// The phase text with the check on the Card; an autonomous fix Card also gets the old lint errors it left.
function withRecord(port, phaseText, id, found) {
  const text = withLintCheck(phaseText, id, found);
  if (!isAutonomousFix(cardSection(phaseText, id) ?? '')) return text;
  const today = port.today();
  const left = found.files === 0 ? null : oldErrors({ ...found.result, today }).length;
  return withOldErrorsLeft(text, id, left);
}

// Returns { code, lines } and writes the Card's `Lint checked` field. A stop writes nothing.
function recordCheck(port, { file, slug, card, plan, setup }) {
  const check = card.kind === 'test-fix' ? testsCheck : filesCheck;
  const found = check(port, { slug, card, plan, setup });
  if (found.stopped !== undefined) return stop(found.stopped);
  // Read after the lint runs, so that the write starts from the file as it is now.
  port.write(file, withRecord(port, port.read(file, { required: true }), card.id, found));
  const line = `Lint recorded: ${card.id} - ${found.files} files, ${found.unplanned.length} unplanned`;
  return { code: 0, lines: [line] };
}

// Returns { code, lines } and adds 1 to the Card's `Lint stops`. Starts no lint script.
function recordStop(port, { file, card }) {
  const { text, stops } = withLintStop(port.read(file, { required: true }), card.id);
  port.write(file, text);
  return { code: 0, lines: [`Lint recorded: ${card.id} - ${stops} stops`] };
}

function ready(port, args) {
  const [command, slug] = args;
  if (args.length !== 2 || !COMMANDS.includes(command) || !SLUG.test(slug)) return usage();
  const lines = port.setupStop(command, slug);
  return lines === null ? print(0, []) : print(3, lines);
}

// Starts no process: prints the reminder only for a node-esm repository without a Lint Config.
function remind(port, args) {
  if (args.length !== 0) return usage();
  if (port.exists(LINT_CONFIG_FILE)) return print(0, []);
  if (!port.stacks().includes('node-esm')) return print(0, []);
  return print(0, [REMINDER]);
}

function format(port, slug, card) {
  const command = card.kind === 'setup' ? 'work-planner' : 'pull-work';
  const { code, lines } = formatCard(port, { slug, id: card.id, files: card.files, command });
  return print(code, lines);
}

// { slug, phase, id, engineer } of the arguments, or null on a usage error.
function focusedArgs(operation, args) {
  const [slug, phase, id, ...option] = args;
  if (args.length < 3 || !SLUG.test(slug) || !PHASE.test(phase) || !CARD.test(id)) return null;
  if (option.length === 0) return { slug, phase, id, engineer: null };
  const [flag, engineer] = option;
  const accepted = operation !== 'format' && option.length === 2 && flag === '--engineer' && engineer === 'senior';
  return accepted ? { slug, phase, id, engineer } : null;
}

// { card, phaseText, file } of the Card in the phase file, or { missing: <stop line> }.
function findCard(port, slug, phase, id) {
  const file = `.workflow/plans/${slug}/phase-${phase.slice(1)}.md`;
  const phaseText = port.read(file) ?? '';
  const card = parseCards(phaseText).find((other) => other.id === id);
  return card === undefined ? { missing: `focused-lint: no Card ${id} in ${file}` } : { card, phaseText, file };
}

// { plan } of the Card's `Lint exceptions`, or { invalid: <stop line> }.
function exceptionPlan(phaseText, id) {
  const plan = readExceptionPlan(cardSection(phaseText, id) ?? '');
  return plan.invalid === undefined
    ? { plan }
    : { invalid: `focused-lint: invalid Lint exceptions line in ${id}: ${plan.invalid}` };
}

// The miss lines of an autonomous fix Card, only for what HEAD does not hold, or { stopped: <cause> }. HEAD is linted
// once, and only when there is something to compare.
function addedLines(port, { paths, result, plan, engineer, ignoreCase }) {
  const { errors, unformatted, exceptions } = result;
  const found = errors.length + unformatted.length + exceptions.length;
  const head = found > 0 ? headResult(port, paths, ignoreCase) : { result: { ...result, exceptions: [] } };
  if (head.stopped !== undefined) return head;
  const before = head.result.exceptions;
  const locked = result.files;
  const exceptionLines = exceptionMisses({ ...result, plan, before, engineer, ignoreCase, locked });
  return { misses: [...missLines(addedMisses(result, head.result, ignoreCase)), ...exceptionLines] };
}

// The miss lines of every other Card, or { stopped: <cause> }.
function allLines(port, { paths, result, plan, engineer, ignoreCase }) {
  const head = baseline(port, paths, result, ignoreCase);
  if (head.stopped !== undefined) return head;
  const exceptionLines = exceptionMisses({ ...result, plan, before: head.before, engineer, ignoreCase });
  return { misses: [...missLines(result), ...exceptionLines] };
}

function focused(port, operation, args) {
  const parsed = focusedArgs(operation, args);
  if (parsed === null) return usage();
  const { slug, phase, id, engineer } = parsed;
  const setup = port.setup();
  if (setup === null) return print(0, []);

  const { card, phaseText, missing } = findCard(port, slug, phase, id);
  if (missing !== undefined) return print(3, [missing]);
  if (operation === 'format') return format(port, slug, card);
  const { plan, invalid } = exceptionPlan(phaseText, id);
  if (invalid !== undefined) return print(3, [invalid]);

  const ignoreCase = port.ignoresCase();
  const paths = port.expand(card.files, ignoreCase);
  // Without a path no lint script starts, so only the setup itself can stop.
  const outcome = paths.length > 0 ? port.lint(operation, paths) : setup;
  if (outcome.stopped !== undefined) return print(3, [`Lint stopped: ${outcome.stopped}`]);
  const result = outcome.result ?? { files: [], errors: [], unformatted: [], exceptions: [] };
  const check = isAutonomousFix(cardSection(phaseText, id) ?? '') ? addedLines : allLines;
  const { misses, stopped } = check(port, { paths, result, plan, engineer, ignoreCase });
  if (stopped !== undefined) return print(3, [`Lint stopped: ${stopped}`]);
  return print(misses.length > 0 ? 1 : 0, [...misses, `Lint checked: ${result.files.length} files`]);
}

// Checks the `Acceptance tests` of a Card.
function tests(port, [operation, ...args]) {
  const parsed = focusedArgs(operation, args);
  if (!TEST_OPERATIONS.includes(operation) || parsed === null || args.length !== 3) return usage();
  const { slug, phase, id } = parsed;
  const setup = port.setup();
  if (setup === null) return print(0, []);

  const { card, phaseText, missing } = findCard(port, slug, phase, id);
  if (missing !== undefined) return print(3, [missing]);
  const { plan, invalid } = exceptionPlan(phaseText, id);
  if (invalid !== undefined) return print(3, [invalid]);
  const { code, lines } = lintTests(port, { operation, slug, entries: card.tests, plan, setup });
  return print(code, lines);
}

// Records the lint check of a Card, or with `--stop` one engineer stop caused by lint, on the Card.
function record(port, args) {
  const [, , , flag] = args;
  const parsed = focusedArgs('check', args.slice(0, 3));
  if (parsed === null || args.length > 4 || (args.length === 4 && flag !== '--stop')) return usage();
  const { slug, phase, id } = parsed;
  const setup = port.setup();
  if (setup === null) return print(0, []);

  const { card, phaseText, file, missing } = findCard(port, slug, phase, id);
  if (missing !== undefined) return print(3, [missing]);
  if (flag === '--stop') {
    const stopped = recordStop(port, { file, card });
    return print(stopped.code, stopped.lines);
  }
  const { plan, invalid } = exceptionPlan(phaseText, id);
  if (invalid !== undefined) return print(3, [invalid]);
  const { code, lines } = recordCheck(port, { file, slug, card, plan, setup });
  return print(code, lines);
}

// Names the paths among the given ones that are the Lint Config or a lint settings path: 1 with lines, else 0.
function settings(port, args) {
  const [command, slug, ...paths] = args;
  if (paths.length === 0 || !COMMANDS.includes(command) || !SLUG.test(slug)) return usage();
  const outcome = port.lint('check', []);
  if (outcome === null) return print(0, []);
  if (outcome.stopped !== undefined) return print(3, stopLines(outcome, command, slug));
  const ignoreCase = port.ignoresCase();
  const hits = settingsHits(paths, outcome.result.settings, ignoreCase);
  return print(
    hits.length > 0 ? 1 : 0,
    hits.map((path) => `Lint settings path: ${path}`),
  );
}

// Names the lint errors that the given files already hold: 1 with lines, else 0.
function old(port, args) {
  const [command, slug, ...paths] = args;
  if (paths.length === 0 || !COMMANDS.includes(command) || !SLUG.test(slug)) return usage();
  const outcome = oldLint(port, paths);
  if (outcome === null) return print(0, []);
  if (outcome.stopped !== undefined) return print(3, stopLines(outcome, command, slug));
  const lines = outcome.entries.map((entry) => `Old lint error: ${entryLine(entry)}`);
  return print(lines.length > 0 ? 1 : 0, lines);
}

// The exit code and the whole stdout and stderr text of one run; `args` are the words after the script name.
export function lintCommand([verb, ...args], port) {
  if (verb === 'ready') return ready(port, args);
  if (verb === 'settings') return settings(port, args);
  if (verb === 'remind') return remind(port, args);
  if (verb === 'old') return old(port, args);
  if (verb === 'tests') return tests(port, args);
  if (verb === 'record') return record(port, args);
  return OPERATIONS.includes(verb) ? focused(port, verb, args) : usage();
}
