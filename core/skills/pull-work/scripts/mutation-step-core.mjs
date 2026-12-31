// Every decision of `mutation-round.mjs`: the six verbs of the Gate's mutation step, their stops and texts, and the
// Card of the mutation fix round. No file, Git, or process access: the repository is read and changed only through the
// `port` object that the caller passes.
// Files: read(path) -> text or null; write(path, text); exists(path); isDir(path), which follows a link;
// planFiles() -> the existing plan.md paths; sourceLines() -> a new caching linesOf(file);
// waivers() -> { waivers } or { breach }; writeWaivers(waivers).
// Git, reading: head(); ignoresCase(); readAtHead(path) -> text or null; trackedFiles(); changedPaths(), a nested
// repository ending in `/`; isChanged(path); isRepository(path); snapshot() -> a tree; changedSince(tree);
// diff(since, paths) -> { text } or { failed }.
// Git, writing: unstage(path); resetPath(path), to HEAD in the index and the working tree; restorePath(tree, path),
// in the working tree alone. Optional: resetPaths(paths) and restorePaths(tree, paths) do the same for many paths at
// once and return those that they did not restore, which then go to resetPath or restorePath one by one.
// Record and programs: readRecord(slug, phase); writeRecord(slug, phase, record); readFacts(slug, phase, name);
// promoteFacts(slug, phase, name); runGate(slug, phase, { name, since }) -> { status, stdout, stderr, facts };
// runCommand(command) -> its exit status; lateCommits(slug, phase, from); lintStop(slug) -> lines or null;
// formatSuites({ slug, id, files }) -> { code, lines }; oldLintErrors(paths, slug) -> { entries } or { stop }.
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
import { entryLine } from './old-lint-core.mjs';
import {
  WAIVER_FILE,
  mergeWaivers,
  splitWaived,
  survivorWaiver,
  waiverKey,
  waiversLine,
} from './mutation-result-core.mjs';
import {
  claimsToSettle,
  groupEquivalents,
  noCoverageLines,
  targetLines as survivorTargetLines,
  unprovenTargets,
} from './mutation-targets-core.mjs';
import { lateEntry } from './late-fix-core.mjs';

const USAGE = 'usage: node mutation-round.mjs <open|check|fail|verdict|settle|late> <slug> <PNN> [options]';
const PLANS = '.workflow/plans';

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

const print = ({ out }, lines) => {
  out.stdout += `${lines.join('\n')}\n`;
};

// A changed path ending in `/` is a nested repository or worktree folder.
const isNested = (path) => path.endsWith('/');

// The changed paths that are nested repositories; a staged one has no `/`. Read before a revert touches any path.
const nestedRepos = (port) => port.changedPaths().filter((path) => isNested(path) || port.isRepository(path));

// The changed paths without the Feature Queue when its change is committed: another session commits it, so it is not a stray.
function withoutCommittedQueue(port, changed) {
  const ignoreCase = port.ignoresCase();
  return changed.filter((path) => !isQueueFile(path, ignoreCase) || port.isChanged(path));
}

// Restores to HEAD only what this run's fix rounds changed: the plan files, the Waiver File, and their Cards' Files.
function revertRounds(ctx, { keepPlans = false } = {}) {
  const { port, file, planFile, mine } = ctx;
  const doc = mine.length > 0 ? new Doc(port, file) : null;
  const entries = mine.flatMap((c) => ticks(doc.field(c, 'Files')?.line ?? ''));
  const plans = mine.length > 0 ? [planFile, file] : [];
  // Matched before any restore, which can change what is a folder.
  const nested = nestedRepos(port);
  const ignoreCase = port.ignoresCase();
  const own = (path) => {
    if (isNested(path)) return false;
    if (plans.includes(path)) return !keepPlans;
    return (mine.length > 0 && path === WAIVER_FILE) || matchesFiles(port, path, entries, ignoreCase);
  };
  const others = [];
  for (const path of port.changedPaths().filter(own)) {
    // Unstaged only: a worktree restore or removal would delete the repository.
    if (touchesNested(path, nested, ignoreCase)) port.unstage(path);
    else others.push(path);
  }
  for (const path of port.resetPaths?.(others) ?? others) port.resetPath(path);
}

