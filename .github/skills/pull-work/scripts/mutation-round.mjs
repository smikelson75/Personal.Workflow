// Runs the Gate's mutation step and manages the mutation fix round Cards of a phase.
// Exit 0: pass (Brief lines). 1: stopped. 2: usage or a precondition miss, on stderr.
//   3: `Dispatch: SNN`. 4: `Review: SNN`. 5: exhausted. 6: over-cap question.
// Usage: node mutation-round.mjs <open|check|fail|verdict|cap> <slug> <PNN> [options]
//   (run from the repository root)
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readConfig, resolveAddon } from './mutation-contract.mjs';
import { codeSpan, codeSpans, scopeCommand, withTap } from './gate-core.mjs';
import { guardrailBullets, isBreach, stoppedLines } from './mutation-round-core.mjs';
import {
  noCoverageCount,
  noCoverageLines,
  survivorText,
  targetLines as survivorTargetLines,
} from './mutation-result-core.mjs';

const MAX_ROUNDS = 3;
const WAIVER_CAP = 3;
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

function revertAll(keepPrefix = null) {
  for (const path of changedEntries()) {
    if (keepPrefix !== null && path.startsWith(keepPrefix)) continue;
    if (git(['cat-file', '-e', `HEAD:${path}`]).status === 0) {
      git(['restore', '--source=HEAD', '--staged', '--worktree', '--', path]);
    } else {
      git(['rm', '-q', '-f', '--cached', '--ignore-unmatch', '--', path]);
      rmSync(path, { force: true, recursive: true });
    }
  }
}

