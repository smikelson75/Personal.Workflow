// Runs the Gate's mutation step and manages the mutation fix round Cards of a phase.
// Exit 0: pass (Brief lines). 1: stopped. 2: usage or a precondition miss, on stderr.
//   3: `Dispatch: SNN`. 4: `Review: SNN`. 5: exhausted. 6: over-cap question.
// Usage: node mutation-round.mjs <open|check|fail|verdict|cap> <slug> <PNN> [options]
//   (run from the repository root)
import { existsSync, lstatSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_WAIVER_CAP,
  WAIVER_FILE,
  readConfig,
  readWaivers,
  resolveAddon,
  sourceLines,
  writeWaivers,
} from './mutation-contract.mjs';
import { codeSpan, codeSpans, foldPath, globRegex, touchesNested } from './gate-core.mjs';
import { headerLines, pickRunner, scopeRunner } from './suite-line-core.mjs';
import { MALFORMED_PREFIX, guardrailBullets, isBreach, isQueueFile, stoppedLines } from './mutation-round-core.mjs';
import { entryLine } from './old-lint-core.mjs';
import { oldLint } from './old-lint.mjs';
import {
  groupEquivalents,
  mergeWaivers,
  noCoverageCount,
  noCoverageLines,
  splitWaived,
  survivorText,
  survivorWaiver,
  targetLines as survivorTargetLines,
  waiverKey,
  waiversLine,
} from './mutation-result-core.mjs';
import { setupStop, stopLines } from './lint-run.mjs';
import { formatCard } from './lint-format.mjs';

const MAX_ROUNDS = 3;
const USAGE = 'usage: node mutation-round.mjs <open|check|fail|verdict|cap> <slug> <PNN> [options]';
const PLANS = '.workflow/plans';
const VERBS = ['open', 'check', 'fail', 'verdict', 'cap'];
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
    VERBS.includes(verb) && slug !== undefined && !slug.startsWith('-') && phase !== undefined && /^P\d+$/.test(phase);
  if (!valid) throw new Stop(2, [USAGE], 'stderr');
  return { verb, slug, phase: `P${phase.slice(1).padStart(2, '0')}`, number: phase.slice(1).padStart(2, '0'), rest };
}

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
const roundIds = (text, phase) => cardIds(text, new RegExp(`^## (S\\d+) - Kill ${phase} mutation survivors, round \\d+\\s*$`));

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

// How many survivors the Waiver File matched in one mutation-run.mjs run, from its stdout.
function waivedCount(status, stdout) {
  const pattern = status === 2 ? /^Waived: (\d+)$/ : /^Mutation waivers: \d+ persisted, (\d+) matched this run/;
  return Number(cardIds(stdout, pattern)[0] ?? 0);
}