// True on an unusable lint setup: no fix Card can follow, so the rounds are reverted and the stop lines printed.
function stoppedByLint(ctx) {
  const lines = ctx.port.lintStop(ctx.slug);
  if (lines === null) return false;
  revertRounds(ctx);
  print(ctx, lines);
  return true;
}

// Commits the formatting of a new fix Card's suites. Returns the lines to print before its `Dispatch:`, or null when
// it stopped: the rounds are then reverted and the stop lines printed. A skipped formatting prints nothing.
function formatRound(ctx, id, files) {
  const { code, lines } = ctx.port.formatSuites({ slug: ctx.slug, id, files });
  if (code === 0) return lines.filter((line) => line.startsWith('Formatted: '));
  revertRounds(ctx);
  print(ctx, lines);
  return null;
}

// The old lint errors of a round's unit suites, as entry lines. Null when it stopped: the rounds are then reverted and
// the stop lines printed. Without a Lint Config the list is empty.
function oldFixesFor(ctx, unitSuites) {
  const outcome = ctx.port.oldLintErrors(unitSuites, ctx.slug);
  if (outcome.stop !== undefined) {
    revertRounds(ctx);
    print(ctx, outcome.stop);
    return null;
  }
  return outcome.entries.map(entryLine);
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

function readText(port, file, what) {
  const text = port.read(file);
  if (text === null) throw new Stop(2, [`${what} not found: ${file}`], 'stderr');
  return text;
}

// Fix-round Cards present in the working tree and absent from HEAD.
function thisRunIds(port, file, text, phase) {
  const head = port.readAtHead(file);
  const headIds = new Set(head === null ? [] : roundIds(head, phase));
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

// The number of lines of a file; a file that cannot be read never counts as changed on every line.
function lineCount(lines) {
  if (lines === null) return Infinity;
  return lines.at(-1) === '' ? lines.length - 1 : lines.length;
}

// The diff from `since` to HEAD of `paths` alone, so the output of other files cannot cut it off. No path means no
// diff: an empty pathspec would diff everything. A failed or cut-off diff stops.
function diffOf(port, since, paths) {
  if (paths.length === 0) return '';
  const { text, failed } = port.diff(since, paths);
  if (failed !== undefined) throw new Stop(2, [`git diff failed: ${failed}`], 'stderr');
  return text;
}

// What the gate run of `facts` measured on the changed lines. `scoreFor(n)` is its score with n unproven survivors.
function measure(port, { since, result }) {
  const paths = new Set([...result.files, ...result.survivors.map((survivor) => survivor.file)]);
  const changed = changedLinesOf(diffOf(port, since, [...paths]));
  const onChanged = (survivor) => isChanged(changed, survivor.file, survivor.line);
  const linesOf = port.sourceLines();
  const survivorsOnChanged = result.survivors.filter(onChanged).length;
  const lineCounts = new Map(result.files.map((file) => [file, lineCount(linesOf(file))]));
  const scoreFor = (unproven) => scoreOf({ ...result, unproven, survivorsOnChanged, changed, lineCounts });
  return { onChanged, linesOf, scoreFor };
}

// The `Mutation waivers:` line, or null when the Waiver File holds no Waiver.
function waiverSummary(port, matched, added) {
  const { waivers = [] } = port.waivers();
  return waivers.length === 0 ? null : waiversLine(waivers.length, matched, added);
}

// The summary lines of a recorded step that ran the gate script.
function stepLines(ctx, mutation, equivalents = []) {
  const facts = ctx.port.readFacts(ctx.slug, ctx.phase);
  const added = equivalents.filter((e) => e.waiver !== null).length;
  return summaryLines(mutation, {
    log: facts?.result.log ?? null,
    waivers: waiverSummary(ctx.port, facts?.waived.length ?? 0, added),
    equivalents,
  });
}

// The lines of a step that already ended, built again from its record. Starts no gate script.
function recordedLines(ctx, mutation) {
  if (mutation.addon === null) return [skippedLine(gateValue(ctx.phaseText, 'mutation')?.replace(/`/g, '') ?? '')];
  const last = roundIds(ctx.phaseText, ctx.phase).at(-1);
  const roundRan = mutation.targets !== null && last !== undefined;
  return stepLines(ctx, mutation, roundRan ? cardEquivalents(new Doc(ctx.port, ctx.file), [last]) : []);
}

// Records a step that ran no gate script and prints mutation-run.mjs's line.
function endSkipped(ctx, record, stdout) {
  const questions = record.mutation?.questions ?? [];
  const mutation = { head: ctx.port.head(), addon: null, ...(questions.length === 0 ? {} : { questions }) };
  ctx.port.writeRecord(ctx.slug, ctx.phase, endedRecord(record, mutation));
  ctx.out.stdout += stdout;
  return 0;
}

// The targets of the step's gate run and the record of the step so far.
function firstResult(port, record, facts) {
  const { onChanged, linesOf, scoreFor } = measure(port, facts);
  const { waivers = [] } = port.waivers();
  const targets = splitWaived(facts.result.survivors, waivers, linesOf).open.filter(onChanged);
  const mutation = {
    head: port.head(),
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
  const phaseText = readText(args.port, args.file, 'phase file');
  const planText = readText(args.port, args.planFile, 'plan');
  const ctx = { ...args, phaseText, planText, mine: thisRunIds(args.port, args.file, phaseText, args.phase) };

  const progress = inProgressIds(planText);
  const running = ctx.mine.find((id) => progress.includes(id));
  if (running) throw new Stop(2, [`mutation fix round already open: ${running}`], 'stderr');
  const record = ctx.port.readRecord(ctx.slug, ctx.phase);
  if (!again && record.mutation?.state === 'ended') {
    print(ctx, recordedLines(ctx, record.mutation));
    return 0;
  }
  return firstRun(ctx, record);
}

// The step's gate run: ends the step, or opens its one round.
function firstRun(ctx, record) {
  const run = ctx.port.runGate(ctx.slug, ctx.phase, {});
  if (run.status === 1) {
    revertRounds(ctx);
    ctx.out.stdout += run.stdout;
    return 1;
  }
  if (run.status === 0 && run.facts === null) return endSkipped(ctx, record, run.stdout);
  if (![0, 2].includes(run.status) || run.facts === null) {
    ctx.out.stderr += run.stderr === '' ? `mutation-run.mjs failed with exit ${run.status}\n` : run.stderr;
    return 2;
  }

  const { targets, mutation } = firstResult(ctx.port, record, run.facts);
  if (targets.length === 0) {
    ctx.port.writeRecord(ctx.slug, ctx.phase, endedRecord(record, mutation));
    print(ctx, stepLines(ctx, mutation));
    return 0;
  }
  const code = openCard(ctx, run.facts, targets);
  if (code === 3) ctx.port.writeRecord(ctx.slug, ctx.phase, { ...record, mutation });
  return code;
}

// The Oracle paths of every Plan.
function allOracles(port) {
  return port.planFiles().flatMap((file) => oracleEntries(port.read(file)));
}

// The round's unit suites by `roundSuites`, over the tracked files and each file that has the new suite's path.
function suitesOf(port, unitSuites, source, phase) {
  const options = { unitSuites, oracles: allOracles(port), source, phase, ignoreCase: port.ignoresCase() };
  let tests = port.trackedFiles();
  let suites = roundSuites({ ...options, tests });
  while (suites.create !== null && port.exists(suites.create)) {
    tests = [...tests, suites.create];
    suites = roundSuites({ ...options, tests });
  }
  return suites;
}

// Writes the round's Card and plan row. Returns 3, or 1 when a lint stop ended the run.
function openCard(ctx, facts, targets) {
  const { port, phase, file, phaseText, planText } = ctx;
  const suite = gateValue(phaseText, 'suite');
  const oracleLine = planText.split(/\r?\n/).find((l) => l.startsWith('- Oracle:'));
  const oracle = oracleLine ? oracleLine.slice('- Oracle:'.length).replace(/`/g, '').trim() : '';
  if (suite === null || firstTick(suite) === null) throw new Stop(2, [`no Gate suite line in ${file}`], 'stderr');

  const ids = cardIds(phaseText, /^## S(\d+)\b/).map(Number);
  const id = `S${String(Math.max(0, ...ids) + 1).padStart(2, '0')}`;
  const { unitSuites } = facts.result;
  if (stoppedByLint(ctx)) return 1;
  const suites = suitesOf(port, unitSuites, targets[0].file, phase);
  const formatted = formatRound(ctx, id, suites.edit);
  if (formatted === null) return 1;
  const fixes = suites.edit.length === 0 ? [] : oldFixesFor(ctx, suites.edit);
  if (fixes === null) return 1;

  const card = buildCard({
    port,
    phase,
    id,
    base: port.snapshot(),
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
  port.write(file, `${phaseText.replace(/\s+$/, '')}${eol}${eol}${card.join(eol)}${eol}`);
  addPlanRow(ctx, id);

  print(ctx, [...formatted, `Dispatch: ${id}`]);
  return 3;
}

// The first backticked value of a suite line, or null.
function firstTick(suite) {
  return codeSpans(suite)[0]?.trim() ?? null;
}

const UNQUOTABLE = /^cannot quote .+ for both POSIX sh and PowerShell$/;

// The runner of the phase's suite line, or a stop.
function runnerOf(port, phaseText) {
  const { suite, run } = headerLines(phaseText);
  const runner = pickRunner({ suite, run, exists: (path) => port.exists(path) });
  if (runner.stop !== undefined) throw new Stop(1, [`done-when: no usable runner - ${runner.stop}`]);
  return runner;
}

function buildCard(round) {
  const { port, phase, id, base, targetLines, noCoverage, waived, unitSuites, suites, phaseText, oracle, oldFixes } =
    round;
  const { edit, create } = suites;
  const runner = runnerOf(port, phaseText);
  let done;
  try {
    done = scopeRunner(runner, create === null ? unitSuites : [...unitSuites, create], {
      isDir: (path) => port.isDir(path),
    });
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

function addPlanRow({ port, planFile, planText, phase }, id) {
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
  port.write(planFile, lines.join(planEol));
}

// ---- Card files ----

const ticks = (text) => codeSpans(text);

function matchesFiles(port, path, entries, ignoreCase) {
  const target = foldPath(path, ignoreCase);
  return entries.some((entry) => {
    if (/[*?]/.test(entry)) return globRegex(foldPath(entry, ignoreCase)).test(target);
    if (!entry.endsWith('/') && !port.isDir(entry)) return target === foldPath(entry, ignoreCase);
    const folder = foldPath(entry.replace(/\/+$/, ''), ignoreCase);
    return target === folder || target.startsWith(`${folder}/`);
  });
}

class Doc {
  constructor(port, file) {
    this.port = port;
    this.file = file;
    const text = port.read(file);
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
    this.port.write(this.file, this.lines.join(this.eol));
  }
}

function openRound(ctx) {
  const progress = inProgressIds(ctx.planText);
  const id = [...ctx.mine].reverse().find((c) => progress.includes(c));
  if (id === undefined) throw new Stop(2, ['no open mutation fix round'], 'stderr');
  return id;
}

function setRowCompleted(port, planFile, id) {
  const text = port.read(planFile);
  const out = text
    .split(/(\r?\n)/)
    .map((l) =>
      new RegExp(`^\\|\\s*${id}\\s*\\|`).test(l) ? l.replace(/\|\s*in progress\s*\|\s*$/, '| completed |') : l,
    )
    .join('');
  port.write(planFile, out);
}

function restoreTo(port, base, paths) {
  const nested = nestedRepos(port);
  const ignoreCase = port.ignoresCase();
  const others = paths.filter((path) => !touchesNested(path, nested, ignoreCase));
  for (const path of port.restorePaths?.(base, others) ?? others) port.restorePath(base, path);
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
  const phaseText = readText(args.port, args.file, 'phase file');
  const planText = readText(args.port, args.planFile, 'plan');
  const ctx = { ...args, planText, mine: thisRunIds(args.port, args.file, phaseText, args.phase) };
  const id = openRound(ctx);
  const doc = new Doc(args.port, args.file);
  const baseField = doc.field(id, 'Round base');
  const base = baseField ? ticks(baseField.line)[0] : undefined;
  if (base === undefined) throw new Stop(2, [`no Round base on ${id}`], 'stderr');
  return { ...ctx, id, doc, base, record: args.port.readRecord(args.slug, args.phase) };
}

// The paths that differ from the Round base, without the plan's own folder.
function roundChanges({ port, slug, base }) {
  const diff = port.changedSince(base);
  const own = `${PLANS}/${slug}/`;
  return withoutCommittedQueue(port, diff.filter((p) => !p.startsWith(own)).sort());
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
  const mutation = { ...open, state: 'ended', claims: [], ...changes, head: ctx.port.head() };
  ctx.port.writeRecord(ctx.slug, ctx.phase, { ...endedRecord(ctx.record, mutation), mutation });
  return stepLines(ctx, mutation, equivalents);
}

// Ends the open round with no result: reverts `changed` to the Round base and counts every target as unproven.
function roundOver(ctx, reason, changed) {
  restoreTo(ctx.port, ctx.base, changed);
  ctx.doc.appendToCard(ctx.id, [`- **Outcome:** round over - ${reason}`]);
  ctx.doc.save();
  setRowCompleted(ctx.port, ctx.planFile, ctx.id);
  print(ctx, [`Mutation round over: ${reason}`, ...endRound(ctx), recordCommit(ctx)]);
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
function acceptedClaims({ doc, id, out }, claims) {
  const targets = new Set(doc.ids(id, 'Targets'));
  for (const [cid] of claims) {
    if (!targets.has(cid)) out.stderr += `claim ignored: ${cid} is not under Targets of ${id}\n`;
  }
  return claims.filter(([cid]) => targets.has(cid));
}

// Writes the Claims and their Waiver drafts, over the targets of the step's gate run, to the Card.
function writeClaims(ctx, accepted) {
  const open = new Set(openMutation(ctx.record)?.unproven ?? []);
  const facts = ctx.port.readFacts(ctx.slug, ctx.phase);
  const targets = (facts?.result.survivors ?? []).filter((s) => open.has(s.id));
  const drafts = draftLines(accepted, targets, ctx.port.sourceLines());
  ctx.doc.insertAfterField(ctx.id, 'Confirmed equivalents', [
    '- **Claims:**',
    ...accepted.map(([cid, reason]) => `  - \`${cid}\` - ${reason}`),
    ...(drafts.length === 0 ? [] : ['- **Waiver drafts:**', ...drafts]),
  ]);
}

// The first changed path that the round may not change, or undefined.
function strayPath(ctx, changed) {
  const entries = ticks(ctx.doc.field(ctx.id, 'Files')?.line ?? '');
  const oracles = allOracles(ctx.port);
  const ignoreCase = ctx.port.ignoresCase();
  return changed.find(
    (p) =>
      p === 'mutation.workflow.json' ||
      p === WAIVER_FILE ||
      underOracle(p, oracles, ignoreCase) ||
      !matchesFiles(ctx.port, p, entries, ignoreCase),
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
  print(ctx, [`Review: ${ctx.id}`]);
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
  for (const e of equivalents) {
    if (e.waiver === null) ctx.out.stderr += `not persisted: ${e.id} has no source line\n`;
  }
  const added = equivalents
    .filter((e) => e.waiver !== null)
    .map((e) => ({ ...e.waiver, reason: e.reason, approvedBy: 'mutation-reviewer' }));
  const read = ctx.port.waivers();
  // Never overwrite a Waiver File that cannot be merged.
  if (read.breach !== undefined) {
    revertRounds(ctx);
    throw new Stop(1, [
      `${MALFORMED_PREFIX}${read.breach}`,
      `Continue: repair ${WAIVER_FILE} by hand or restore it from git, then rerun /pull-work ${ctx.slug}.`,
    ]);
  }
  if (added.length > 0) ctx.port.writeWaivers(mergeWaivers(read.waivers, added, ctx.port.sourceLines()));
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
  const ignoreCase = ctx.port.ignoresCase();
  return paths.filter((path) => !isNested(path) && matchesFiles(ctx.port, path, entries, ignoreCase));
}

// The commands of the Card's `Done when`, without a suite that the Card creates and that does not exist.
function doneWhenCommands(ctx) {
  const phaseText = ctx.port.read(ctx.file);
  const doneWhen = cardDoneWhen(phaseText, ctx.id);
  const commands = typeof doneWhen === 'string' ? materialize(doneWhen, null) : [];
  if (commands.length === 0) throw new Stop(2, [`no Done when on ${ctx.id}`], 'stderr');
  const { created } = parseCards(phaseText).find((card) => card.id === ctx.id);
  const missing = created.filter((path) => !ctx.port.exists(path));
  if (missing.length === 0) return commands;
  const empty = scopeRunner(runnerOf(ctx.port, phaseText), [], { isDir: (path) => ctx.port.isDir(path) });
  return missing.reduce((left, path) => withoutSuite(left, path, empty), commands);
}

// Runs each command of the Card's `Done when` once, up to the first that fails.
function doneWhenPasses(ctx) {
  return doneWhenCommands(ctx).every((command) => ctx.port.runCommand(command) === 0);
}

const RERUN_FACTS = 'rerun-facts.json';

// The one rerun of the gate script. A completed run returns { facts }, which becomes the step's last run only when
// promoteRerun runs; a failed one returns { failed: <line> }. A contract breach reverts the round and stops.
function rerunGate(ctx) {
  const run = ctx.port.runGate(ctx.slug, ctx.phase, { name: RERUN_FACTS });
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
  ctx.port.promoteFacts(ctx.slug, ctx.phase, RERUN_FACTS);
}

// Checks a take-back and reruns the gate script when a test change is left. Returns { facts, note, rerun }: the facts
// of the last completed gate run, the line that says why the round's tests were reverted, or null, and whether those
// facts come from a rerun that promoteRerun must keep.
function judgeTests(ctx, tookBack) {
  const first = ctx.port.readFacts(ctx.slug, ctx.phase);
  const tests = inCardFiles(ctx, roundChanges(ctx));
  const reverted = (note) => {
    restoreTo(ctx.port, ctx.base, tests);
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
function roundTargets(port, ids, first) {
  const survivors = new Map((first?.result.survivors ?? []).map((s) => [s.id, s]));
  const linesOf = port.sourceLines();
  return ids.map((id) => {
    const survivor = survivors.get(id);
    const waiver = survivor === undefined ? null : survivorWaiver(survivor, linesOf(survivor.file));
    const key = waiver === null ? null : waiverKey(waiver);
    return { id, key, file: survivor?.file, line: survivor?.line };
  });
}

// The record's fields after the verdict: what the last completed gate run `last` leaves unproven among `targets`.
function verdictResult(port, open, { targets, last, equivalents, claims }) {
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
          score: measure(port, last).scoreFor(unproven.length),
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
  const targets = roundTargets(ctx.port, open?.unproven ?? [], ctx.port.readFacts(ctx.slug, ctx.phase));
  const { facts, note, rerun } = judgeTests(ctx, tookBack);

  writeConfirmed(ctx, confirmed);
  writeTakenBack(ctx, tookBack);
  const equivalents = cardEquivalents(ctx.doc, [ctx.id]);
  const claims = claimsToSettle(rejected, targets);
  const changes = open === null ? {} : verdictResult(ctx.port, open, { targets, last: facts, equivalents, claims });
  if (rerun) promoteRerun(ctx);
  persistWaivers(ctx, equivalents);
  ctx.doc.save();
  setRowCompleted(ctx.port, ctx.planFile, ctx.id);

  const commit =
    inCardFiles(ctx, ctx.port.changedPaths()).length === 0
      ? recordCommit(ctx)
      : commitLine(ctx, 'test', `kill ${ctx.phase} mutation survivors`);
  print(ctx, [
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
  const record = args.port.readRecord(args.slug, args.phase);
  const open = record.mutation;
  if (open?.state !== 'settle') throw new Stop(2, [`no rejected claims to settle in ${args.phase}`], 'stderr');
  const claims = open.claims ?? [];
  const unknown = parsed.results.find(({ id }) => !claims.some((claim) => claim.id === id));
  if (unknown !== undefined) throw new Stop(2, [`${unknown.id} is no rejected claim of ${args.phase}`], 'stderr');

  const outcome = applySettle(open, claims, parsed.results);
  const facts = args.port.readFacts(args.slug, args.phase);
  const unproven = outcome.unproven;
  const mutation = {
    ...open,
    unproven,
    questions: outcome.questions,
    closed: open.targets - unproven.length,
    score: facts === null ? open.score : measure(args.port, facts).scoreFor(unproven.length),
  };
  args.port.writeRecord(args.slug, args.phase, endedRecord(record, mutation));
  const dropped = outcome.dropped.map(({ id, reason }) => `Claim dropped: ${id} - ${reason}`);
  const last = roundIds(readText(args.port, args.file, 'phase file'), args.phase).at(-1);
  const equivalents = last === undefined ? [] : cardEquivalents(new Doc(args.port, args.file), [last]);
  print(args, [...dropped, ...stepLines(args, mutation, equivalents)]);
  return 0;
}

// ---- the run after a Late Fix ----

const LATE_FACTS = 'late-facts.json';

// The survivors of a `Late Fix` run that no Waiver covers and that lie on a line changed since its start.
function lateSurvivors(port, facts) {
  const { onChanged, linesOf } = measure(port, facts);
  const { waivers = [] } = port.waivers();
  return splitWaived(facts.result.survivors, waivers, linesOf)
    .open.filter(onChanged)
    .map((survivor) => survivor.id);
}

// What the gate run over the changes since `since` adds to the record's `late` entry. A run that did not complete
// leaves the Cards `cards` not measured; a contract breach stops.
function measureLate(ctx, entry, { since, cards }) {
  const run = ctx.port.runGate(ctx.slug, ctx.phase, { name: LATE_FACTS, since });
  if (run.status === 0 && run.facts === null) return {};
  if ([0, 2].includes(run.status) && run.facts !== null) {
    return { survivors: [...new Set([...entry.survivors, ...lateSurvivors(ctx.port, run.facts)])] };
  }
  if (run.status !== 1) {
    const text = run.stderr === '' ? `mutation-run.mjs failed with exit ${run.status}` : run.stderr.trimEnd();
    throw new Stop(2, [text], 'stderr');
  }
  const stopped = stoppedLines(run.stdout);
  if (isBreach(stopped)) throw new Stop(1, [run.stdout.trimEnd()]);
  const cause = stopped[0]?.replace(/^Mutation stopped: /, '') ?? 'no result';
  print(ctx, [`Mutation of Late Fix ${cards.join(', ')} failed: ${cause}`]);
  return { notMeasured: [...new Set([...entry.notMeasured, ...cards])] };
}

// Measures the `Late Fix` commits made since the last such run, or since the full run.
function late(args) {
  if (args.rest.length > 0) throw usage();
  const planText = readText(args.port, args.planFile, 'plan');
  const record = args.port.readRecord(args.slug, args.phase);
  const entry = lateEntry(record);
  const from = entry.measured ?? record.suite?.head;
  const found = from ? args.port.lateCommits(args.slug, args.phase, from) : null;
  if (found === null) throw new Stop(2, ['no full run to measure Late Fixes from'], 'stderr');
  const head = args.port.head();
  const small = /^- Lane:\s*small\b/m.test(planText);
  const changes =
    small || found.commits.length === 0
      ? {}
      : measureLate(args, entry, {
          since: found.commits[0].parents[0],
          cards: [...new Set(found.commits.map(({ card }) => card.id))],
        });
  args.port.writeRecord(args.slug, args.phase, { ...record, late: { ...entry, ...changes, measured: head } });
  return 0;
}

const VERBS = { open: openStep, check, fail, verdict, settle, late };

// Runs one command line of `mutation-round.mjs` (the words after the script name) against `port`, and returns the
// exit code and the whole stdout and stderr text.
export function mutationStep(args, port) {
  const out = { stdout: '', stderr: '' };
  try {
    const { verb, slug, phase, number, rest } = parseArgs(args);
    const file = `${PLANS}/${slug}/phase-${number}.md`;
    const planFile = `${PLANS}/${slug}/plan.md`;
    const code = VERBS[verb]({ slug, phase, file, planFile, rest, port, out });
    return { code, ...out };
  } catch (err) {
    if (!(err instanceof Stop)) throw err;
    out[err.stream] += `${err.lines.join('\n')}\n`;
    return { code: err.code, ...out };
  }
}