function roundBase() {
  const dir = mkdtempSync(join(tmpdir(), 'mutation-round-'));
  const index = join(dir, 'index');
  try {
    const env = { ...process.env, GIT_INDEX_FILE: index };
    git(['read-tree', 'HEAD'], { env });
    git(['add', '-A'], { env });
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
    revertAll();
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
  const base = roundBase();
  const crit = Array.isArray(result.critique) ? result.critique : [];

  const card = buildCard({
    phase,
    id,
    round,
    base,
    targetLines: survivorTargetLines(result.survivors),
    noCoverage: noCoverageLines(result.survivors),
    crit,
    unitSuites: result.unitSuites,
    suite,
    oracle,
  });

  const eol = phaseText.includes('\r\n') ? '\r\n' : '\n';
  writeFileSync(file, `${phaseText.replace(/\s+$/, '')}${eol}${eol}${card.join(eol)}${eol}`);
  addPlanRow(planFile, planText, phase, id, round);

  process.stdout.write(`Dispatch: ${id}\n`);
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

// The add-on's Fix-round guardrails for a Project Repo; [] unless the config names an add-on.
function guardrailsFor(root) {
  const config = readConfig(root);
  if (config.kind !== 'addon') return [];
  const addon = resolveAddon(root, config.addon);
  if (addon === null) return [];
  return guardrailBullets(readFileSync(join(addon.dir, 'SKILL.md'), 'utf8'));
}

function buildCard({ phase, id, round, base, targetLines, noCoverage = [], crit, unitSuites, suite, oracle, guardrails = [] }) {
  let done;
  try {
    done = scopeCommand(withTap(firstTick(suite)), unitSuites, { isDir });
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
    ...(crit.length === 0 ? ['- **Critique:** none'] : ['- **Critique:**', ...crit.map((c) => `  - ${c}`)]),
    ...(guardrails.length === 0 ? [] : ['- **Guardrails:**', ...guardrails.map((g) => `  - ${g}`)]),
    '- **Confirmed equivalents:** none',
    `- **Files:** ${unitSuites.map((e) => `edit ${codeSpan(e)}`).join('; ')}`,
    '- **Patterns:** none',
    '- **Decisions:** add or change assertions only in paths matching Files; assert behavior the spec requires, never incidental formatting, ordering, or timing; to claim a target equivalent instead of killing it, end the report with one line per claim: Equivalent: <id> - <reason>; in a Targets line the code after -> replaces the original code',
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

function globRegex(entry) {
  let out = '';
  for (let i = 0; i < entry.length; ) {
    if (entry.startsWith('**/', i)) {
      out += '(?:[^/]+/)*';
      i += 3;
    } else if (entry.startsWith('**', i)) {
      out += '.*';
      i += 2;
    } else if (entry[i] === '*') {
      out += '[^/]*';
      i += 1;
    } else if (entry[i] === '?') {
      out += '[^/]';
      i += 1;
    } else {
      out += entry[i].replace(/[.+^${}()|[\]\\]/g, '\\$&');
      i += 1;
    }
  }
  return new RegExp(`^${out}$`);
}

function matchesFiles(path, entries) {
  return entries.some((entry) => {
    if (/[*?]/.test(entry)) return globRegex(entry).test(path);
    if (!entry.endsWith('/') && !isDir(entry)) return path === entry;
    const folder = entry.replace(/\/+$/, '');
    return path === folder || path.startsWith(`${folder}/`);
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
  for (const path of paths) {
    if (git(['cat-file', '-e', `${base}:${path}`]).status === 0) {
      git(['restore', `--source=${base}`, '--worktree', '--', path]);
    } else {
      rmSync(path, { force: true, recursive: true });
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
  let targets = null;
  let noCoverage = null;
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
    revertAll(`${PLANS}/${ctx.slug}/`);
    const critField = doc.field(id, 'Critique');
    const critLines = critField === null ? [] : critField.subs.map((s) => s.replace(/^\s+- /, '').trim());
    const shown = lastCritique ?? critLines;
    const lastCrit = shown.length > 0 ? shown.join('; ') : 'none';
    const remaining = survivorText(targets, noCoverage, { ticks: true }) || 'none';
    doc.appendToCard(id, [
      `- **Diagnosis:** remaining survivors: ${remaining}; rounds: ${round}; last critique: ${lastCrit}${suffix}`,
    ]);
    doc.save();
    setRowStatus(ctx.planFile, id, 'blocked');
    const planText = readFileSync(ctx.planFile, 'utf8');
    writeFileSync(ctx.planFile, planText.replace(/^- Next:(?:[^\r\n]|\r(?!\n))*/m, `- Next: blocked ${id}`));
    process.stdout.write(
      [
        `Mutation fixes exhausted: ${round} rounds`,
        `Survivors: ${remaining}`,
        `Critique: ${lastCrit}`,
        `Continue: run /work-planner ${ctx.slug} in a fresh Conversation.`,
      ].join('\n') + '\n',
    );
    return 5;
  }
  doc.save();
  setRowCompleted(ctx.planFile, id);

  const next = {
    phase: ctx.phase,
    round: ctx.mine.length + 1,
    id: `S${String(Math.max(0, ...cardIds(doc.lines.join('\n'), /^## S(\d+)\b/).map(Number)) + 1).padStart(2, '0')}`,
    base: roundBase(),
    targetLines: targetLines(targets),
    noCoverage: [...noCoverage],
    crit: critique,
    unitSuites: ticks(doc.field(id, 'Files').line),
    suite: gateValue(doc.lines.join('\n'), 'suite'),
    oracle: ctx.oracles.join('`, `'),
    guardrails,
  };
  const card = buildCard(next);
  const text = readFileSync(ctx.file, 'utf8');
  writeFileSync(ctx.file, `${text.replace(/\s+$/, '')}${doc.eol}${doc.eol}${card.join(doc.eol)}${doc.eol}`);
  addPlanRow(ctx.planFile, readFileSync(ctx.planFile, 'utf8'), ctx.phase, next.id, next.round);
  process.stdout.write(`Dispatch: ${next.id}\n`);
  return 3;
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
  const changed = diff.filter((p) => !p.startsWith(own)).sort();
  const underOracle = (p) => oracles.some((o) => p === o.replace(/\/$/, '') || p.startsWith(`${o.replace(/\/$/, '')}/`));
  const bad = changed.find((p) => p === 'mutation.workflow.json' || underOracle(p) || !matchesFiles(p, entries));
  if (bad !== undefined) {
    return failRound(ctx, doc, id, `changed ${bad} outside unitSuites`, { revert: changed, base });
  }

  const res = spawnSync(process.execPath, [join(HERE, 'mutation-run.mjs'), slug, phase], { encoding: 'utf8' });
  const stdout = res.stdout ?? '';
  if (res.status === 1) {
    const lines = stoppedLines(stdout);
    if (lines.length === 0 || isBreach(lines)) {
      revertAll();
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
  const added = [];
  if (res.status === 0) {
    const lines = stdout.split(/\r?\n/);
    added.push('- **Rerun survivors:** none');
    const summary = lines.find((l) => l.startsWith('Mutation: '));
    if (summary !== undefined) added.push(`- **Rerun summary:** ${summary.slice('Mutation: '.length)}`);
    const log = lines.find((l) => l.startsWith('Mutation log: '));
    if (log !== undefined) added.push(`- **Rerun log:** \`${log.slice('Mutation log: '.length).trim()}\``);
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
    added.push(`- **Rerun survivors:** ${targetIds.length === 0 ? 'none' : targetIds.map((t) => `\`${t}\``).join(', ')}`);
    const ncLines = noCoverageLines(survivors);
    if (ncLines.length > 0) added.push('- **Rerun no coverage:**', ...ncLines);
    added.push(
      `- **Rerun summary:** Mutation: ${config.addon} - ${result.files.length} files, ${killed} killed, ${survived} survived, ${noCoverage} no coverage, score ${score}%`,
    );
    if (typeof result.log === 'string') added.push(`- **Rerun log:** \`${result.log}\``);
  }

  const underTargets = new Set(doc.ids(id, 'Targets'));
  const accepted = claims.filter(([cid]) => underTargets.has(cid));
  for (const [cid] of claims) {
    if (!underTargets.has(cid)) process.stderr.write(`claim ignored: ${cid} is not under Targets of ${id}\n`);
  }
  if (accepted.length > 0) {
    doc.insertAfterField(id, 'Confirmed equivalents', [
      '- **Claims:**',
      ...accepted.map(([cid, reason]) => `  - \`${cid}\` - ${reason}`),
    ]);
  }
  const known = new Map(survivors.map((s) => [s.id, survivorTargetLines([s])[0] ?? `  - \`${s.id}\``]));
  doc.appendToCard(id, added);

  const accounted = new Set(ctx.mine.flatMap((c) => [...doc.ids(c, 'Claims'), ...doc.ids(c, 'Confirmed equivalents')]));
  const unresolved = survivors.filter((s) => s.status !== 'no-coverage' && !accounted.has(s.id)).map((s) => s.id);
  const ncRemain = noCoverageLines(survivors);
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
  const changed = diff.filter((p) => !p.startsWith(own)).sort();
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

// [id, reason] of every confirmed equivalent across this-run Cards.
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
  return out;
}

function fieldValue(doc, id, label) {
  const f = doc.field(id, label);
  return f === null ? null : f.line.slice(`- **${label}:**`.length).trim();
}

function passRound(ctx, doc, equiv, approved) {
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
  const first = doc.ids(ctx.mine[0], 'Targets').length + noCoverageCount(doc.field(ctx.mine[0], 'No coverage')?.subs ?? []);
  out.push(`Mutation fixes: ${ctx.mine.length} rounds, ${first - equiv.length} survivors killed, ${equiv.length} equivalents`);
  for (const [eid, reason] of equiv) out.push(`Equivalent: ${eid} - ${reason}${approved ? ' (Developer-approved)' : ''}`);
  process.stdout.write(`${out.join('\n')}\n`);
  return 0;
}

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
      confirmed.push([value.slice(0, eq), value.slice(eq + 1)]);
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
  if (decision === 'reject') {
    return failRound(ctx, doc, id, `reviewer rejected: ${critique.join('; ')}`, { critique });
  }
  doc.save();
  const equiv = equivalents(ctx, doc);
  if (equiv.length > WAIVER_CAP) {
    process.stdout.write(
      [`Question: ${equiv.length} confirmed equivalents exceed the cap of ${WAIVER_CAP}`, ...equiv.map(([e, r]) => `Equivalent: ${e} - ${r}`)].join('\n') + '\n',
    );
    return 6;
  }
  return passRound(ctx, doc, equiv, false);
}

function cap(slug, phase, number, rest) {
  if (rest.length !== 1 || (rest[0] !== 'approve' && rest[0] !== 'decline')) throw new Stop(2, [USAGE], 'stderr');
  const { ctx, id, doc } = loadRound(slug, phase, number);
  const equiv = equivalents(ctx, doc);
  if (fieldValue(doc, id, 'Verdict') !== 'approve' || equiv.length <= WAIVER_CAP) {
    throw new Stop(2, [`round ${id} is not awaiting the cap question`], 'stderr');
  }
  if (rest[0] === 'approve') return passRound(ctx, doc, equiv, true);
  const suffix = `; over-cap equivalents: ${equiv.map(([e, r]) => `\`${e}\` - ${r}`).join(', ')}`;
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
