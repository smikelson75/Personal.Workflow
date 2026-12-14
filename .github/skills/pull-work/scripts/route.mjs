// Decides what /work-planner or /pull-work does next: parses the arguments, checks the
// Glossary, selects a Plan, and names the mode. Never writes, stages, or commits a file.
// Exit 0: one JSON line {"command","slug","bug","mode","next"} on stdout.
// Exit 2: a usage line on stderr. Exit 3: lines to print verbatim, then stop.
// Exit 4: one candidate per line, `<slug>\t<Next or "no plan">`, for the plan question.
// Usage: node route.mjs <work-planner|pull-work> [<argument text>...]   (run from the repository root)
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BranchStop, changedPaths, checkHead, folderLines, resumeFromMain, syncMain } from './branch.mjs';
import { landingReady, modifiedProducts } from './land.mjs';
import { codeSpans } from './gate-core.mjs';

const notes = [];

const HERE = dirname(fileURLToPath(import.meta.url));
const USAGE = 'usage: node route.mjs <work-planner|pull-work> [<argument text>...]';
const COMMANDS = ['work-planner', 'pull-work'];
const GLOSSARY = '.workflow/language.md';
const SPECS = '.workflow/specs';
const PLANS = '.workflow/plans';

// A stop: lines for one stream and the exit code.
class Stop {
  constructor(code, lines, stream = 'stdout') {
    this.code = code;
    this.lines = lines;
    this.stream = stream;
  }
}

const specPathOf = (slug) => `${SPECS}/${slug}-spec.md`;
const planPathOf = (slug) => `${PLANS}/${slug}/plan.md`;
const readIfExists = (path) => (existsSync(path) ? readFileSync(path, 'utf8') : null);
const lines = (text) => text.split(/\r?\n/).filter((line) => line !== '');

function runSibling(script, args) {
  const res = spawnSync(process.execPath, [join(HERE, script), ...args], { encoding: 'utf8' });
  if (res.error) throw res.error;
  return res;
}

// Step 1: the sibling parse-args.mjs, which owns the argument grammar and usage lines.
function parseArguments(command, rest) {
  const res = runSibling('parse-args.mjs', ['--command', command, ...rest]);
  if (res.status === 2) throw new Stop(2, lines(res.stderr), 'stderr');
  if (res.status !== 0) throw new Error(`parse-args.mjs failed: ${res.stderr.trim()}`);
  return JSON.parse(res.stdout);
}

// Step 2: the Glossary must exist.
function checkGlossary(command) {
  if (existsSync(GLOSSARY)) return;
  throw new Stop(3, [
    `Missing required Glossary at ${GLOSSARY}. Run /brain-storm to establish it before continuing with /${command}.`,
  ]);
}

// The trimmed text after `- Next:`, or null without a plan or a Next line.
function nextOf(slug) {
  const text = readIfExists(planPathOf(slug));
  if (text === null) return null;
  const line = text.split(/\r?\n/).find((l) => /^- Next:/.test(l));
  return line === undefined ? null : line.replace(/^- Next:/, '').trim();
}

const partsOf = (next) => (next === null ? [] : next.split(';').map((p) => p.trim()));

function hasSpecFiles() {
  return existsSync(SPECS) && readdirSync(SPECS).some((name) => /-spec\.md$/.test(name));
}

function planSlugs() {
  if (!existsSync(PLANS)) return [];
  return readdirSync(PLANS, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(planPathOf(entry.name)))
    .map((entry) => entry.name)
    .sort();
}

function candidateSlugs() {
  const res = runSibling('reconcile-check.mjs', ['candidates']);
  if (res.status !== 0) throw new Error(`reconcile-check.mjs failed: ${res.stderr.trim()}`);
  return lines(res.stdout).map((line) => line.split('\t')[0]).sort();
}

// The landing slug: the lowest modified Product with a Plan, else the lowest spec-only one.
function landingSlug() {
  const slugs = modifiedProducts();
  return slugs.find((s) => existsSync(planPathOf(s))) ?? slugs[0];
}

