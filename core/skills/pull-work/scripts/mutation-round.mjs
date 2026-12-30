// Runs the Gate's mutation step: one gate run, at most one mutation fix round Card, and its checks. `late` measures
// only what the `Late Fix`es changed, and opens no round.
// Exit 0: the step or the round is over (summary lines). 1: stopped. 2: usage or a precondition miss, on stderr.
//   3: `Dispatch: SNN`. 4: `Review: SNN`. 5: rejected claims wait for `settle`.
// Usage: node mutation-round.mjs <open|check|fail|verdict|settle|late> <slug> <PNN> [options]
//   (run from the repository root)
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WAIVER_FILE, readWaivers, sourceLines, writeWaivers } from './mutation-contract.mjs';
import { cardDoneWhen, codeSpan, codeSpans, foldPath, globRegex, materialize, touchesNested } from './gate-core.mjs';
import { headerLines, pickRunner, scopeRunner } from './suite-line-core.mjs';
import {
  MALFORMED_PREFIX,
  applySettle,
  endedRecord,
  isBreach,
  isQueueFile,
  oneLine,
  parseSettle,
  parseVerdict,
  rerunFailedLine,
  roundSuites,
  settleLine,
  skippedLine,
  stoppedLines,
  summaryLines,
  underOracle,
  withoutSuite,
} from './mutation-round-core.mjs';
import { oracleEntries, parseCards } from './own-tests-core.mjs';
import { changedLinesOf, isChanged, scoreOf } from './mutation-score-core.mjs';
import { readRecord, recordFolder, writeRecord } from './phase-record.mjs';
import { entryLine } from './old-lint-core.mjs';
import { oldLint } from './old-lint.mjs';
import {
  claimsToSettle,
  groupEquivalents,
  mergeWaivers,
  noCoverageLines,
  splitWaived,
  survivorWaiver,
  targetLines as survivorTargetLines,
  unprovenTargets,
  waiverKey,
  waiversLine,
} from './mutation-result-core.mjs';
import { setupStop, stopLines } from './lint-run.mjs';
import { formatCard } from './lint-format.mjs';
import { lateEntry } from './late-fix-core.mjs';
import { lateSince } from './late-fix.mjs';
import { startedLine } from './gate-suites.mjs';
import { splitPaths } from './lint-core.mjs';

const USAGE = 'usage: node mutation-round.mjs <open|check|fail|verdict|settle|late> <slug> <PNN> [options]';
const PLANS = '.workflow/plans';
const HERE = dirname(fileURLToPath(import.meta.url));

class Stop {
  constructor(code, lines, stream = 'stdout') {
    this.code = code;
    this.lines = lines;
    this.stream = stream;
  }
}

function parseArgs(argv) {
  const [verb, slug, phase, ...rest] = argv;
  const valid =
    Object.hasOwn(VERBS, verb) &&
    slug !== undefined &&
    !slug.startsWith('-') &&
    phase !== undefined &&
    /^P\d+$/.test(phase);
  if (!valid) throw usage();
  const number = phase.slice(1).padStart(2, '0');
  return { verb, slug, phase: `P${number}`, number, rest };
}

const usage = () => new Stop(2, [USAGE], 'stderr');

const print = (lines) => process.stdout.write(`${lines.join('\n')}\n`);

function git(args, options = {}) {
  return spawnSync('git', args, { cwd: process.cwd(), encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, ...options });
}

function changedEntries() {
  const fields = git(['status', '--porcelain', '-z', '--untracked-files=all']).stdout.split('\0');
  if (fields[fields.length - 1] === '') fields.pop();
  const paths = [];
  for (let i = 0; i < fields.length; i += 1) {
    const code = fields[i].slice(0, 2);
    paths.push(fields[i].slice(3));
    if (/[RC]/.test(code)) {
      i += 1;
      if (code.includes('R')) paths.push(fields[i]);
    }
  }
  return paths;
}

// A changed path ending in `/` is a nested repository or worktree folder.
const isNested = (path) => path.endsWith('/');

// The changed paths that are nested repositories; a staged one has no `/`. Read before a revert touches any path.
const nestedRepos = () => changedEntries().filter((path) => isNested(path) || existsSync(join(path, '.git')));

// Whether nested repository paths are matched without regard to case.
const ignoresCase = () => git(['config', '--bool', 'core.ignorecase']).stdout.trim() === 'true';

// The changed paths without the Feature Queue when its change is committed: another session commits it, so it is not a stray.
function withoutCommittedQueue(changed) {
  const ignoreCase = ignoresCase();
  return changed.filter((path) => {
    if (!isQueueFile(path, ignoreCase)) return true;
    const status = git(['status', '--porcelain', '-z', '--untracked-files=all', '--', `:(literal)${path}`]).stdout;
    return status !== '';
  });
}

// Restores to HEAD only what this run's fix rounds changed: the plan files, the Waiver File, and their Cards' Files.
function revertRounds({ file, planFile, mine }, { keepPlans = false } = {}) {
  const doc = mine.length > 0 ? new Doc(file) : null;
  const entries = mine.flatMap((c) => ticks(doc.field(c, 'Files')?.line ?? ''));
  const plans = mine.length > 0 ? [planFile, file] : [];
  // Matched before any restore, which can change what is a folder.
  const nested = nestedRepos();
  const ignoreCase = ignoresCase();
  const own = (path) => {
    if (isNested(path)) return false;
    if (plans.includes(path)) return !keepPlans;
    return (mine.length > 0 && path === WAIVER_FILE) || matchesFiles(path, entries, ignoreCase);
  };
  for (const path of changedEntries().filter(own)) {
    if (touchesNested(path, nested, ignoreCase)) {
      // Unstaged only: a worktree restore or removal would delete the repository.
      git(['reset', '-q', 'HEAD', '--', `:(literal)${path}`]);
    } else if (git(['cat-file', '-e', `HEAD:${path}`]).status === 0) {
      git(['restore', '--source=HEAD', '--staged', '--worktree', '--', `:(literal)${path}`]);
    } else {
      git(['rm', '-q', '-f', '--cached', '--ignore-unmatch', '--', `:(literal)${path}`]);
      if (!isRealDir(path)) rmSync(path, { force: true });
    }
  }
}