function open(slug, phase, number) {
  const file = `${PLANS}/${slug}/phase-${number}.md`;
  const planFile = `${PLANS}/${slug}/plan.md`;
  const phaseText = readText(file, 'phase file');
  const planText = readText(planFile, 'plan');

  const mine = thisRunIds(file, phaseText, phase);
  const progress = inProgressIds(planText);
  const open = mine.find((id) => progress.includes(id));
  if (open) throw new Stop(2, [`mutation fix round already open: ${open}`], 'stderr');

  const res = spawnSync(process.execPath, [join(HERE, 'mutation-run.mjs'), slug, phase], { encoding: 'utf8' });
  const stdout = res.stdout ?? '';
  if (res.status === 0) {
    process.stdout.write(stdout);
    return 0;
  }
  if (res.status === 1) {
    revertRounds({ file, planFile, mine });
    process.stdout.write(stdout);
    return 1;
  }
  const line = stdout.split(/\r?\n/).find((l) => l.startsWith('Mutation result: '));
  if (res.status !== 2 || line === undefined) {
    const err = res.stderr ?? '';
    process.stderr.write(err === '' ? `mutation-run.mjs failed with exit ${res.status}\n` : err);
    return 2;
  }
  const result = JSON.parse(line.slice('Mutation result: '.length));

  const suite = gateValue(phaseText, 'suite');
  const oracleLine = planText.split(/\r?\n/).find((l) => l.startsWith('- Oracle:'));
  const oracle = oracleLine ? oracleLine.slice('- Oracle:'.length).replace(/`/g, '').trim() : '';
  if (suite === null || firstTick(suite) === null) throw new Stop(2, [`no Gate suite line in ${file}`], 'stderr');

  const round = mine.length + 1;
  const ids = cardIds(phaseText, /^## S(\d+)\b/).map(Number);
  const id = `S${String(Math.max(0, ...ids) + 1).padStart(2, '0')}`;
  const ctx = { slug, file, planFile, mine };
  if (stoppedByLint(ctx)) return 1;
  const formatted = formatRound(ctx, id, result.unitSuites);
  if (formatted === null) return 1;
  const fixes = oldFixesFor(ctx, result.unitSuites);
  if (fixes === null) return 1;
  const base = roundBase();
  const crit = Array.isArray(result.critique) ? result.critique : [];

  const card = buildCard({
    phase,
    id,
    round,
    base,
    targetLines: survivorTargetLines(result.survivors),
    noCoverage: noCoverageLines(result.survivors),
    waived: waivedCount(res.status, stdout),
    crit,
    unitSuites: result.unitSuites,
    phaseText,
    oracle,
    oldFixes: fixes,
  });

  const eol = phaseText.includes('\r\n') ? '\r\n' : '\n';
  writeFileSync(file, `${phaseText.replace(/\s+$/, '')}${eol}${eol}${card.join(eol)}${eol}`);
  addPlanRow(planFile, planText, phase, id, round);

  process.stdout.write(`${[...formatted, `Dispatch: ${id}`].join('\n')}\n`);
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

// The add-on's Fix-round guardrails for a Project Repo; [] unless the config names an add-on.
function guardrailsFor(root) {
  const config = readConfig(root);
  if (config.kind !== 'addon') return [];
  const addon = resolveAddon(root, config.addon);
  if (addon === null) return [];
  return guardrailBullets(readFileSync(join(addon.dir, 'SKILL.md'), 'utf8'));
}

function buildCard({ phase, id, round, base, targetLines, noCoverage = [], waived = 0, crit, unitSuites, phaseText, oracle, guardrails = [], oldFixes = [] }) {
  const { suite, run } = headerLines(phaseText);
  const runner = pickRunner({ suite, run, exists: existsSync });
  if (runner.stop !== undefined) throw new Stop(1, [`done-when: no usable runner - ${runner.stop}`]);
  let done;
  try {
    done = scopeRunner(runner, unitSuites, { isDir });
  } catch (error) {
    if (error instanceof Error && UNQUOTABLE.test(error.message)) throw new Stop(1, [`Mutation stopped: ${error.message}`]);
    throw error;
  }
  return [
    `## ${id} - Kill ${phase} mutation survivors, round ${round}`,
    '',
    '- **Kind:** fix',
    `- **Goal:** Each target survivor is killed by a unit-suite assertion or claimed equivalent with a one-line reason, and each critique line is resolved.${noCoverage.length === 0 ? '' : ' A unit-suite assertion covers each line range under No coverage.'}`,
    '- **Depends on:** none',
    '- **Tier:** senior - mutation fix round',
    '- **Review:** none',
    `- **Restores:** mutation - round ${round} of ${MAX_ROUNDS}`,
    `- **Round base:** \`${base}\``,
    ...(targetLines.length === 0 ? ['- **Targets:** none'] : ['- **Targets:**', ...targetLines]),
    ...(noCoverage.length === 0 ? [] : ['- **No coverage:**', ...noCoverage]),
    ...(waived >= 1 ? [`- **Waived:** ${waived}`] : []),
    ...(crit.length === 0 ? ['- **Critique:** none'] : ['- **Critique:**', ...crit.map((c) => `  - ${c}`)]),
    ...(guardrails.length === 0 ? [] : ['- **Guardrails:**', ...guardrails.map((g) => `  - ${g}`)]),
    ...(oldFixes.length === 0 ? [] : ['- **Old lint fixes:**', ...oldFixes.map((f) => `  - ${f}`)]),
    '- **Confirmed equivalents:** none',
    `- **Files:** ${unitSuites.map((e) => `edit ${codeSpan(e)}`).join('; ')}`,
    '- **Patterns:** none',
    '- **Decisions:** add or change assertions only in paths matching Files; assert behavior the spec requires, never incidental formatting, ordering, or timing; to claim a target equivalent instead of killing it, end the report with one line per claim: Equivalent: <id> - <reason>; in a Targets line the code after -> replaces the original code' + (oldFixes.length === 0 ? '' : '; fix each line under Old lint fixes without changing what an assertion checks'),
    `- **Do not:** edit production code, \`${oracle}\`, a tool config, or \`mutation.workflow.json\`; run the mutation gate or any mutation tool; /pull-work reruns it; commit`,
    `- **Done when:** ${codeSpan(done)} exits 0`,
    '- **Stop and report if:** a file outside Files must change; same failure after 3 attempts',
  ];
}