// Step 3: the argument's slug, or the only candidate; several ask, none stop.
function selectPlan(parsed) {
  if (parsed.slug !== null) return parsed.slug;
  const slugs = parsed.bug !== null ? planSlugs() : candidateSlugs();
  if (slugs.length === 1) return slugs[0];
  if (slugs.length > 1) {
    throw new Stop(4, slugs.map((slug) => `${slug}\t${nextOf(slug) ?? 'no plan'}`));
  }
  if (!hasSpecFiles()) throw new Stop(3, ['No Behavior Spec or Plan found. Run /brain-storm to start.']);
  throw new Stop(3, ['No open Plan: every Plan is complete.']);
}

// 'changed' or 'unchanged' from the sibling reconcile-check.mjs, or 'missing'.
function specStatus(slug) {
  const res = runSibling('reconcile-check.mjs', ['status', slug]);
  if (res.status === 1) return 'missing';
  if (res.status !== 0) throw new Error(`reconcile-check.mjs failed: ${res.stderr.trim()}`);
  return res.stdout.trim();
}

// The selected slug's plan facts; stops when the spec or plan is missing.
function describePlan(slug) {
  const hasPlan = existsSync(planPathOf(slug));
  const hasSpec = existsSync(specPathOf(slug));
  if (!hasPlan && !hasSpec) throw new Stop(3, [`No Behavior Spec or Plan for ${slug}.`]);
  if (!hasPlan) return { slug, hasPlan, next: null, parts: [], spec: 'no plan' };
  const spec = specStatus(slug);
  if (spec === 'missing') throw new Stop(3, [`The spec for ${slug} is missing: run /behavior-spec ${slug}.`]);
  const next = nextOf(slug);
  return { slug, hasPlan, next, parts: partsOf(next), spec };
}

// Card IDs a `PNN S03, S04` part names, with its phase number, or null.
function sliceIdsOf(part) {
  const match = /^P(\d+)\s+(S\d+(?:\s*,\s*S\d+)*)$/.exec(part);
  if (!match) return null;
  return { phase: match[1], ids: match[2].match(/S\d+/g) };
}