// True on an unusable lint setup: no fix Card can follow, so the rounds are reverted and the stop lines printed.
function stoppedByLint(ctx) {
  const lines = setupStop(process.cwd(), 'pull-work', ctx.slug);
  if (lines === null) return false;
  revertRounds(ctx);
  process.stdout.write(`${lines.join('\n')}\n`);
  return true;
}

// Commits the formatting of a new fix Card's suites. Returns the lines to print before its `Dispatch:`, or null when
// it stopped: the rounds are then reverted and the stop lines printed. A skipped formatting prints nothing.
function formatRound(ctx, id, files) {
  const { code, lines } = formatCard(process.cwd(), { slug: ctx.slug, id, files, command: 'pull-work' });
  if (code === 0) return lines.filter((line) => line.startsWith('Formatted: '));
  revertRounds(ctx);
  process.stdout.write(`${lines.join('\n')}\n`);
  return null;
}

// The old lint errors of a round's unit suites, as entry lines. Null when it stopped: the rounds are then reverted and
// the stop lines printed. Without a Lint Config the list is empty.
function oldFixesFor(ctx, unitSuites) {
  const outcome = oldLint(process.cwd(), unitSuites);
  if (outcome === null) return [];
  if (outcome.stopped !== undefined) {
    revertRounds(ctx);
    process.stdout.write(`${stopLines(outcome, 'pull-work', ctx.slug).join('\n')}\n`);
    return null;
  }
  return outcome.entries.map(entryLine);
}