function addPlanRow(planFile, planText, phase, id, round) {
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
  lines.splice(last + 1, 0, `| ${id} | Kill ${phase} mutation survivors, round ${round} | in progress |`);
  writeFileSync(planFile, lines.join(planEol));
}

// ---- check ----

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
    .map((l) => (new RegExp(`^\\|\\s*${id}\\s*\\|`).test(l) ? l.replace(/\|\s*in progress\s*\|\s*$/, '| completed |') : l))
    .join('');
  writeFileSync(planFile, out);
}

function setRowStatus(planFile, id, status) {
  const text = readFileSync(planFile, 'utf8');
  const out = text
    .split(/(\r?\n)/)
    .map((l) => (new RegExp(`^\\|\\s*${id}\\s*\\|`).test(l) ? l.replace(/\|[^|]*\|\s*$/, `| ${status} |`) : l))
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

// Fails the open round and writes the next round's Card, or exhausts. `known` maps survivor id to its Targets line.
function failRound(
  ctx,
  doc,
  id,
  reason,
  {
    revert = [],
    base = null,
    critique = [],
    lastCritique = null,
    known = new Map(),
    exhaust = false,
    suffix = '',
    guardrails = [],
  } = {},
) {
  if (revert.length > 0) restoreTo(base, revert);
  const round = ctx.mine.length;
  doc.appendToCard(id, [`- **Outcome:** round ${round} failed - ${reason}`]);

  const targetLines = (idList) =>
    idList.map((t) => {
      if (known.has(t)) return known.get(t);
      for (const c of ctx.mine) {
        const f = doc.field(c, 'Targets');
        const hit = f?.subs.find((s) => ticks(s)[0] === t);
        if (hit) return hit;
      }
      return `  - \`${t}\``;
    });

  const confirmed = new Set(ctx.mine.flatMap((c) => doc.ids(c, 'Confirmed equivalents')));
  // A confirmed equivalent also settles every survivor that shares its Waiver draft.
  for (const { ids } of runDrafts(ctx, doc)) {
    if (ids.some((t) => confirmed.has(t))) for (const t of ids) confirmed.add(t);
  }
  let targets = null;
  let noCoverage = null;
  const waived = lastWaived(ctx, doc);
  for (const c of ctx.mine) {
    const f = doc.field(c, 'Rerun survivors');
    if (f !== null) {
      targets = ticks(f.line);
      noCoverage = doc.field(c, 'Rerun no coverage')?.subs ?? [];
    }
  }
  if (targets === null) targets = doc.ids(id, 'Targets');
  if (noCoverage === null) noCoverage = doc.field(id, 'No coverage')?.subs ?? [];
  targets = targets.filter((t) => !confirmed.has(t));

  if (exhaust || ctx.mine.length >= MAX_ROUNDS) {
    revertRounds(ctx, { keepPlans: true });
    const critField = doc.field(id, 'Critique');
    const critLines = critField === null ? [] : critField.subs.map((s) => s.replace(/^\s+- /, '').trim());
    const shown = lastCritique ?? critLines;
    const lastCrit = shown.length > 0 ? shown.join('; ') : 'none';
    const remaining = survivorText(targets, noCoverage, { ticks: true }) || 'none';
    doc.appendToCard(id, [
      `- **Diagnosis:** remaining survivors: ${remaining}; rounds: ${round}; last critique: ${lastCrit}${suffix}`,
    ]);
    doc.save();
    // After revertRounds, which would otherwise undo the write.
    const equiv = equivalents(ctx, doc);
    const waiverLines = persistWaivers(ctx,equiv.length <= waiverCap() ? equiv : [], 'mutation-reviewer', waived);
    setRowStatus(ctx.planFile, id, 'blocked');
    const planText = readFileSync(ctx.planFile, 'utf8');
    writeFileSync(ctx.planFile, planText.replace(/^- Next:(?:[^\r\n]|\r(?!\n))*/m, `- Next: blocked ${id}`));
    process.stdout.write(
      [
        `Mutation fixes exhausted: ${round} rounds`,
        `Survivors: ${remaining}`,
        `Critique: ${lastCrit}`,
        ...waiverLines,
        `Continue: run /work-planner ${ctx.slug} in a fresh Conversation.`,
      ].join('\n') + '\n',
    );
    return 5;
  }
  if (stoppedByLint(ctx)) return 1;
  const nextId = `S${String(Math.max(0, ...cardIds(doc.lines.join('\n'), /^## S(\d+)\b/).map(Number)) + 1).padStart(2, '0')}`;
  const unitSuites = ticks(doc.field(id, 'Files').line);
  const formatted = formatRound(ctx, nextId, unitSuites);
  if (formatted === null) return 1;
  const fixes = oldFixesFor(ctx, unitSuites);
  if (fixes === null) return 1;
  doc.save();
  setRowCompleted(ctx.planFile, id);

  const next = {
    phase: ctx.phase,
    round: ctx.mine.length + 1,
    id: nextId,
    base: roundBase(),
    targetLines: targetLines(targets),
    noCoverage: [...noCoverage],
    waived,
    crit: critique,
    unitSuites,
    phaseText: doc.lines.join('\n'),
    oracle: ctx.oracles.join('`, `'),
    guardrails,
    oldFixes: fixes,
  };
  const card = buildCard(next);
  const text = readFileSync(ctx.file, 'utf8');
  writeFileSync(ctx.file, `${text.replace(/\s+$/, '')}${doc.eol}${doc.eol}${card.join(doc.eol)}${doc.eol}`);
  addPlanRow(ctx.planFile, readFileSync(ctx.planFile, 'utf8'), ctx.phase, next.id, next.round);
  process.stdout.write(`${[...formatted, `Dispatch: ${next.id}`].join('\n')}\n`);
  return 3;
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
    const ids = same.filter((entry) => entry.survivor.status !== 'no-coverage').map((entry) => codeSpan(entry.survivor.id));
    drafts.set(claimed.key, `  - ${codeSpan(cid)} - ${codeSpan(json)} - ${same.length} survivors: ${ids.join(', ')}`);
  }
  return [...drafts.values()];
}

