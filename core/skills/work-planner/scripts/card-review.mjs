// Checks a card-reviewer report, prints its findings, and saves which Cards were checked; `old` prints the old lint
// errors of the files that the presented Cards edit.
// Exit 0: usable. Exit 1: unusable. Exit 2: usage on stderr. Exit 3: stop line.
// Usage: node card-review.mjs report <slug> <PNN> <report-file> <SNN>... [--recheck]   (run from the repository root)
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isAutonomousFix } from '../../pull-work/scripts/added-lint-core.mjs';
import { foldPath } from '../../pull-work/scripts/gate-core.mjs';
import { cardSection } from '../../pull-work/scripts/lint-exception-core.mjs';
import { fromRoot, ignoresCase, lintPaths } from '../../pull-work/scripts/lint-paths.mjs';
import { lintSetup, stopLines } from '../../pull-work/scripts/lint-run.mjs';
import { entryKey, entryLine, withoutTaken } from '../../pull-work/scripts/old-lint-core.mjs';
import { oldLint } from '../../pull-work/scripts/old-lint.mjs';
import { parseCards } from '../../pull-work/scripts/own-tests-core.mjs';
import { moduleFacts } from '../../pull-work/scripts/public-functions.mjs';
import {
  allDepends,
  cardFields,
  cardLines,
  checkProblems,
  checkedText,
  headerCheck,
  isDue,
  mergeState,
  namedPaths,
  oldLintProblems,
  plannedCards,
  readReport,
  readState,
  sweepProblems,
} from './card-review-core.mjs';
import { modulesProblems } from './modules-line-core.mjs';
import { moveCardProblems } from './move-cards-core.mjs';
import { cutProblems } from './phase-cut-core.mjs';
import { headerProblems } from './product-map.mjs';
import { isUnitSuite, selectEntries } from './slow-tests-core.mjs';
import { readSlowTests } from './slow-tests.mjs';

const USAGE = [
  'usage: node card-review.mjs <report <slug> <PNN> <report-file> <SNN>... [--recheck]|due <slug> <PNN> [--setup]|record <slug> <PNN> <SNN>...|ready <slug> <PNN> [--setup]>',
  '       node card-review.mjs old <slug> <PNN> [--setup]',
].join('\n');

const SLUG = /^[a-z0-9][a-z0-9-]*$/;
const PHASE = /^P\d{2,}$/;
const CARD_ID = /^S\d{2,}$/;

const stop = (text) => ({ code: 3, line: `card-review: ${text}` });
const sha = (data) => createHash('sha256').update(data).digest('hex');
const splitLines = (text) => text.split('\n').map((l) => l.replace(/\r$/, ''));

function git(...args) {
  const res = spawnSync('git', args, { encoding: 'utf8' });
  return res.status === 0 ? res.stdout.trim() : null;
}

// The lines that a usable report prints: the ignored ones, then the findings, or that there is none.
function reportLines({ ignored, findings }, ids, recheck) {
  if (!recheck) return [...ignored, ...(findings.length === 0 ? ['Faults: none'] : findings)];
  const texts = findings.length === 0 ? ['no fault'] : findings;
  return [...ignored, ...texts.map((text) => `Recheck: ${ids[0]} - ${text}`)];
}

function report({ slug, phase }, reportFile, { ids, recheck }) {
  const phaseFile = `.workflow/plans/${slug}/phase-${phase.slice(1)}.md`;
  if (!existsSync(phaseFile)) return stop(`no phase file ${phaseFile}`);
  const phaseText = readFileSync(phaseFile, 'utf8');
  const specFile = `.workflow/specs/${slug}-spec.md`;
  if (!existsSync(specFile)) return stop(`no spec file ${specFile}`);
  const specLines = splitLines(readFileSync(specFile, 'utf8'));
  for (const id of ids) {
    if (cardFields(phaseText, id) === null) return stop(`no Card ${id} in ${phaseFile}`);
  }
  if (!existsSync(reportFile)) return stop(`no report file ${reportFile}`);
  const linesOf = (source) => {
    if (source.card) return cardLines(phaseText, source.card);
    if (source.spec) return specLines;
    try {
      return splitLines(readFileSync(source.path, 'utf8'));
    } catch {
      return null;
    }
  };
  const result = readReport(readFileSync(reportFile, 'utf8'), { ids, linesOf, specPath: specFile });
  if (!result.ok) return { code: 1, line: `Card Check report unusable: ${result.cause}` };

  saveState({ slug, phase }, { phaseText, ids, findings: result.findings });

  return { code: 0, line: reportLines(result, ids, recheck).join('\n') };
}

