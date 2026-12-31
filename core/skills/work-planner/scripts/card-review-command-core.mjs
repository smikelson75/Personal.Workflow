// Every decision of `card-review.mjs`: its five verbs. No file, Git, or process access: the repository is reached only
// through the `port` object that the caller passes.
// read(path, { required: true }) -> text, or the error of the read for a file that cannot be read; read(path) -> text or
// null; exists(path); digest(text) and fileDigest(path) -> SHA-256 hex, null for a file that
// cannot be read; readState(slug, phase) -> the saved text or ''; writeState(slug, phase, text), nothing when Git gives
// no path; slowTests() -> what `readSlowTests` returns; specCommit(slug) -> the sha or ''; ignoresCase(); lintSetup();
// oldLint(paths, options); expand(paths, ignoreCase) -> what `lintPaths` returns; moduleFacts(slug, phase, ids);
// mapProblems(slug, phase, { phaseText, setup }) -> what `headerProblems` returns.
import { isAutonomousFix } from '../../pull-work/scripts/added-lint-core.mjs';
import { foldPath } from '../../pull-work/scripts/gate-core.mjs';
import { cardSection } from '../../pull-work/scripts/lint-exception-core.mjs';
import { fromRoot } from '../../pull-work/scripts/lint-paths-core.mjs';
import { stopLines } from '../../pull-work/scripts/lint-stop-core.mjs';
import { entryKey, entryLine, withoutTaken } from '../../pull-work/scripts/old-lint-core.mjs';
import { parseCards } from '../../pull-work/scripts/own-tests-core.mjs';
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
import { isUnitSuite, selectEntries } from './slow-tests-core.mjs';

const USAGE = [
  'usage: node card-review.mjs <report <slug> <PNN> <report-file> <SNN>... [--recheck]|due <slug> <PNN> [--setup]|record <slug> <PNN> <SNN>...|ready <slug> <PNN> [--setup]>',
  '       node card-review.mjs old <slug> <PNN> [--setup]',
].join('\n');

const SLUG = /^[a-z0-9][a-z0-9-]*$/;
const PHASE = /^P\d{2,}$/;
const CARD_ID = /^S\d{2,}$/;

const stop = (text) => ({ code: 3, line: `card-review: ${text}` });
const splitLines = (text) => text.split('\n').map((l) => l.replace(/\r$/, ''));

// The lines that a usable report prints: the ignored ones, then the findings, or that there is none.
function reportLines({ ignored, findings }, ids, recheck) {
  if (!recheck) return [...ignored, ...(findings.length === 0 ? ['Faults: none'] : findings)];
  const texts = findings.length === 0 ? ['no fault'] : findings;
  return [...ignored, ...texts.map((text) => `Recheck: ${ids[0]} - ${text}`)];
}

function report(port, { slug, phase }, { reportFile, ids, recheck }) {
  const phaseFile = `.workflow/plans/${slug}/phase-${phase.slice(1)}.md`;
  if (!port.exists(phaseFile)) return stop(`no phase file ${phaseFile}`);
  const phaseText = port.read(phaseFile, { required: true });
  const specFile = `.workflow/specs/${slug}-spec.md`;
  if (!port.exists(specFile)) return stop(`no spec file ${specFile}`);
  const specLines = splitLines(port.read(specFile, { required: true }));
  for (const id of ids) {
    if (cardFields(phaseText, id) === null) return stop(`no Card ${id} in ${phaseFile}`);
  }
  if (!port.exists(reportFile)) return stop(`no report file ${reportFile}`);
  const linesOf = (source) => {
    if (source.card) return cardLines(phaseText, source.card);
    if (source.spec) return specLines;
    const text = port.read(source.path);
    return text === null ? null : splitLines(text);
  };
  const result = readReport(port.read(reportFile, { required: true }), { ids, linesOf, specPath: specFile });
  if (!result.ok) return { code: 1, line: `Card Check report unusable: ${result.cause}` };

  saveState(port, { slug, phase }, { phaseText, ids, findings: result.findings });

  return { code: 0, line: reportLines(result, ids, recheck).join('\n') };
}

function currentCard(port, phaseText, { id, spec }) {
  const fields = cardFields(phaseText, id);
  const files = {};
  for (const path of namedPaths(fields)) files[path] = port.fileDigest(path);
  return { text: port.digest(checkedText(fields)), spec, files };
}