// { ids, waiver, survivors } of every Waiver draft across this-run Cards, in Card order.
function runDrafts(ctx, doc) {
  return ctx.mine.flatMap((c) =>
    (doc.field(c, 'Waiver drafts')?.subs ?? []).map((line) => {
      const [, json, ...ids] = ticks(line);
      // The count is the last match: the draft's source text may hold the same words.
      const count = [...line.matchAll(/ - (\d+) survivors: /g)].at(-1)[1];
      return { ids, waiver: JSON.parse(json), survivors: Number(count) };
    }),
  );
}

function check(slug, phase, number, rest) {
  const claims = [];
  for (let i = 0; i < rest.length; i += 1) {
    const eq = rest[i] === '--claim' && rest[i + 1] !== undefined ? rest[i + 1].indexOf('=') : -1;
    if (eq <= 0) throw new Stop(2, [USAGE], 'stderr');
    claims.push([rest[i + 1].slice(0, eq), rest[i + 1].slice(eq + 1)]);
    i += 1;
  }
  const file = `${PLANS}/${slug}/phase-${number}.md`;
  const planFile = `${PLANS}/${slug}/plan.md`;
  const phaseText = readText(file, 'phase file');
  const planText = readText(planFile, 'plan');
  const oracleLine = planText.split(/\r?\n/).find((l) => l.startsWith('- Oracle:')) ?? '';
  const oracleRaw = oracleLine.slice('- Oracle:'.length);
  const oracles = ticks(oracleRaw).length > 0 ? ticks(oracleRaw) : oracleRaw.split(',').map((s) => s.trim()).filter(Boolean);
  const ctx = { slug, phase, file, planFile, phaseText, planText, oracles, mine: thisRunIds(file, phaseText, phase) };
  const id = openRound(ctx);
  const doc = new Doc(file);

  const baseField = doc.field(id, 'Round base');
  const base = baseField ? ticks(baseField.line)[0] : undefined;
  if (base === undefined) throw new Stop(2, [`no Round base on ${id}`], 'stderr');
  const entries = ticks(doc.field(id, 'Files')?.line ?? '');

  const diff = git(['diff', '--name-only', '--no-renames', '-z', base, roundBase()]).stdout.split('\0').filter(Boolean);
  const own = `${PLANS}/${slug}/`;
  const changed = withoutCommittedQueue(diff.filter((p) => !p.startsWith(own)).sort());
  const underOracle = (p) => oracles.some((o) => p === o.replace(/\/$/, '') || p.startsWith(`${o.replace(/\/$/, '')}/`));
  const ignoreCase = ignoresCase();
  const bad = changed.find(
    (p) =>
      p === 'mutation.workflow.json' || p === WAIVER_FILE || underOracle(p) || !matchesFiles(p, entries, ignoreCase),
  );
  if (bad !== undefined) {
    return failRound(ctx, doc, id, `changed ${bad} outside unitSuites`, { revert: changed, base });
  }

  const res = spawnSync(process.execPath, [join(HERE, 'mutation-run.mjs'), slug, phase], { encoding: 'utf8' });
  const stdout = res.stdout ?? '';
  if (res.status === 1) {
    const lines = stoppedLines(stdout);
    if (lines.length === 0 || isBreach(lines)) {
      revertRounds(ctx);
      process.stdout.write(stdout);
      return 1;
    }
    return failRound(ctx, doc, id, 'gate rerun exited 1', {
      revert: changed,
      base,
      critique: lines,
      lastCritique: lines,
      guardrails: guardrailsFor(process.cwd()),
    });
  }
  let survivors = [];
  let targetsLine = '- **Rerun survivors:** none';
  const summaryLines = [];
  if (res.status === 0) {
    const lines = stdout.split(/\r?\n/);
    const summary = lines.find((l) => l.startsWith('Mutation: '));
    if (summary !== undefined) summaryLines.push(`- **Rerun summary:** ${summary.slice('Mutation: '.length)}`);
    const log = lines.find((l) => l.startsWith('Mutation log: '));
    if (log !== undefined) summaryLines.push(`- **Rerun log:** \`${log.slice('Mutation log: '.length).trim()}\``);
  } else {
    const line = stdout.split(/\r?\n/).find((l) => l.startsWith('Mutation result: '));
    if (res.status !== 2 || line === undefined) {
      const err = res.stderr ?? '';
      process.stderr.write(err === '' ? `mutation-run.mjs failed with exit ${res.status}\n` : err);
      return 2;
    }
    const result = JSON.parse(line.slice('Mutation result: '.length));
    survivors = result.survivors;
    const config = readConfig(process.cwd());
    const c = result.counts ?? {};
    const [killed, timeout, survived, noCoverage] = [c.killed, c.timeout, c.survived, c.noCoverage].map((n) => n ?? 0);
    const denom = killed + timeout + survived + noCoverage;
    const score = denom === 0 ? '100.0' : (((killed + timeout) / denom) * 100).toFixed(1);
    const targetIds = survivors.filter((s) => s.status !== 'no-coverage').map((s) => s.id);
    targetsLine = `- **Rerun survivors:** ${targetIds.length === 0 ? 'none' : targetIds.map((t) => `\`${t}\``).join(', ')}`;
    summaryLines.push(
      `- **Rerun summary:** Mutation: ${config.addon} - ${result.files.length} files, ${killed} killed, ${survived} survived, ${noCoverage} no coverage, score ${score}%`,
    );
    if (typeof result.log === 'string') summaryLines.push(`- **Rerun log:** \`${result.log}\``);
  }

  const underTargets = new Set(doc.ids(id, 'Targets'));
  const accepted = claims.filter(([cid]) => underTargets.has(cid));
  for (const [cid] of claims) {
    if (!underTargets.has(cid)) process.stderr.write(`claim ignored: ${cid} is not under Targets of ${id}\n`);
  }
  const linesOf = sourceLines(process.cwd());
  if (accepted.length > 0) {
    const drafts = draftLines(accepted, survivors, linesOf);
    doc.insertAfterField(id, 'Confirmed equivalents', [
      '- **Claims:**',
      ...accepted.map(([cid, reason]) => `  - \`${cid}\` - ${reason}`),
      ...(drafts.length === 0 ? [] : ['- **Waiver drafts:**', ...drafts]),
    ]);
  }
  const known = new Map(survivors.map((s) => [s.id, survivorTargetLines([s])[0] ?? `  - \`${s.id}\``]));
  const accounted = new Set(ctx.mine.flatMap((c) => [...doc.ids(c, 'Claims'), ...doc.ids(c, 'Confirmed equivalents')]));
  const unaccounted = runDrafts(ctx, doc).reduce(
    (left, draft) => splitWaived(left, [draft.waiver], linesOf).open,
    survivors.filter((s) => !accounted.has(s.id)),
  );
  const unresolved = unaccounted.filter((s) => s.status !== 'no-coverage').map((s) => s.id);
  const ncRemain = noCoverageLines(unaccounted);
  const waived = waivedCount(res.status, stdout);
  doc.appendToCard(id, [
    targetsLine,
    ...(ncRemain.length === 0 ? [] : ['- **Rerun no coverage:**', ...ncRemain]),
    ...(waived >= 1 ? [`- **Rerun waived:** ${waived}`] : []),
    ...summaryLines,
  ]);
  if (unresolved.length === 0 && ncRemain.length === 0) {
    doc.save();
    process.stdout.write(`Review: ${id}\n`);
    return 4;
  }
  return failRound(ctx, doc, id, `survivors remain: ${survivorText(unresolved, ncRemain)}`, { known });
}