function currentCard(phaseText, id, spec) {
  const fields = cardFields(phaseText, id);
  const files = {};
  for (const path of namedPaths(fields)) {
    try {
      files[path] = sha(readFileSync(path));
    } catch {
      files[path] = null;
    }
  }
  return { text: sha(checkedText(fields)), spec, files };
}

// { presented, phaseText, planText } of the phase's `planned` Cards, only the setup ones with `setup`; else a stop.
function presentedCards(slug, phase, setup) {
  const planFile = `.workflow/plans/${slug}/plan.md`;
  const phaseFile = `.workflow/plans/${slug}/phase-${phase.slice(1)}.md`;
  const planText = existsSync(planFile) ? readFileSync(planFile, 'utf8') : '';
  const planned = plannedCards(planText, phase);
  if (planned === null) return stop(`no ${phase} slices in ${planFile}`);
  const phaseText = existsSync(phaseFile) ? readFileSync(phaseFile, 'utf8') : '';
  for (const id of planned) {
    if (cardLines(phaseText, id) === null) return stop(`no Card ${id} in ${phaseFile}`);
  }
  const isSetup = (id) => cardLines(phaseText, id).some((l) => /^- \*\*Kind:\*\*\s*setup\s*$/.test(l));
  return { presented: setup ? planned.filter(isSetup) : planned, phaseText, planText };
}

function due(slug, phase, setup) {
  const cards = presentedCards(slug, phase, setup);
  if (cards.code !== undefined) return cards;
  const { presented, phaseText } = cards;
  const specFile = `.workflow/specs/${slug}-spec.md`;
  const spec = git('log', '--no-show-signature', '--no-follow', '-1', '--format=%H', '--', specFile) ?? '';
  const statePath = git('rev-parse', '--git-path', `workflow-core/card-check/${slug}-${phase}.json`);
  let text = '';
  if (statePath !== null) {
    try {
      text = readFileSync(resolve(statePath), 'utf8');
    } catch {
      // missing state reads as empty
    }
  }
  const state = readState(text);
  const needed = presented.filter((id) => isDue(state.cards[id], currentCard(phaseText, id, spec)));
  const out = [`Check due: ${needed.length > 0 ? needed.join(', ') : 'none'}`];
  const check = headerCheck(phaseText);
  for (const sub of check ? check.subs : []) {
    out.push(`Unresolved: ${sub}`);
    const who = /^(S\d{2,}): disputed\b/.exec(sub);
    if (who) out.push(...state.findings.filter((f) => f.startsWith(`Fault: ${who[1]} `)));
  }
  return { code: 0, line: out.join('\n') };
}