// { presented, phaseText, planText } of the phase's `planned` Cards, only the setup ones with `setup`; else a stop.
function presentedCards(port, { slug, phase, setup }) {
  const planFile = `.workflow/plans/${slug}/plan.md`;
  const phaseFile = `.workflow/plans/${slug}/phase-${phase.slice(1)}.md`;
  const planText = port.exists(planFile) ? port.read(planFile, { required: true }) : '';
  const planned = plannedCards(planText, phase);
  if (planned === null) return stop(`no ${phase} slices in ${planFile}`);
  const phaseText = port.exists(phaseFile) ? port.read(phaseFile, { required: true }) : '';
  for (const id of planned) {
    if (cardLines(phaseText, id) === null) return stop(`no Card ${id} in ${phaseFile}`);
  }
  const isSetup = (id) => cardLines(phaseText, id).some((l) => /^- \*\*Kind:\*\*\s*setup\s*$/.test(l));
  return { presented: setup ? planned.filter(isSetup) : planned, phaseText, planText };
}

const loadState = (port, slug, phase) => readState(port.readState(slug, phase));

function due(port, { slug, phase, setup }) {
  const cards = presentedCards(port, { slug, phase, setup });
  if (cards.code !== undefined) return cards;
  const { presented, phaseText } = cards;
  const spec = port.specCommit(slug);
  const state = loadState(port, slug, phase);
  const needed = presented.filter((id) => isDue(state.cards[id], currentCard(port, phaseText, { id, spec })));
  const out = [`Check due: ${needed.length > 0 ? needed.join(', ') : 'none'}`];
  const check = headerCheck(phaseText);
  for (const sub of check ? check.subs : []) {
    out.push(`Unresolved: ${sub}`);
    const who = /^(S\d{2,}): disputed\b/.exec(sub);
    if (who) out.push(...state.findings.filter((f) => f.startsWith(`Fault: ${who[1]} `)));
  }
  return { code: 0, line: out.join('\n') };
}

function saveState(port, { slug, phase }, { phaseText, ids, findings }) {
  const state = loadState(port, slug, phase);
  const spec = port.specCommit(slug);
  const cards = {};
  for (const id of ids) cards[id] = currentCard(port, phaseText, { id, spec });
  const merged = mergeState(state, { ids, cards, findings });
  port.writeState(slug, phase, `${JSON.stringify(merged)}\n`);
}

function record(port, { slug, phase }, ids) {
  const phaseFile = `.workflow/plans/${slug}/phase-${phase.slice(1)}.md`;
  if (!port.exists(phaseFile)) return stop(`no phase file ${phaseFile}`);
  const phaseText = port.read(phaseFile, { required: true });
  for (const id of ids) {
    if (cardFields(phaseText, id) === null) return stop(`no Card ${id} in ${phaseFile}`);
  }
  if (Object.keys(loadState(port, slug, phase).cards).length === 0)
    return stop(`no usable report for ${slug} ${phase}`);
  saveState(port, { slug, phase }, { phaseText, ids, findings: [] });
  return { code: 0, line: `Recorded: ${ids.join(', ')}` };
}

// The first word after `- Lane:` in the plan text, or an empty string.
const laneOf = (planText) => /^- Lane:[ \t]*(\S*)/m.exec(planText)?.[1] ?? '';

// The problems of the Walking skeleton, then those of the move Cards. A Slow Test List that is missing or not valid
// has no `waiting` file.
function shapeProblems(port, slug, { presented, phaseText, planText }) {
  const lane = laneOf(planText);
  const ignoreCase = port.ignoresCase();
  const { entries = [], oracles } = port.slowTests();
  const textOf = (path) => port.read(path);
  const own = { oracles: oracles.filter((plan) => plan.slug === slug), ignoreCase };
  const waiting = selectEntries(entries, { ...own, product: slug, state: 'waiting' }).map((entry) => entry.path);
  const isSuite = (path) => isUnitSuite(path, own);
  return [
    ...cutProblems(phaseText, { lane, ignoreCase }),
    ...moveCardProblems(phaseText, { presented, lane, waiting, textOf, isSuite, ignoreCase }),
  ];
}

function ready(port, { slug, phase, setup }) {
  const found = presentedCards(port, { slug, phase, setup });
  if (found.code !== undefined) return found;
  const { presented, phaseText } = found;
  if (presented.length === 0) return stop(`no planned Card in ${slug} ${phase}`);
  const spec = port.specCommit(slug);
  const state = loadState(port, slug, phase);
  const unchecked = presented.filter((id) => isDue(state.cards[id], currentCard(port, phaseText, { id, spec })));
  const lineAt = (path, n) => {
    const text = port.read(path);
    return text === null ? null : (splitLines(text)[n - 1] ?? null);
  };
  const lint = lintProblems(port, { slug, phase }, found);
  if (lint.code !== undefined) return lint;
  const modules = setup ? { problems: [] } : moduleLineProblems(port, { slug, phase }, found);
  if (modules.code !== undefined) return modules;
  const problems = [
    ...(setup ? [] : sweepProblems(phaseText)),
    ...modules.problems,
    ...(setup ? [] : shapeProblems(port, slug, found)),
    ...lint.problems,
    ...checkProblems(phaseText, { presented, unchecked, lineAt }),
    ...port.mapProblems(slug, phase, { phaseText, setup }),
  ];
  if (problems.length > 0) return { code: 1, line: problems.join('\n') };
  return { code: 0, line: `Checkpoint ready: ${presented.join(', ')}` };
}