function fail(slug, phase, number, rest) {
  if (rest.length !== 2 || rest[0] !== '--reason' || rest[1].trim() === '') throw new Stop(2, [USAGE], 'stderr');
  const reason = rest[1].trim();
  const file = `${PLANS}/${slug}/phase-${number}.md`;
  const planFile = `${PLANS}/${slug}/plan.md`;
  const phaseText = readText(file, 'phase file');
  const planText = readText(planFile, 'plan');
  const oracleLine = planText.split(/\r?\n/).find((l) => l.startsWith('- Oracle:')) ?? '';
  const oracleRaw = oracleLine.slice('- Oracle:'.length);
  const oracles = ticks(oracleRaw).length > 0 ? ticks(oracleRaw) : oracleRaw.split(',').map((s) => s.trim()).filter(Boolean);
  const ctx = { slug, phase, file, planFile, phaseText, planText, oracles, mine: thisRunIds(file, phaseText, phase) };
  const id = openRound(ctx);
  const doc = new Doc(file);
  const baseField = doc.field(id, 'Round base');
  const base = baseField ? ticks(baseField.line)[0] : undefined;
  if (base === undefined) throw new Stop(2, [`no Round base on ${id}`], 'stderr');
  const own = `${PLANS}/${slug}/`;
  const diff = git(['diff', '--name-only', '--no-renames', '-z', base, roundBase()]).stdout.split('\0').filter(Boolean);
  const changed = withoutCommittedQueue(diff.filter((p) => !p.startsWith(own)).sort());
  return failRound(ctx, doc, id, reason, { revert: changed, base });
}