function roundBase() {
  const dir = mkdtempSync(join(tmpdir(), 'mutation-round-'));
  const index = join(dir, 'index');
  try {
    const env = { ...process.env, GIT_INDEX_FILE: index };
    git(['read-tree', 'HEAD'], { env });
    // A nested repository with no commit makes `git add -A` fail.
    const nested = changedEntries().filter(isNested);
    git(['add', '-A', '--', '.', ...nested.map((p) => `:(exclude,literal)${p.slice(0, -1)}`)], { env });
    const res = git(['write-tree'], { env });
    return res.stdout.trim();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const cardIds = (text, pattern) =>
  text
    .split(/\r?\n/)
    .map((line) => pattern.exec(line))
    .filter((m) => m !== null)
    .map((m) => m[1]);

// Fix-round Card ids of a phase text.
const roundIds = (text, phase) =>
  cardIds(text, new RegExp(`^## (S\\d+) - Kill ${phase} mutation survivors, round \\d+\\s*$`));

function inProgressIds(planText) {
  return planText
    .split(/\r?\n/)
    .map((line) => /^\|\s*(S\d+)\s*\|.*\|\s*in progress\s*\|\s*$/s.exec(line))
    .filter((m) => m !== null)
    .map((m) => m[1]);
}

function readText(file, what) {
  if (!existsSync(file)) throw new Stop(2, [`${what} not found: ${file}`], 'stderr');
  return readFileSync(file, 'utf8');
}

// Fix-round Cards present in the working tree and absent from HEAD.
function thisRunIds(file, text, phase) {
  const head = git(['show', `HEAD:${file}`]);
  const headIds = new Set(head.status === 0 ? roundIds(head.stdout, phase) : []);
  return roundIds(text, phase).filter((id) => !headIds.has(id));
}

function gateValue(text, label) {
  const lines = text.split(/\r?\n/);
  const gate = lines.findIndex((line) => line.startsWith('- **Gate:**'));
  if (gate === -1) return null;
  for (const line of lines.slice(gate + 1)) {
    const match = new RegExp(`^\\s*- ${label}:\\s*(.*)$`, 's').exec(line);
    if (match) return match[1].trim();
  }
  return null;
}

// ---- the step's gate run ----

const factsFile = (slug, phase, name = 'facts.json') => join(recordFolder(slug, phase), name);

// The facts that mutation-run.mjs wrote for a gate run of the step, or null. Without a name: the last completed run.
function readFacts(slug, phase, name) {
  try {
    return JSON.parse(readFileSync(factsFile(slug, phase, name), 'utf8'));
  } catch {
    return null;
  }
}

const headSha = () => git(['rev-parse', 'HEAD']).stdout.trim();

// The number of lines of a file; a file that cannot be read never counts as changed on every line.
function lineCount(lines) {
  if (lines === null) return Infinity;
  return lines.at(-1) === '' ? lines.length - 1 : lines.length;
}

// The diff from `since` to HEAD of `paths` alone, so the output of other files cannot cut it off. It runs in batches
// that fit a command line, and not at all without a path: an empty pathspec would diff everything. A failed or cut-off
// diff stops.
function diffOf(since, paths) {
  if (paths.length === 0) return '';
  const args = [
    ...['--literal-pathspecs', '-c', 'core.quotepath=off'],
    ...['-c', 'diff.noprefix=false', '-c', 'diff.mnemonicPrefix=false'],
    // The flags override user config and attributes that would hide or reshape lines.
    ...[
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
      since,
      'HEAD',
      '--',
    ],
  ];
  const outputs = splitPaths(['git', ...args], paths).map((batch) => {
    const res = git([...args, ...batch]);
    if (res.status === 0 && !res.error) return res.stdout;
    const cause = res.error?.code ?? (res.stderr.trim().split(/\r?\n/)[0] || `exit ${res.status}`);
    throw new Stop(2, [`git diff failed: ${cause}`], 'stderr');
  });
  return outputs.join('');
}

// What the gate run of `facts` measured on the changed lines. `scoreFor(n)` is its score with n unproven survivors.
function measure({ since, result }) {
  const paths = new Set([...result.files, ...result.survivors.map((survivor) => survivor.file)]);
  const changed = changedLinesOf(diffOf(since, [...paths]));
  const onChanged = (survivor) => isChanged(changed, survivor.file, survivor.line);
  const linesOf = sourceLines(process.cwd());
  const survivorsOnChanged = result.survivors.filter(onChanged).length;
  const lineCounts = new Map(result.files.map((file) => [file, lineCount(linesOf(file))]));
  const scoreFor = (unproven) => scoreOf({ ...result, unproven, survivorsOnChanged, changed, lineCounts });
  return { onChanged, linesOf, scoreFor };
}

// The `Mutation waivers:` line, or null when the Waiver File holds no Waiver.
function waiverSummary(matched, added) {
  const { waivers = [] } = readWaivers(process.cwd());
  return waivers.length === 0 ? null : waiversLine(waivers.length, matched, added);
}

// The summary lines of a recorded step that ran the gate script.
function stepLines(ctx, mutation, equivalents = []) {
  const facts = readFacts(ctx.slug, ctx.phase);
  const added = equivalents.filter((e) => e.waiver !== null).length;
  return summaryLines(mutation, {
    log: facts?.result.log ?? null,
    waivers: waiverSummary(facts?.waived.length ?? 0, added),
    equivalents,
  });
}

// The lines of a step that already ended, built again from its record. Starts no gate script.
function recordedLines(ctx, mutation) {
  if (mutation.addon === null) return [skippedLine(gateValue(ctx.phaseText, 'mutation')?.replace(/`/g, '') ?? '')];
  const last = roundIds(ctx.phaseText, ctx.phase).at(-1);
  const roundRan = mutation.targets !== null && last !== undefined;
  return stepLines(ctx, mutation, roundRan ? cardEquivalents(new Doc(ctx.file), [last]) : []);
}

// One run of mutation-run.mjs for the step: { status, stdout, stderr, facts }.
function gateRun(slug, phase, name, since) {
  const facts = factsFile(slug, phase, name);
  mkdirSync(dirname(facts), { recursive: true });
  rmSync(facts, { force: true });
  const from = since === undefined ? [] : ['--since', since];
  const args = [join(HERE, 'mutation-run.mjs'), slug, phase, ...from, '--facts', facts];
  const res = spawnSync(process.execPath, args, { encoding: 'utf8' });
  return {
    status: res.status,
    stdout: res.stdout ?? '',
    stderr: res.stderr ?? '',
    facts: readFacts(slug, phase, name),
  };
}

// Records a step that ran no gate script and prints mutation-run.mjs's line.
function endSkipped(ctx, record, stdout) {
  const questions = record.mutation?.questions ?? [];
  const mutation = { head: headSha(), addon: null, ...(questions.length === 0 ? {} : { questions }) };
  writeRecord(ctx.slug, ctx.phase, endedRecord(record, mutation));
  process.stdout.write(stdout);
  return 0;
}

// The targets of the step's gate run and the record of the step so far.
function firstResult(record, facts) {
  const { onChanged, linesOf, scoreFor } = measure(facts);
  const { waivers = [] } = readWaivers(process.cwd());
  const targets = splitWaived(facts.result.survivors, waivers, linesOf).open.filter(onChanged);
  const mutation = {
    head: headSha(),
    addon: facts.addon,
    state: 'round',
    files: facts.result.files.length,
    killed: facts.result.counts.killed,
    score: scoreFor(targets.length),
    targets: targets.length === 0 ? null : targets.length,
    closed: targets.length === 0 ? null : 0,
    unproven: targets.map((s) => s.id),
    claims: [],
    questions: record.mutation?.questions ?? [],
  };
  return { targets, mutation };
}

function parseAgain(rest) {
  if (rest.length === 0) return false;
  if (rest.length === 1 && rest[0] === '--again') return true;
  throw usage();
}

function openStep(args) {
  const again = parseAgain(args.rest);
  const phaseText = readText(args.file, 'phase file');
  const planText = readText(args.planFile, 'plan');
  const ctx = { ...args, phaseText, planText, mine: thisRunIds(args.file, phaseText, args.phase) };

  const progress = inProgressIds(planText);
  const running = ctx.mine.find((id) => progress.includes(id));
  if (running) throw new Stop(2, [`mutation fix round already open: ${running}`], 'stderr');
  const record = readRecord(ctx.slug, ctx.phase);
  if (!again && record.mutation?.state === 'ended') {
    print(recordedLines(ctx, record.mutation));
    return 0;
  }
  return firstRun(ctx, record);
}

// The step's gate run: ends the step, or opens its one round.
function firstRun(ctx, record) {
  const run = gateRun(ctx.slug, ctx.phase);
  if (run.status === 1) {
    revertRounds(ctx);
    process.stdout.write(run.stdout);
    return 1;
  }
  if (run.status === 0 && run.facts === null) return endSkipped(ctx, record, run.stdout);
  if (![0, 2].includes(run.status) || run.facts === null) {
    process.stderr.write(run.stderr === '' ? `mutation-run.mjs failed with exit ${run.status}\n` : run.stderr);
    return 2;
  }

  const { targets, mutation } = firstResult(record, run.facts);
  if (targets.length === 0) {
    writeRecord(ctx.slug, ctx.phase, endedRecord(record, mutation));
    print(stepLines(ctx, mutation));
    return 0;
  }
  const code = openCard(ctx, run.facts, targets);
  if (code === 3) writeRecord(ctx.slug, ctx.phase, { ...record, mutation });
  return code;
}

// The Oracle paths of every Plan.
function allOracles() {
  return readdirSync(PLANS)
    .map((slug) => `${PLANS}/${slug}/plan.md`)
    .filter((file) => existsSync(file))
    .flatMap((file) => oracleEntries(readFileSync(file, 'utf8')));
}

// The round's unit suites by `roundSuites`, over the tracked files and each file that has the new suite's path.
function suitesOf(unitSuites, source, phase) {
  const options = { unitSuites, oracles: allOracles(), source, phase, ignoreCase: ignoresCase() };
  let tests = git(['ls-files', '-z']).stdout.split('\0').filter(Boolean);
  let suites = roundSuites({ ...options, tests });
  while (suites.create !== null && existsSync(suites.create)) {
    tests = [...tests, suites.create];
    suites = roundSuites({ ...options, tests });
  }
  return suites;
}

// Writes the round's Card and plan row. Returns 3, or 1 when a lint stop ended the run.
function openCard(ctx, facts, targets) {
  const { phase, file, planFile, phaseText, planText } = ctx;
  const suite = gateValue(phaseText, 'suite');
  const oracleLine = planText.split(/\r?\n/).find((l) => l.startsWith('- Oracle:'));
  const oracle = oracleLine ? oracleLine.slice('- Oracle:'.length).replace(/`/g, '').trim() : '';
  if (suite === null || firstTick(suite) === null) throw new Stop(2, [`no Gate suite line in ${file}`], 'stderr');

  const ids = cardIds(phaseText, /^## S(\d+)\b/).map(Number);
  const id = `S${String(Math.max(0, ...ids) + 1).padStart(2, '0')}`;
  const { unitSuites } = facts.result;
  if (stoppedByLint(ctx)) return 1;
  const suites = suitesOf(unitSuites, targets[0].file, phase);
  const formatted = formatRound(ctx, id, suites.edit);
  if (formatted === null) return 1;
  const fixes = suites.edit.length === 0 ? [] : oldFixesFor(ctx, suites.edit);
  if (fixes === null) return 1;

  const card = buildCard({
    phase,
    id,
    base: roundBase(),
    targetLines: survivorTargetLines(targets),
    noCoverage: noCoverageLines(targets),
    waived: facts.waived.length,
    unitSuites,
    suites,
    phaseText,
    oracle,
    oldFixes: fixes,
  });

  const eol = phaseText.includes('\r\n') ? '\r\n' : '\n';
  writeFileSync(file, `${phaseText.replace(/\s+$/, '')}${eol}${eol}${card.join(eol)}${eol}`);
  addPlanRow(planFile, planText, phase, id);

  print([...formatted, `Dispatch: ${id}`]);
  return 3;
}

// The first backticked value of a suite line, or null.
function firstTick(suite) {
  return codeSpans(suite)[0]?.trim() ?? null;
}

const UNQUOTABLE = /^cannot quote .+ for both POSIX sh and PowerShell$/;

function isDir(path) {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

// A real folder, not a symlink to one: lstat does not follow links. A missing path is not a folder.
function isRealDir(path) {
  try {
    return lstatSync(path).isDirectory();
  } catch {
    return false;
  }
}

// The runner of the phase's suite line, or a stop.
function runnerOf(phaseText) {
  const { suite, run } = headerLines(phaseText);
  const runner = pickRunner({ suite, run, exists: existsSync });
  if (runner.stop !== undefined) throw new Stop(1, [`done-when: no usable runner - ${runner.stop}`]);
  return runner;
}

function buildCard(round) {
  const { phase, id, base, targetLines, noCoverage, waived, unitSuites, suites, phaseText, oracle, oldFixes } = round;
  const { edit, create } = suites;
  const runner = runnerOf(phaseText);
  let done;
  try {
    done = scopeRunner(runner, create === null ? unitSuites : [...unitSuites, create], { isDir });
  } catch (error) {
    if (error instanceof Error && UNQUOTABLE.test(error.message))
      throw new Stop(1, [`Mutation stopped: ${error.message}`]);
    throw error;
  }
  return [
    `## ${id} - Kill ${phase} mutation survivors, round 1`,
    '',
    '- **Kind:** fix',
    `- **Goal:** Each target survivor is killed by a unit-suite assertion or claimed equivalent with a one-line reason, and each critique line is resolved.${noCoverage.length === 0 ? '' : ' A unit-suite assertion covers each line range under No coverage.'}`,
    '- **Depends on:** none',
    '- **Tier:** senior - mutation fix round',
    '- **Review:** none',
    '- **Restores:** mutation - round 1 of 1',
    `- **Round base:** \`${base}\``,
    ...(targetLines.length === 0 ? ['- **Targets:** none'] : ['- **Targets:**', ...targetLines]),
    ...(noCoverage.length === 0 ? [] : ['- **No coverage:**', ...noCoverage]),
    ...(waived >= 1 ? [`- **Waived:** ${waived}`] : []),
    '- **Critique:** none',
    ...(oldFixes.length === 0 ? [] : ['- **Old lint fixes:**', ...oldFixes.map((f) => `  - ${f}`)]),
    '- **Confirmed equivalents:** none',
    `- **Files:** ${create === null ? edit.map((e) => `edit ${codeSpan(e)}`).join('; ') : `create ${codeSpan(create)}`}`,
    '- **Patterns:** none',
    '- **Decisions:** add or change assertions only in paths matching Files; assert behavior the spec requires, never incidental formatting, ordering, or timing; to claim a target equivalent instead of killing it, end the report with one line per claim: Equivalent: <id> - <reason>; in a Targets line the code after -> replaces the original code' +
      (oldFixes.length === 0 ? '' : '; fix each line under Old lint fixes without changing what an assertion checks') +
      (create === null
        ? ''
        : `; create ${codeSpan(create)} only for a new case; with claims only, create no suite and leave its path out of the Done when`),
    `- **Do not:** edit production code, \`${oracle}\`, a tool config, or \`mutation.workflow.json\`; run the mutation gate or any mutation tool; /pull-work reruns it; commit`,
    `- **Done when:** ${codeSpan(done)} exits 0`,
    '- **Stop and report if:** a file outside Files must change; same failure after 3 attempts',
  ];
}

function addPlanRow(planFile, planText, phase, id) {
  const planEol = planText.includes('\r\n') ? '\r\n' : '\n';
  const lines = planText.split(/\r?\n/);
  const heading = lines.findIndex((l) => new RegExp(`^## ${phase} slices\\s*$`).test(l));
  if (heading === -1) throw new Stop(2, [`no ${phase} slices table in ${planFile}`], 'stderr');
  let last = -1;
  for (let i = heading + 1; i < lines.length; i += 1) {
    if (/^## /.test(lines[i])) break;
    if (/^\|/.test(lines[i])) last = i;
  }
  if (last === -1) throw new Stop(2, [`no ${phase} slices table in ${planFile}`], 'stderr');
  lines.splice(last + 1, 0, `| ${id} | Kill ${phase} mutation survivors, round 1 | in progress |`);
  writeFileSync(planFile, lines.join(planEol));
}

// ---- Card files ----

const ticks = (text) => codeSpans(text);

function matchesFiles(path, entries, ignoreCase) {
  const target = foldPath(path, ignoreCase);
  return entries.some((entry) => {
    if (/[*?]/.test(entry)) return globRegex(foldPath(entry, ignoreCase)).test(target);
    if (!entry.endsWith('/') && !isDir(entry)) return target === foldPath(entry, ignoreCase);
    const folder = foldPath(entry.replace(/\/+$/, ''), ignoreCase);
    return target === folder || target.startsWith(`${folder}/`);
  });
}

class Doc {
  constructor(file) {
    this.file = file;
    const text = readFileSync(file, 'utf8');
    this.eol = text.includes('\r\n') ? '\r\n' : '\n';
    this.lines = text.split(/\r?\n/);
  }

  range(id) {
    const start = this.lines.findIndex((l) => l.startsWith(`## ${id} - `));
    let end = this.lines.length;
    for (let i = start + 1; i < this.lines.length; i += 1) {
      if (/^## /.test(this.lines[i])) {
        end = i;
        break;
      }
    }
    return [start, end];
  }

  // { line, subs } of a card field, or null.
  field(id, label) {
    const [start, end] = this.range(id);
    for (let i = start + 1; i < end; i += 1) {
      if (this.lines[i].startsWith(`- **${label}:**`)) {
        const subs = [];
        let j = i + 1;
        while (j < end && /^\s+- /.test(this.lines[j])) {
          subs.push(this.lines[j]);
          j += 1;
        }
        return { index: i, line: this.lines[i], subs, next: j };
      }
    }
    return null;
  }

  ids(id, label) {
    const f = this.field(id, label);
    if (f === null) return [];
    return [...ticks(f.line), ...f.subs.map((s) => ticks(s)[0]).filter((t) => t !== undefined)];
  }

  insertAfterField(id, label, newLines) {
    const f = this.field(id, label);
    this.lines.splice(f.next, 0, ...newLines);
  }

  appendToCard(id, newLines) {
    const [start, end] = this.range(id);
    let last = end - 1;
    while (last > start && this.lines[last].trim() === '') last -= 1;
    this.lines.splice(last + 1, 0, ...newLines);
  }

  save() {
    writeFileSync(this.file, this.lines.join(this.eol));
  }
}

function openRound(ctx) {
  const progress = inProgressIds(ctx.planText);
  const id = [...ctx.mine].reverse().find((c) => progress.includes(c));
  if (id === undefined) throw new Stop(2, ['no open mutation fix round'], 'stderr');
  return id;
}

function setRowCompleted(planFile, id) {
  const text = readFileSync(planFile, 'utf8');
  const out = text
    .split(/(\r?\n)/)
    .map((l) =>
      new RegExp(`^\\|\\s*${id}\\s*\\|`).test(l) ? l.replace(/\|\s*in progress\s*\|\s*$/, '| completed |') : l,
    )
    .join('');
  writeFileSync(planFile, out);
}

function restoreTo(base, paths) {
  const nested = nestedRepos();
  const ignoreCase = ignoresCase();
  for (const path of paths) {
    if (touchesNested(path, nested, ignoreCase)) continue;
    if (git(['cat-file', '-e', `${base}:${path}`]).status === 0) {
      git(['restore', `--source=${base}`, '--worktree', '--', `:(literal)${path}`]);
    } else if (!isRealDir(path)) {
      rmSync(path, { force: true });
    }
  }
}

// The Waiver drafts sub-bullets for the accepted claims: one per distinct key, over every rerun survivor with it.
function draftLines(accepted, survivors, linesOf) {
  const keyed = survivors
    .map((survivor) => ({ survivor, waiver: survivorWaiver(survivor, linesOf(survivor.file)) }))
    .filter((entry) => entry.waiver !== null)
    .map((entry) => ({ ...entry, key: waiverKey(entry.waiver) }));
  const drafts = new Map();
  for (const [cid] of accepted) {
    const claimed = keyed.find((entry) => entry.survivor.id === cid);
    if (claimed === undefined || drafts.has(claimed.key)) continue;
    const same = keyed.filter((entry) => entry.key === claimed.key);
    const occurrences = [...new Set(same.map((entry) => entry.waiver.occurrences[0]))].sort((a, b) => a - b);
    const json = JSON.stringify({ ...claimed.waiver, occurrences })
      .replace(/\u2028/g, '\\u2028')
      .replace(/\u2029/g, '\\u2029');
    const ids = same
      .filter((entry) => entry.survivor.status !== 'no-coverage')
      .map((entry) => codeSpan(entry.survivor.id));
    drafts.set(claimed.key, `  - ${codeSpan(cid)} - ${codeSpan(json)} - ${same.length} survivors: ${ids.join(', ')}`);
  }
  return [...drafts.values()];
}

// { ids, waiver, survivors } of every Waiver draft across the Cards `cards`, in Card order.
function runDrafts(doc, cards) {
  return cards.flatMap((c) =>
    (doc.field(c, 'Waiver drafts')?.subs ?? []).map((line) => {
      const [, json, ...covered] = ticks(line);
      // The count is the last match: the draft's source text may hold the same words.
      const count = [...line.matchAll(/ - (\d+) survivors: /g)].at(-1)[1];
      return { ids: covered, waiver: JSON.parse(json), survivors: Number(count) };
    }),
  );
}

// ---- the open round: check, fail, verdict ----

// The open round: its Card, the Card's Round base, and the step's record.
function loadRound(args) {
  const phaseText = readText(args.file, 'phase file');
  const planText = readText(args.planFile, 'plan');
  const ctx = { ...args, planText, mine: thisRunIds(args.file, phaseText, args.phase) };
  const id = openRound(ctx);
  const doc = new Doc(args.file);
  const baseField = doc.field(id, 'Round base');
  const base = baseField ? ticks(baseField.line)[0] : undefined;
  if (base === undefined) throw new Stop(2, [`no Round base on ${id}`], 'stderr');
  return { ...ctx, id, doc, base, record: readRecord(args.slug, args.phase) };
}

// The paths that differ from the Round base, without the plan's own folder.
function roundChanges({ slug, base }) {
  const diff = git(['diff', '--name-only', '--no-renames', '-z', base, roundBase()]).stdout.split('\0').filter(Boolean);
  const own = `${PLANS}/${slug}/`;
  return withoutCommittedQueue(diff.filter((p) => !p.startsWith(own)).sort());
}

// The recorded step of the open round, or null when the record was lost.
const openMutation = (record) => (record.mutation?.state === 'round' ? record.mutation : null);

const commitLine = (ctx, type, text) => `Commit: ${type}(${ctx.slug}): ${text}`;

const recordCommit = (ctx) => commitLine(ctx, 'docs', `record ${ctx.phase} mutation round`);

// Records the end of the open round, or its wait for `settle` when `changes` says so, and returns the step's summary
// lines; [] when the record was lost.
function endRound(ctx, changes = {}, equivalents = []) {
  const open = openMutation(ctx.record);
  if (open === null) return [];
  const mutation = { ...open, state: 'ended', claims: [], ...changes, head: headSha() };
  writeRecord(ctx.slug, ctx.phase, { ...endedRecord(ctx.record, mutation), mutation });
  return stepLines(ctx, mutation, equivalents);
}

// Ends the open round with no result: reverts `changed` to the Round base and counts every target as unproven.
function roundOver(ctx, reason, changed) {
  restoreTo(ctx.base, changed);
  ctx.doc.appendToCard(ctx.id, [`- **Outcome:** round over - ${reason}`]);
  ctx.doc.save();
  setRowCompleted(ctx.planFile, ctx.id);
  print([`Mutation round over: ${reason}`, ...endRound(ctx), recordCommit(ctx)]);
  return 0;
}

function parseClaims(rest) {
  const claims = [];
  for (let i = 0; i < rest.length; i += 2) {
    const eq = rest[i] === '--claim' && rest[i + 1] !== undefined ? rest[i + 1].indexOf('=') : -1;
    if (eq <= 0) throw usage();
    claims.push([rest[i + 1].slice(0, eq), rest[i + 1].slice(eq + 1)]);
  }
  return claims;
}

// The claims about a target of the Card; each other one is named on stderr and ignored.
function acceptedClaims({ doc, id }, claims) {
  const targets = new Set(doc.ids(id, 'Targets'));
  for (const [cid] of claims) {
    if (!targets.has(cid)) process.stderr.write(`claim ignored: ${cid} is not under Targets of ${id}\n`);
  }
  return claims.filter(([cid]) => targets.has(cid));
}

// Writes the Claims and their Waiver drafts, over the targets of the step's gate run, to the Card.
function writeClaims(ctx, accepted) {
  const open = new Set(openMutation(ctx.record)?.unproven ?? []);
  const facts = readFacts(ctx.slug, ctx.phase);
  const targets = (facts?.result.survivors ?? []).filter((s) => open.has(s.id));
  const drafts = draftLines(accepted, targets, sourceLines(process.cwd()));
  ctx.doc.insertAfterField(ctx.id, 'Confirmed equivalents', [
    '- **Claims:**',
    ...accepted.map(([cid, reason]) => `  - \`${cid}\` - ${reason}`),
    ...(drafts.length === 0 ? [] : ['- **Waiver drafts:**', ...drafts]),
  ]);
}

// The first changed path that the round may not change, or undefined.
function strayPath(ctx, changed) {
  const entries = ticks(ctx.doc.field(ctx.id, 'Files')?.line ?? '');
  const oracles = allOracles();
  const ignoreCase = ignoresCase();
  return changed.find(
    (p) =>
      p === 'mutation.workflow.json' ||
      p === WAIVER_FILE ||
      underOracle(p, oracles, ignoreCase) ||
      !matchesFiles(p, entries, ignoreCase),
  );
}

function check(args) {
  const claims = parseClaims(args.rest);
  const ctx = loadRound(args);
  const changed = roundChanges(ctx);
  const stray = strayPath(ctx, changed);
  if (stray !== undefined) return roundOver(ctx, `changed ${stray} outside unitSuites`, changed);

  const accepted = acceptedClaims(ctx, claims);
  if (changed.length === 0 && accepted.length === 0) return roundOver(ctx, 'no test change and no claim', changed);
  if (accepted.length > 0) writeClaims(ctx, accepted);
  ctx.doc.save();
  print([`Review: ${ctx.id}`]);
  return 4;
}

function fail(args) {
  const { rest } = args;
  if (rest.length !== 2 || rest[0] !== '--reason' || rest[1].trim() === '') throw usage();
  const ctx = loadRound(args);
  return roundOver(ctx, oneLine(rest[1]), roundChanges(ctx));
}

// The equivalents confirmed across the Cards `ids`, one per Waiver key.
function cardEquivalents(doc, ids) {
  const out = [];
  for (const c of ids) {
    for (const s of doc.field(c, 'Confirmed equivalents')?.subs ?? []) {
      const m = /^\s+- `([^`]+)`(?: - (.*))?$/s.exec(s);
      if (m) out.push([m[1], m[2] ?? '']);
    }
  }
  return groupEquivalents(out, runDrafts(doc, ids));
}

// Writes the persistable equivalents into the Waiver File.
function persistWaivers(ctx, equivalents) {
  const root = process.cwd();
  for (const e of equivalents) {
    if (e.waiver === null) process.stderr.write(`not persisted: ${e.id} has no source line\n`);
  }
  const added = equivalents
    .filter((e) => e.waiver !== null)
    .map((e) => ({ ...e.waiver, reason: e.reason, approvedBy: 'mutation-reviewer' }));
  const read = readWaivers(root);
  // Never overwrite a Waiver File that cannot be merged.
  if (read.breach !== undefined) {
    revertRounds(ctx);
    throw new Stop(1, [
      `${MALFORMED_PREFIX}${read.breach}`,
      `Continue: repair ${WAIVER_FILE} by hand or restore it from git, then rerun /pull-work ${ctx.slug}.`,
    ]);
  }
  if (added.length > 0) writeWaivers(root, mergeWaivers(read.waivers, added, sourceLines(root)));
}

function readVerdict(rest) {
  const options = parseVerdict(rest);
  if (options.problem === undefined) return options;
  throw options.problem === null ? usage() : new Stop(2, [options.problem], 'stderr');
}

function checkClaimIds({ doc, id }, { confirmed, rejected }) {
  const claims = new Set(doc.ids(id, 'Claims'));
  const ids = [...confirmed.map(([cid]) => cid), ...rejected.map((claim) => claim.id)];
  const unknown = ids.find((cid) => !claims.has(cid));
  if (unknown !== undefined) throw new Stop(2, [`${unknown} is no claim of ${id}`], 'stderr');
}

function writeConfirmed({ doc, id }, confirmed) {
  const field = doc.field(id, 'Confirmed equivalents');
  if (confirmed.length === 0 || field === null) return;
  doc.lines[field.index] = '- **Confirmed equivalents:**';
  doc.lines.splice(field.next, 0, ...confirmed.map(([cid, reason]) => `  - \`${cid}\` - ${reason}`));
}

function writeTakenBack({ doc, id }, tookBack) {
  if (tookBack.length === 0) return;
  doc.insertAfterField(id, 'Confirmed equivalents', ['- **Taken back:**', ...tookBack.map((t) => `  - ${t}`)]);
}

// The paths of `paths` that the Card's Files hold.
function inCardFiles(ctx, paths) {
  const entries = ticks(ctx.doc.field(ctx.id, 'Files')?.line ?? '');
  const ignoreCase = ignoresCase();
  return paths.filter((path) => !isNested(path) && matchesFiles(path, entries, ignoreCase));
}

// The commands of the Card's `Done when`, without a suite that the Card creates and that does not exist.
function doneWhenCommands(ctx) {
  const phaseText = readFileSync(ctx.file, 'utf8');
  const doneWhen = cardDoneWhen(phaseText, ctx.id);
  const commands = typeof doneWhen === 'string' ? materialize(doneWhen, null) : [];
  if (commands.length === 0) throw new Stop(2, [`no Done when on ${ctx.id}`], 'stderr');
  const { created } = parseCards(phaseText).find((card) => card.id === ctx.id);
  const missing = created.filter((path) => !existsSync(path));
  if (missing.length === 0) return commands;
  const empty = scopeRunner(runnerOf(phaseText), [], { isDir });
  return missing.reduce((left, path) => withoutSuite(left, path, empty), commands);
}

// Runs each command of the Card's `Done when` once, up to the first that fails; its output goes to stderr.
function doneWhenPasses(ctx) {
  const commands = doneWhenCommands(ctx);
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const options = { shell: true, env, stdio: ['ignore', 2, 2] };
  return commands.every((command) => spawnSync(startedLine(command), options).status === 0);
}

const RERUN_FACTS = 'rerun-facts.json';

// The one rerun of the gate script. A completed run returns { facts }, which becomes the step's last run only when
// promoteRerun runs; a failed one returns { failed: <line> }. A contract breach reverts the round and stops.
function rerunGate(ctx) {
  const run = gateRun(ctx.slug, ctx.phase, RERUN_FACTS);
  if ([0, 2].includes(run.status) && run.facts !== null) {
    return { facts: run.facts };
  }
  if (run.status !== 1) {
    const text = run.stderr === '' ? `mutation-run.mjs failed with exit ${run.status}` : run.stderr.trimEnd();
    throw new Stop(2, [text], 'stderr');
  }
  if (isBreach(stoppedLines(run.stdout))) {
    revertRounds(ctx);
    throw new Stop(1, [run.stdout.trimEnd()]);
  }
  return { failed: rerunFailedLine(run.stdout) };
}

// Makes the rerun's facts the step's last run. Called only after the round's changes are computed, so a stop before
// that keeps the facts of the step's first run.
function promoteRerun(ctx) {
  renameSync(factsFile(ctx.slug, ctx.phase, RERUN_FACTS), factsFile(ctx.slug, ctx.phase));
}

// Checks a take-back and reruns the gate script when a test change is left. Returns { facts, note, rerun }: the facts
// of the last completed gate run, the line that says why the round's tests were reverted, or null, and whether those
// facts come from a rerun that promoteRerun must keep.
function judgeTests(ctx, tookBack) {
  const first = readFacts(ctx.slug, ctx.phase);
  const tests = inCardFiles(ctx, roundChanges(ctx));
  const reverted = (note) => {
    restoreTo(ctx.base, tests);
    return { facts: first, note, rerun: false };
  };
  if (tookBack.length > 0 && !doneWhenPasses(ctx)) {
    return reverted("Mutation round: Done when failed - the round's tests were reverted");
  }
  if (tests.length === 0) return { facts: first, note: null, rerun: false };
  const rerun = rerunGate(ctx);
  return rerun.failed === undefined ? { facts: rerun.facts, note: null, rerun: true } : reverted(rerun.failed);
}

// The targets of the round as { id, key, file, line }, from the step's first gate run.
function roundTargets(ids, first) {
  const survivors = new Map((first?.result.survivors ?? []).map((s) => [s.id, s]));
  const linesOf = sourceLines(process.cwd());
  return ids.map((id) => {
    const survivor = survivors.get(id);
    const waiver = survivor === undefined ? null : survivorWaiver(survivor, linesOf(survivor.file));
    const key = waiver === null ? null : waiverKey(waiver);
    return { id, key, file: survivor?.file, line: survivor?.line };
  });
}

// The record's fields after the verdict: what the last completed gate run `last` leaves unproven among `targets`.
function verdictResult(open, { targets, last, equivalents, claims }) {
  const unproven = unprovenTargets(targets, {
    reported: new Set(last?.result.survivors.map((s) => s.id) ?? open.unproven),
    confirmed: new Set(equivalents.map((e) => e.id)),
    keys: new Set(equivalents.filter((e) => e.waiver !== null).map((e) => waiverKey(e.waiver))),
  });
  const measured =
    last === null
      ? {}
      : {
          files: last.result.files.length,
          killed: last.result.counts.killed,
          score: measure(last).scoreFor(unproven.length),
        };
  const state = claims.length === 0 ? 'ended' : 'settle';
  return { ...measured, unproven, closed: open.targets - unproven.length, state, claims };
}

function verdict(args) {
  const { confirmed, rejected, tookBack } = readVerdict(args.rest);
  const ctx = loadRound(args);
  checkClaimIds(ctx, { confirmed, rejected });
  if (tookBack.length === 0 && ctx.doc.field(ctx.id, 'Claims') === null && roundChanges(ctx).length === 0) {
    throw new Stop(2, [`round ${ctx.id} is not awaiting review`], 'stderr');
  }
  const open = openMutation(ctx.record);
  // Read before the rerun replaces the facts of the step's first run.
  const targets = roundTargets(open?.unproven ?? [], readFacts(ctx.slug, ctx.phase));
  const { facts, note, rerun } = judgeTests(ctx, tookBack);

  writeConfirmed(ctx, confirmed);
  writeTakenBack(ctx, tookBack);
  const equivalents = cardEquivalents(ctx.doc, [ctx.id]);
  const claims = claimsToSettle(rejected, targets);
  const changes = open === null ? {} : verdictResult(open, { targets, last: facts, equivalents, claims });
  if (rerun) promoteRerun(ctx);
  persistWaivers(ctx, equivalents);
  ctx.doc.save();
  setRowCompleted(ctx.planFile, ctx.id);

  const commit =
    inCardFiles(ctx, changedEntries()).length === 0
      ? recordCommit(ctx)
      : commitLine(ctx, 'test', `kill ${ctx.phase} mutation survivors`);
  print([
    ...(note === null ? [] : [note]),
    ...endRound(ctx, changes, equivalents),
    ...rejected.map(settleLine),
    commit,
  ]);
  return changes.state === 'settle' ? 5 : 0;
}

// Records the result of each rejected claim and ends the step. A claim with no result stays unproven.
function settle(args) {
  const parsed = parseSettle(args.rest);
  if (parsed.problem !== undefined) throw parsed.problem === null ? usage() : new Stop(2, [parsed.problem], 'stderr');
  const record = readRecord(args.slug, args.phase);
  const open = record.mutation;
  if (open?.state !== 'settle') throw new Stop(2, [`no rejected claims to settle in ${args.phase}`], 'stderr');
  const claims = open.claims ?? [];
  const unknown = parsed.results.find(({ id }) => !claims.some((claim) => claim.id === id));
  if (unknown !== undefined) throw new Stop(2, [`${unknown.id} is no rejected claim of ${args.phase}`], 'stderr');

  const outcome = applySettle(open, claims, parsed.results);
  const facts = readFacts(args.slug, args.phase);
  const unproven = outcome.unproven;
  const mutation = {
    ...open,
    unproven,
    questions: outcome.questions,
    closed: open.targets - unproven.length,
    score: facts === null ? open.score : measure(facts).scoreFor(unproven.length),
  };
  writeRecord(args.slug, args.phase, endedRecord(record, mutation));
  const dropped = outcome.dropped.map(({ id, reason }) => `Claim dropped: ${id} - ${reason}`);
  const last = roundIds(readText(args.file, 'phase file'), args.phase).at(-1);
  const equivalents = last === undefined ? [] : cardEquivalents(new Doc(args.file), [last]);
  print([...dropped, ...stepLines({ slug: args.slug, phase: args.phase }, mutation, equivalents)]);
  return 0;
}

// ---- the run after a Late Fix ----

const LATE_FACTS = 'late-facts.json';

// The survivors of a `Late Fix` run that no Waiver covers and that lie on a line changed since its start.
function lateSurvivors(facts) {
  const { onChanged, linesOf } = measure(facts);
  const { waivers = [] } = readWaivers(process.cwd());
  return splitWaived(facts.result.survivors, waivers, linesOf)
    .open.filter(onChanged)
    .map((survivor) => survivor.id);
}

// What the gate run over the changes since `since` adds to the record's `late` entry. A run that did not complete
// leaves the Cards `cards` not measured; a contract breach stops.
function measureLate(ctx, entry, { since, cards }) {
  const run = gateRun(ctx.slug, ctx.phase, LATE_FACTS, since);
  if (run.status === 0 && run.facts === null) return {};
  if ([0, 2].includes(run.status) && run.facts !== null) {
    return { survivors: [...new Set([...entry.survivors, ...lateSurvivors(run.facts)])] };
  }
  if (run.status !== 1) {
    const text = run.stderr === '' ? `mutation-run.mjs failed with exit ${run.status}` : run.stderr.trimEnd();
    throw new Stop(2, [text], 'stderr');
  }
  const stopped = stoppedLines(run.stdout);
  if (isBreach(stopped)) throw new Stop(1, [run.stdout.trimEnd()]);
  const cause = stopped[0]?.replace(/^Mutation stopped: /, '') ?? 'no result';
  print([`Mutation of Late Fix ${cards.join(', ')} failed: ${cause}`]);
  return { notMeasured: [...new Set([...entry.notMeasured, ...cards])] };
}

// Measures the `Late Fix` commits made since the last such run, or since the full run.
function late(args) {
  if (args.rest.length > 0) throw usage();
  const planText = readText(args.planFile, 'plan');
  const record = readRecord(args.slug, args.phase);
  const entry = lateEntry(record);
  const from = entry.measured ?? record.suite?.head;
  const found = from ? lateSince(args.slug, args.phase, from) : null;
  if (found === null) throw new Stop(2, ['no full run to measure Late Fixes from'], 'stderr');
  const head = headSha();
  const small = /^- Lane:\s*small\b/m.test(planText);
  const changes =
    small || found.commits.length === 0
      ? {}
      : measureLate(args, entry, {
          since: found.commits[0].parents[0],
          cards: [...new Set(found.commits.map(({ card }) => card.id))],
        });
  writeRecord(args.slug, args.phase, { ...record, late: { ...entry, ...changes, measured: head } });
  return 0;
}

const VERBS = { open: openStep, check, fail, verdict, settle, late };

try {
  const { verb, slug, phase, number, rest } = parseArgs(process.argv.slice(2));
  const file = `${PLANS}/${slug}/phase-${number}.md`;
  const planFile = `${PLANS}/${slug}/plan.md`;
  process.exitCode = VERBS[verb]({ slug, phase, file, planFile, rest });
} catch (err) {
  if (!(err instanceof Stop)) throw err;
  const out = err.stream === 'stderr' ? process.stderr : process.stdout;
  out.write(`${err.lines.join('\n')}\n`);
  process.exitCode = err.code;
}