// The presented Cards without the fix Cards that `/pull-work` added.
const withoutAutonomousFixes = (presented, phaseText) =>
  presented.filter((id) => !isAutonomousFix(cardSection(phaseText, id) ?? ''));

// The `Modules:` problems of the presented Cards; else a stop.
function moduleLineProblems(port, { slug, phase }, { presented, phaseText }) {
  const ids = withoutAutonomousFixes(presented, phaseText);
  const facts = port.moduleFacts(slug, phase, ids);
  if (facts.stopped !== undefined) return stop(facts.stopped);
  const ignoreCase = port.ignoresCase();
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
function cardErrors(port, { slug, phase, options }, { presented, phaseText, planText }) {
  const cards = parseCards(phaseText);
  const ignoreCase = port.ignoresCase();
  const planned = withoutAutonomousFixes(presented, phaseText);
  const edits = planned.map((id) => {
    const { files, created, deleted } = cards.find((card) => card.id === id);
    return { id, paths: files.filter((path) => !created.includes(path) && !deleted.includes(path)) };
  });
  const outcome = port.oldLint(
    edits.flatMap((edit) => edit.paths),
    options,
  );
  if (outcome.stopped !== undefined) return { code: 3, line: stopLines(outcome, 'work-planner', slug).join('\n') };

  const approved = approvedCards(planText, phase);
  const taken = cards.filter((card) => approved.includes(card.id)).flatMap((card) => card.lintFixes);
  const entries = withoutTaken(outcome.entries, taken, ignoreCase);
  const keyOf = (path) => foldPath(fromRoot(path), ignoreCase);
  const held = edits.map(({ id, paths }) => {
    const keys = new Set(port.expand(paths, ignoreCase).map(keyOf));
    return { id, paths: entries.map((entry) => entry.path).filter((path) => keys.has(keyOf(path))) };
  });
  return { cards, entries, held };
}

// The `Old lint errors:` problems of the presented Cards, none without a Lint Config; else a stop.
function lintProblems(port, { slug, phase }, found) {
  if (port.lintSetup() === null) return { problems: [] };
  const errors = cardErrors(port, { slug, phase }, found);
  if (errors.code !== undefined) return errors;
  const cards = errors.held.map(({ id, paths }) => {
    const card = errors.cards.find((other) => other.id === id);
    const cleanup = card.kind === 'fix' && card.restores.startsWith('cleanup');
    return { id, paths, fixes: card.lintFixes, cleanup, depends: allDepends(errors.cards, id) };
  });
  const entries = errors.entries.map((entry) => ({ key: entryKey(entry), path: entry.path }));
  return { problems: oldLintProblems(found.phaseText, { entries, cards }) };
}

function old(port, { slug, phase, setup }) {
  if (port.lintSetup() === null) return { code: 0 };
  const found = presentedCards(port, { slug, phase, setup });
  if (found.code !== undefined) return found;
  const errors = cardErrors(port, { slug, phase, options: { automatic: true } }, found);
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
function phaseVerb(run, port, [slug, phase, ...extra]) {
  const ok = isPhase(slug, phase) && extra.length <= 1 && extra.every((a) => a === '--setup');
  return ok ? run(port, { slug, phase, setup: extra.length === 1 }) : { code: 2 };
}

function recordVerb(port, [slug, phase, ...ids]) {
  return isPhase(slug, phase) && areCardIds(ids) ? record(port, { slug, phase }, ids) : { code: 2 };
}

function reportVerb(port, [slug, phase, reportFile, ...rest]) {
  const recheck = rest.includes('--recheck');
  const ids = rest.filter((a) => a !== '--recheck');
  const ok = isPhase(slug, phase) && reportFile !== undefined && areCardIds(ids) && (!recheck || ids.length === 1);
  return ok ? report(port, { slug, phase }, { reportFile, ids, recheck }) : { code: 2 };
}

function runVerb([verb, ...args], port) {
  if (verb === 'due') return phaseVerb(due, port, args);
  if (verb === 'old') return phaseVerb(old, port, args);
  if (verb === 'ready') return phaseVerb(ready, port, args);
  if (verb === 'record') return recordVerb(port, args);
  return verb === 'report' ? reportVerb(port, args) : { code: 2 };
}

// Runs one command line of `card-review.mjs` (the words after the script name) against `port`, and returns the exit
// code and the whole stdout and stderr text.
export function cardReview(args, port) {
  const { code, line } = runVerb(args, port);
  if (code === 2) return { code, stdout: '', stderr: `${USAGE}\n` };
  return { code, stdout: line === undefined ? '' : `${line}\n`, stderr: '' };
}