// The `- **Kind:**` value of a card's `## SNN` section in phase-NN.md, or null.
function cardKind(slug, phase, id) {
  const text = readIfExists(`${PLANS}/${slug}/phase-${phase}.md`);
  if (text === null) return null;
  let inCard = false;
  for (const line of text.split(/\r?\n/)) {
    if (/^## /.test(line)) inCard = new RegExp(`^## ${id}\\b`).test(line);
    else if (inCard) {
      const match = /^- \*\*Kind:\*\*\s*(\S+)/.exec(line);
      if (match) return match[1];
    }
  }
  return null;
}

// The first setup card a `PNN S..` part of Next names, or null.
function setupCardOf(plan) {
  for (const part of plan.parts) {
    const slices = sliceIdsOf(part);
    if (!slices) continue;
    const id = slices.ids.find((sid) => cardKind(plan.slug, slices.phase, sid) === 'setup');
    if (id) return id;
  }
  return null;
}

const anyPart = (plan, regex) => plan.parts.some((part) => regex.test(part));

// Step 4 for /work-planner: the planning mode, or a stop when nothing is to plan.
function workPlannerMode(plan, parsed) {
  if (plan.hasPlan && plan.spec === 'changed') return 'reconcile';
  if (parsed.bug !== null) {
    if (!plan.hasPlan) throw new Stop(3, [`No Plan for ${plan.slug}: a defect report needs a Plan.`]);
    return 'defect';
  }
  if (!plan.hasPlan) return 'plan';
  if (anyPart(plan, /^blocked S\d+/)) return 'revise';
  if (anyPart(plan, /^phase review P\d+$/)) return 'phase-review';
  if (anyPart(plan, /^plan P\d+$/)) return 'plan';
  if (anyPart(plan, /^carry-forward(?:\s+P\d+)?$/)) return 'carry-forward';
  if (setupCardOf(plan) !== null) return 'setup-build';
  if (plan.next === 'done') throw new Stop(3, [`The ${plan.slug} Plan is complete (Next: done).`]);
  throw new Stop(3, [
    `Nothing to plan for ${plan.slug}: Next: ${plan.next}.`,
    `Continue: run /pull-work ${plan.slug} in a fresh Conversation.`,
  ]);
}

// The first reason planning is due for the plan, or null when execution may proceed.
function planningDueReason(plan) {
  if (!plan.hasPlan) return 'the spec has no Plan';
  if (plan.spec === 'changed') return 'the spec changed since the Plan last reconciled';
  for (const part of plan.parts) {
    if (/^(plan P\d+|phase review P\d+|carry-forward(?:\s+P\d+)?)$/.test(part)) return `Next: ${part}`;
  }
  for (const part of plan.parts) {
    const blocked = /^blocked (S\d+)/.exec(part);
    if (blocked) return `Next: blocked ${blocked[1]}`;
  }
  const setup = setupCardOf(plan);
  if (setup !== null) return `setup Card ${setup} is not built`;
  return null;
}

// Step 3b for /pull-work: a defect report is planned by /work-planner.
function defectRedirect(parsed) {
  const slugPart = parsed.slug !== null ? `${parsed.slug} ` : '';
  throw new Stop(3, [
    'Planning is due: defect report.',
    `Continue: run /work-planner ${slugPart}bug: ${parsed.bug} in a fresh Conversation.`,
  ]);
}

// Step 4 for /pull-work: the execution step.
function pullWorkMode(plan) {
  if (plan.next === 'done' && plan.spec === 'unchanged') {
    throw new Stop(3, [`The ${plan.slug} Plan is complete (Next: done).`]);
  }
  if (plan.parts.some((part) => sliceIdsOf(part) !== null || /^running S\d+/.test(part))) return 'dispatch';
  if (anyPart(plan, /^fixture repair S\d+$/)) return 'fixture-repair';
  if (anyPart(plan, /^gate P\d+$/)) return 'gate';
  if (anyPart(plan, /^review P\d+$/)) return 'review';
  if (anyPart(plan, /^triage P\d+$/)) return 'triage';
  throw new Stop(3, [`Unrecognized Next for ${plan.slug}: ${plan.next ?? 'none'}.`]);
}

// The `## SNN` cards of phase-NN.md as { id, lines }, in file order.
function cardsIn(slug, phase) {
  const text = readIfExists(`${PLANS}/${slug}/phase-${phase}.md`);
  if (text === null) return [];
  const cards = [];
  let current = null;
  for (const line of text.split(/\r?\n/)) {
    if (/^## /.test(line)) {
      const heading = /^## (S\d+)\b/.exec(line);
      current = heading ? { id: heading[1], lines: [] } : null;
      if (current) cards.push(current);
    } else if (current) {
      current.lines.push(line);
    }
  }
  return cards;
}

const cardById = (slug, phase, id) => cardsIn(slug, phase).find((card) => card.id === id) ?? null;

// The backticked paths on a card's `- **<label>:**` line.
function pathsOf(card, label) {
  return card.lines
    .filter((line) => line.startsWith(`- **${label}:**`))
    .flatMap((line) => codeSpans(line));
}

const isSetupCard = (card) => card.lines.some((line) => /^- \*\*Kind:\*\*\s*setup\b/.test(line));

// The highest-numbered phase of the plan as its two-digit text, or null.
function latestPhase(slug) {
  const dir = `${PLANS}/${slug}`;
  if (!existsSync(dir)) return null;
  const numbers = readdirSync(dir)
    .map((name) => /^phase-(\d+)\.md$/.exec(name))
    .filter((match) => match !== null)
    .map((match) => match[1]);
  if (numbers.length === 0) return null;
  return numbers.sort((a, b) => Number(b) - Number(a))[0];
}

// The paths the selected plan expects to change; any other changed path stops the command.
function allowedPaths(command, slug, next) {
  const allowed = [];
  for (const part of partsOf(next)) {
    if (command === 'work-planner') {
      const review = /^phase review P(\d+)$/.exec(part);
      if (review) {
        for (const card of cardsIn(slug, review[1])) allowed.push(...pathsOf(card, 'Acceptance tests'));
      }
      const slices = sliceIdsOf(part);
      if (slices) {
        for (const id of slices.ids) {
          const card = cardById(slug, slices.phase, id);
          if (card !== null && isSetupCard(card)) allowed.push(...pathsOf(card, 'Files'));
        }
      }
    } else if (/^running S\d+/.test(part)) {
      allowed.push(planPathOf(slug));
      const phase = latestPhase(slug);
      for (const id of part.match(/S\d+/g)) {
        const card = phase === null ? null : cardById(slug, phase, id);
        if (card !== null) allowed.push(...pathsOf(card, 'Files'));
      }
    }
  }
  return allowed;
}

const isAllowed = (path, allowed) =>
  allowed.some((entry) => path === entry || (entry.endsWith('/') && path.startsWith(entry)));

// Stops with the changed paths grouped by folder when any changed path is not expected by the plan.
function checkCleanTree(command, slug, next) {
  const changed = changedPaths();
  const allowed = allowedPaths(command, slug, next);
  if (changed.every((path) => isAllowed(path, allowed))) return;
  throw new Stop(3, [
    `Uncommitted changes stop /${command}:`,
    ...folderLines(changed),
    `Commit finished work with /conventional-commit, or set experiments aside with git stash, then rerun /${command}.`,
  ]);
}

function route(argv) {
  const [command, ...rest] = argv;
  if (!COMMANDS.includes(command)) throw new Stop(2, [USAGE], 'stderr');
  const parsed = parseArguments(command, rest);
  checkGlossary(command);
  if (command === 'pull-work' && parsed.bug !== null) defectRedirect(parsed);
  let branch;
  try {
    branch = checkHead(command, parsed.slug);
    const resumed = resumeFromMain(command, parsed.slug);
    if (resumed !== null) {
      branch = resumed;
      notes.push(`Switched to Working Branch ${resumed}.`);
    }
    const merged = syncMain(command, parsed.slug, branch);
    if (merged !== null) notes.push(`Merged main into ${branch} (${merged.slice(0, 7)}).`);
  } catch (err) {
    if (err instanceof BranchStop) throw new Stop(3, err.lines);
    throw err;
  }
  const slug =
    command === 'pull-work' && parsed.slug === null && branch !== 'main' && landingReady()
      ? landingSlug()
      : selectPlan(parsed);
  if (command === 'work-planner') checkCleanTree(command, slug, nextOf(slug));
  const plan = describePlan(slug);
  if (command === 'pull-work') {
    if (branch !== 'main' && landingReady()) {
      checkCleanTree(command, slug, plan.next);
      return { command, slug, bug: parsed.bug, mode: 'landing', next: plan.next };
    }
    const reason = planningDueReason(plan);
    if (reason !== null) {
      throw new Stop(3, [
        `Planning is due for ${slug}: ${reason}.`,
        `Continue: run /work-planner ${slug} in a fresh Conversation.`,
      ]);
    }
    if (branch === 'main' && pullWorkMode(plan) !== null) {
      const phase = /P(\d+)/.exec(plan.next ?? '')?.[1] ?? latestPhase(slug) ?? '01';
      throw new Stop(3, [
        `Active Phase work stops /pull-work on main: ${slug} has Next: ${plan.next}.`,
        `Cut a Working Branch with git switch -c workflow/${slug}-p${phase} off main, then rerun /pull-work ${slug}.`,
      ]);
    }
    checkCleanTree(command, slug, plan.next);
  }
  const mode = command === 'work-planner' ? workPlannerMode(plan, parsed) : pullWorkMode(plan);
  return { command, slug, bug: parsed.bug, mode, next: plan.next };
}

const flushNotes = () => {
  if (notes.length > 0) process.stderr.write(`${notes.join('\n')}\n`);
};

try {
  process.stdout.write(`${JSON.stringify(route(process.argv.slice(2)))}\n`);
  flushNotes();
  process.exitCode = 0;
} catch (err) {
  flushNotes();
  if (!(err instanceof Stop)) throw err;
  const out = err.stream === 'stderr' ? process.stderr : process.stdout;
  if (err.lines.length > 0) out.write(`${err.lines.join('\n')}\n`);
  process.exitCode = err.code;
}