function saveState({ slug, phase }, { phaseText, ids, findings }) {
  const statePath = git('rev-parse', '--git-path', `workflow-core/card-check/${slug}-${phase}.json`);
  if (statePath === null) return;
  const file = resolve(statePath);
  let text = '';
  try {
    text = readFileSync(file, 'utf8');
  } catch {
    // missing state reads as empty
  }
  const spec =
    git('log', '--no-show-signature', '--no-follow', '-1', '--format=%H', '--', `.workflow/specs/${slug}-spec.md`) ??
    '';
  const cards = {};
  for (const id of ids) cards[id] = currentCard(phaseText, id, spec);
  const merged = mergeState(readState(text), { ids, cards, findings });
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(merged)}\n`);
}

function loadState(slug, phase) {
  const statePath = git('rev-parse', '--git-path', `workflow-core/card-check/${slug}-${phase}.json`);
  let text = '';
  if (statePath !== null) {
    try {
      text = readFileSync(resolve(statePath), 'utf8');
    } catch {
      // missing state reads as empty
    }
  }
  return readState(text);
}

function record(slug, phase, ids) {
  const phaseFile = `.workflow/plans/${slug}/phase-${phase.slice(1)}.md`;
  if (!existsSync(phaseFile)) return stop(`no phase file ${phaseFile}`);
  const phaseText = readFileSync(phaseFile, 'utf8');
  for (const id of ids) {
    if (cardFields(phaseText, id) === null) return stop(`no Card ${id} in ${phaseFile}`);
  }
  if (Object.keys(loadState(slug, phase).cards).length === 0) return stop(`no usable report for ${slug} ${phase}`);
  saveState({ slug, phase }, { phaseText, ids, findings: [] });
  return { code: 0, line: `Recorded: ${ids.join(', ')}` };
}

// The first word after `- Lane:` in the plan text, or an empty string.
const laneOf = (planText) => /^- Lane:[ \t]*(\S*)/m.exec(planText)?.[1] ?? '';

// The text of a file, or null when it cannot be read.
function textOf(path) {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return null;
  }
}

// The problems of the Walking skeleton, then those of the move Cards. A Slow Test List that is missing or not valid
// has no `waiting` file.
function shapeProblems(slug, { presented, phaseText, planText }) {
  const lane = laneOf(planText);
  const ignoreCase = ignoresCase(process.cwd());
  const { entries = [], oracles } = readSlowTests();
  const own = { oracles: oracles.filter((plan) => plan.slug === slug), ignoreCase };
  const waiting = selectEntries(entries, { ...own, product: slug, state: 'waiting' }).map((entry) => entry.path);
  const isSuite = (path) => isUnitSuite(path, own);
  return [
    ...cutProblems(phaseText, { lane, ignoreCase }),
    ...moveCardProblems(phaseText, { presented, lane, waiting, textOf, isSuite, ignoreCase }),
  ];
}

function ready(slug, phase, setup) {
  const found = presentedCards(slug, phase, setup);
  if (found.code !== undefined) return found;
  const { presented, phaseText } = found;
  if (presented.length === 0) return stop(`no planned Card in ${slug} ${phase}`);
  const spec =
    git('log', '--no-show-signature', '--no-follow', '-1', '--format=%H', '--', `.workflow/specs/${slug}-spec.md`) ??
    '';
  const state = loadState(slug, phase);
  const unchecked = presented.filter((id) => isDue(state.cards[id], currentCard(phaseText, id, spec)));
  const lineAt = (path, n) => {
    try {
      return splitLines(readFileSync(path, 'utf8'))[n - 1] ?? null;
    } catch {
      return null;
    }
  };
  const lint = lintProblems(slug, phase, found);
  if (lint.code !== undefined) return lint;
  const modules = setup ? { problems: [] } : moduleLineProblems(slug, phase, found);
  if (modules.code !== undefined) return modules;
  const problems = [
    ...(setup ? [] : sweepProblems(phaseText)),
    ...modules.problems,
    ...(setup ? [] : shapeProblems(slug, found)),
    ...lint.problems,
    ...checkProblems(phaseText, { presented, unchecked, lineAt }),
    ...headerProblems(slug, phase, { phaseText, setup }),
  ];
  if (problems.length > 0) return { code: 1, line: problems.join('\n') };
  return { code: 0, line: `Checkpoint ready: ${presented.join(', ')}` };
}

// The presented Cards without the fix Cards that `/pull-work` added.
const withoutAutonomousFixes = (presented, phaseText) =>
  presented.filter((id) => !isAutonomousFix(cardSection(phaseText, id) ?? ''));

// The `Modules:` problems of the presented Cards; else a stop.
function moduleLineProblems(slug, phase, { presented, phaseText }) {
  const ids = withoutAutonomousFixes(presented, phaseText);
  const facts = moduleFacts(slug, phase, ids);
  if (facts.stopped !== undefined) return stop(facts.stopped);
  const ignoreCase = ignoresCase(process.cwd());
  return { problems: modulesProblems(phaseText, { presented: ids, ...facts, ignoreCase }) };
}

const APPROVED = ['ready', 'in progress', 'blocked'];

// The IDs of the phase's slice table whose Card is approved and unfinished.
function approvedCards(planText, phase) {
  const lines = splitLines(planText);
  const start = lines.findIndex((l) => l.trim() === `## ${phase} slices`);
  const ids = [];
  for (const line of lines.slice(start + 1)) {
    if (line.startsWith('## ')) break;
    const row = /^\|\s*(S\d+)\s*\|.*\|\s*([^|]*?)\s*\|\s*$/.exec(line);
    if (row && APPROVED.includes(row[2])) ids.push(row[1]);
  }
  return ids;
}