// ---- verdict and cap ----

function loadRound(slug, phase, number) {
  const file = `${PLANS}/${slug}/phase-${number}.md`;
  const planFile = `${PLANS}/${slug}/plan.md`;
  const phaseText = readText(file, 'phase file');
  const planText = readText(planFile, 'plan');
  const oracleLine = planText.split(/\r?\n/).find((l) => l.startsWith('- Oracle:')) ?? '';
  const oracleRaw = oracleLine.slice('- Oracle:'.length);
  const oracles = ticks(oracleRaw).length > 0 ? ticks(oracleRaw) : oracleRaw.split(',').map((s) => s.trim()).filter(Boolean);
  const ctx = { slug, phase, file, planFile, phaseText, planText, oracles, mine: thisRunIds(file, phaseText, phase) };
  const id = openRound(ctx);
  return { ctx, id, doc: new Doc(file) };
}

// The equivalents confirmed across this-run Cards, one per Waiver key.
function equivalents(ctx, doc) {
  const out = [];
  for (const c of ctx.mine) {
    const f = doc.field(c, 'Confirmed equivalents');
    if (f === null) continue;
    for (const s of f.subs) {
      const m = /^\s+- `([^`]+)`(?: - (.*))?$/s.exec(s);
      if (m) out.push([m[1], m[2] ?? '']);
    }
  }
  return groupEquivalents(out, runDrafts(ctx, doc));
}

function fieldValue(doc, id, label) {
  const f = doc.field(id, label);
  return f === null ? null : f.line.slice(`- **${label}:**`.length).trim();
}

// The waived count of the last gate run recorded on this run's Cards.
function lastWaived(ctx, doc) {
  let waived = Number(fieldValue(doc, ctx.mine[0], 'Waived') ?? 0);
  for (const c of ctx.mine) {
    if (doc.field(c, 'Rerun survivors') !== null) waived = Number(fieldValue(doc, c, 'Rerun waived') ?? 0);
  }
  return waived;
}

// Writes the persistable equivalents into the Waiver File; returns its count line, or [] when it holds no Waiver.
function persistWaivers(ctx, equiv, approvedBy, matched) {
  const root = process.cwd();
  const added = equiv.filter((e) => e.waiver !== null).map((e) => ({ ...e.waiver, reason: e.reason, approvedBy }));
  let read = readWaivers(root);
  // Never overwrite a Waiver File that cannot be merged.
  if (read.breach !== undefined) {
    revertRounds(ctx);
    throw new Stop(1, [
      `${MALFORMED_PREFIX}${read.breach}`,
      `Continue: repair ${WAIVER_FILE} by hand or restore it from git, then rerun /pull-work ${ctx.slug}.`,
    ]);
  }
  if (added.length > 0) {
    writeWaivers(root, mergeWaivers(read.waivers, added, sourceLines(root)));
    read = readWaivers(root);
  }
  return read.waivers.length === 0 ? [] : [waiversLine(read.waivers.length, matched, added.length)];
}

function warnNotPersisted(equiv) {
  for (const e of equiv) {
    if (e.waiver === null) process.stderr.write(`not persisted: ${e.id} has no source line\n`);
  }
}

function passRound(ctx, doc, equiv, approved) {
  const waiverLines = persistWaivers(ctx, equiv, approved ? 'developer' : 'mutation-reviewer', lastWaived(ctx, doc));
  for (const c of ctx.mine) setRowCompleted(ctx.planFile, c);
  const out = [];
  let summary = null;
  let log = null;
  for (const c of ctx.mine) {
    summary = fieldValue(doc, c, 'Rerun summary') ?? summary;
    log = fieldValue(doc, c, 'Rerun log') ?? log;
  }
  if (summary !== null) out.push(summary.startsWith('Mutation: ') ? summary : `Mutation: ${summary}`);
  if (log !== null) out.push(`Mutation log: ${log.replace(/`/g, '')}`);
  out.push(...waiverLines);
  const first = doc.ids(ctx.mine[0], 'Targets').length + noCoverageCount(doc.field(ctx.mine[0], 'No coverage')?.subs ?? []);
  out.push(`Mutation fixes: ${ctx.mine.length} rounds, ${first - equiv.reduce((sum, e) => sum + e.survivors, 0)} survivors killed, ${equiv.length} equivalents`);
  for (const { id: eid, reason } of equiv) out.push(`Equivalent: ${eid} - ${reason}${approved ? ' (Developer-approved)' : ''}`);
  process.stdout.write(`${out.join('\n')}\n`);
  return 0;
}

// The waiver cap: the Mutation Config waiverCap, else the default.
const waiverCap = () => readConfig(process.cwd()).waiverCap ?? DEFAULT_WAIVER_CAP;

function verdict(slug, phase, number, rest) {
  const [decision, ...flags] = rest;
  if (decision !== 'approve' && decision !== 'reject') throw new Stop(2, [USAGE], 'stderr');
  const confirmed = [];
  const critique = [];
  for (let i = 0; i < flags.length; i += 2) {
    const value = flags[i + 1];
    if (value === undefined) throw new Stop(2, [USAGE], 'stderr');
    if (flags[i] === '--confirmed') {
      const eq = value.indexOf('=');
      if (eq <= 0) throw new Stop(2, [USAGE], 'stderr');
      const cid = value.slice(0, eq);
      // A Waiver's reason is one line.
      const reason = value
        .slice(eq + 1)
        .replace(/\s+/g, (run) => (/[\r\n]/.test(run) ? ' ' : run))
        .trim();
      if (reason === '') throw new Stop(2, [`no reason for ${cid}`], 'stderr');
      confirmed.push([cid, reason]);
    } else if (flags[i] === '--critique') {
      critique.push(value);
    } else {
      throw new Stop(2, [USAGE], 'stderr');
    }
  }
  const { ctx, id, doc } = loadRound(slug, phase, number);
  if (doc.field(id, 'Rerun survivors') === null) throw new Stop(2, [`round ${id} is not awaiting review`], 'stderr');

  const conf = doc.field(id, 'Confirmed equivalents');
  if (confirmed.length > 0 && conf !== null) {
    const subs = confirmed.map(([cid, reason]) => `  - \`${cid}\` - ${reason}`);
    doc.lines[conf.index] = '- **Confirmed equivalents:**';
    doc.lines.splice(conf.next, 0, ...subs);
  }
  doc.insertAfterField(id, 'Confirmed equivalents', [`- **Verdict:** ${decision}`]);
  warnNotPersisted(equivalents(ctx, doc));
  if (decision === 'reject') {
    return failRound(ctx, doc, id, `reviewer rejected: ${critique.join('; ')}`, { critique });
  }
  doc.save();
  const equiv = equivalents(ctx, doc);
  if (equiv.length > waiverCap()) {
    process.stdout.write(
      [`Question: ${equiv.length} confirmed equivalents exceed the cap of ${waiverCap()}`, ...equiv.map((e) => `Equivalent: ${e.id} - ${e.reason}`)].join('\n') + '\n',
    );
    return 6;
  }
  return passRound(ctx, doc, equiv, false);
}

function cap(slug, phase, number, rest) {
  if (rest.length !== 1 || (rest[0] !== 'approve' && rest[0] !== 'decline')) throw new Stop(2, [USAGE], 'stderr');
  const { ctx, id, doc } = loadRound(slug, phase, number);
  const equiv = equivalents(ctx, doc);
  if (fieldValue(doc, id, 'Verdict') !== 'approve' || equiv.length <= waiverCap()) {
    throw new Stop(2, [`round ${id} is not awaiting the cap question`], 'stderr');
  }
  warnNotPersisted(equiv);
  if (rest[0] === 'approve') return passRound(ctx, doc, equiv, true);
  const suffix = `; over-cap equivalents: ${equiv.map((e) => `\`${e.id}\` - ${e.reason}`).join(', ')}`;
  return failRound(ctx, doc, id, 'over-cap equivalents declined', { exhaust: true, suffix });
}

try {
  const { verb, slug, phase, number, rest } = parseArgs(process.argv.slice(2));
  const verbs = { open: () => open(slug, phase, number), check, fail, verdict, cap };
  process.exitCode = verb === 'open' ? open(slug, phase, number) : verbs[verb](slug, phase, number, rest);
} catch (err) {
  if (!(err instanceof Stop)) throw err;
  const out = err.stream === 'stderr' ? process.stderr : process.stdout;
  out.write(`${err.lines.join('\n')}\n`);
  process.exitCode = err.code;
}