// The old lint errors in the files that the presented Cards edit, without those that an approved Card takes, and the
// entry paths each presented Card edits; else a stop. A fix Card that `/pull-work` added is left out.
function cardErrors(slug, phase, { presented, phaseText, planText }, options) {
  const root = process.cwd();
  const cards = parseCards(phaseText);
  const ignoreCase = ignoresCase(root);
  const planned = withoutAutonomousFixes(presented, phaseText);
  const edits = planned.map((id) => {
    const { files, created, deleted } = cards.find((card) => card.id === id);
    return { id, paths: files.filter((path) => !created.includes(path) && !deleted.includes(path)) };
  });
  const outcome = oldLint(
    root,
    edits.flatMap((edit) => edit.paths),
    options,
  );
  if (outcome.stopped !== undefined) return { code: 3, line: stopLines(outcome, 'work-planner', slug).join('\n') };

  const approved = approvedCards(planText, phase);
  const taken = cards.filter((card) => approved.includes(card.id)).flatMap((card) => card.lintFixes);
  const entries = withoutTaken(outcome.entries, taken, ignoreCase);
  const keyOf = (path) => foldPath(fromRoot(path), ignoreCase);
  const held = edits.map(({ id, paths }) => {
    const keys = new Set(lintPaths(root, paths, ignoreCase).map(keyOf));
    return { id, paths: entries.map((entry) => entry.path).filter((path) => keys.has(keyOf(path))) };
  });
  return { cards, entries, held };
}

// The `Old lint errors:` problems of the presented Cards, none without a Lint Config; else a stop.
function lintProblems(slug, phase, found) {
  if (lintSetup(process.cwd()) === null) return { problems: [] };
  const errors = cardErrors(slug, phase, found);
  if (errors.code !== undefined) return errors;
  const cards = errors.held.map(({ id, paths }) => {
    const card = errors.cards.find((other) => other.id === id);
    const cleanup = card.kind === 'fix' && card.restores.startsWith('cleanup');
    return { id, paths, fixes: card.lintFixes, cleanup, depends: allDepends(errors.cards, id) };
  });
  const entries = errors.entries.map((entry) => ({ key: entryKey(entry), path: entry.path }));
  return { problems: oldLintProblems(found.phaseText, { entries, cards }) };
}

function old(slug, phase, setup) {
  if (lintSetup(process.cwd()) === null) return { code: 0 };
  const found = presentedCards(slug, phase, setup);
  if (found.code !== undefined) return found;
  const errors = cardErrors(slug, phase, found, { automatic: true });
  if (errors.code !== undefined) return errors;

  const { entries, held } = errors;
  const lines = entries.map((entry) => {
    const editors = held.filter(({ paths }) => paths.includes(entry.path)).map(({ id }) => id);
    const automatic = entry.automatic ? ' (automatic)' : '';
    return `Old lint error: ${entryLine(entry)}${automatic} - edited by ${editors.join(', ')}`;
  });
  const files = new Set(entries.map((entry) => entry.path)).size;
  lines.push(`Old lint checked: ${entries.length} errors in ${files} files`);
  return { code: 0, line: lines.join('\n') };
}

const isPhase = (slug, phase) => SLUG.test(slug ?? '') && PHASE.test(phase ?? '');
const areCardIds = (ids) => ids.length > 0 && ids.every((id) => CARD_ID.test(id));

// `due`, `old` and `ready`: <slug> <PNN> [--setup].
function phaseVerb(run, [slug, phase, ...extra]) {
  const ok = isPhase(slug, phase) && extra.length <= 1 && extra.every((a) => a === '--setup');
  return ok ? run(slug, phase, extra.length === 1) : { code: 2 };
}

function recordVerb([slug, phase, ...ids]) {
  return isPhase(slug, phase) && areCardIds(ids) ? record(slug, phase, ids) : { code: 2 };
}

function reportVerb([slug, phase, file, ...rest]) {
  const recheck = rest.includes('--recheck');
  const ids = rest.filter((a) => a !== '--recheck');
  const ok = isPhase(slug, phase) && file !== undefined && areCardIds(ids) && (!recheck || ids.length === 1);
  return ok ? report({ slug, phase }, file, { ids, recheck }) : { code: 2 };
}

function runCli([verb, ...args]) {
  if (verb === 'due') return phaseVerb(due, args);
  if (verb === 'old') return phaseVerb(old, args);
  if (verb === 'ready') return phaseVerb(ready, args);
  if (verb === 'record') return recordVerb(args);
  return verb === 'report' ? reportVerb(args) : { code: 2 };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { code, line } = runCli(process.argv.slice(2));
  if (code === 2) process.stderr.write(`${USAGE}\n`);
  else if (line !== undefined) process.stdout.write(`${line}\n`);
  process.exitCode = code;
}
