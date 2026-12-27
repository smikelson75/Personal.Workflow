#!/usr/bin/env node
// Command line of the focused lint check. Exit 0: pass; 1: misses; 2: usage error on stderr; 3: stop on stdout.
// Usage: node focused-lint.mjs ready work-planner|pull-work <slug>   (run from the repository root)
//        node focused-lint.mjs check|fix <slug> <PNN> <SNN> [--engineer senior]
//        node focused-lint.mjs format <slug> <PNN> <SNN>
//        node focused-lint.mjs settings work-planner|pull-work <slug> <path>...
//        node focused-lint.mjs old work-planner|pull-work <slug> <path>...
//        node focused-lint.mjs tests check|fix <slug> <PNN> <SNN>
//        node focused-lint.mjs remind
//        node focused-lint.mjs record <slug> <PNN> <SNN> [--stop]
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { addedMisses, isAutonomousFix } from './added-lint-core.mjs';
import { missLines } from './lint-core.mjs';
import { cardSection, exceptionMisses, readExceptionPlan, settingsHits } from './lint-exception-core.mjs';
import { formatCard } from './lint-format.mjs';
import { ignoresCase, lintPaths } from './lint-paths.mjs';
import { baseline, headResult, recordCheck, recordStop } from './lint-record.mjs';
import { LINT_CONFIG_FILE, lintSetup, runLint, setupStop, stopLines } from './lint-run.mjs';
import { lintTests } from './lint-tests.mjs';
import { readStack } from './mutation-contract.mjs';
import { entryLine } from './old-lint-core.mjs';
import { oldLint } from './old-lint.mjs';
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

const print = (code, lines) => {
  if (lines.length > 0) process.stdout.write(`${lines.join('\n')}\n`);
  return code;
};

const usage = () => {
  process.stderr.write(`${USAGE}\n`);
  return 2;
};

function ready(args) {
  const [command, slug] = args;
  if (args.length !== 2 || !COMMANDS.includes(command) || !SLUG.test(slug)) return usage();
  const lines = setupStop(process.cwd(), command, slug);
  return lines === null ? 0 : print(3, lines);
}

// Starts no process: prints the reminder only for a node-esm repository without a Lint Config.
function remind(args) {
  if (args.length !== 0) return usage();
  const root = process.cwd();
  if (existsSync(join(root, LINT_CONFIG_FILE))) return 0;
  if (!readStack(root).ids.includes('node-esm')) return 0;
  return print(0, [REMINDER]);
}

function readText(path) {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return '';
  }
}

function format(root, slug, card) {
  const command = card.kind === 'setup' ? 'work-planner' : 'pull-work';
  const { code, lines } = formatCard(root, { slug, id: card.id, files: card.files, command });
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
function findCard(slug, phase, id) {
  const file = `.workflow/plans/${slug}/phase-${phase.slice(1)}.md`;
  const phaseText = readText(file);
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
function addedLines(root, { paths, result, plan, engineer, ignoreCase }) {
  const { errors, unformatted, exceptions } = result;
  const found = errors.length + unformatted.length + exceptions.length;
  const head = found > 0 ? headResult(root, paths, ignoreCase) : { result: { ...result, exceptions: [] } };
  if (head.stopped !== undefined) return head;
  const before = head.result.exceptions;
  const locked = result.files;
  const exceptionLines = exceptionMisses({ ...result, plan, before, engineer, ignoreCase, locked });
  return { misses: [...missLines(addedMisses(result, head.result, ignoreCase)), ...exceptionLines] };
}

// The miss lines of every other Card, or { stopped: <cause> }.
function allLines(root, { paths, result, plan, engineer, ignoreCase }) {
  const head = baseline(root, paths, result, ignoreCase);
  if (head.stopped !== undefined) return head;
  const exceptionLines = exceptionMisses({ ...result, plan, before: head.before, engineer, ignoreCase });
  return { misses: [...missLines(result), ...exceptionLines] };
}

function focused(operation, args) {
  const parsed = focusedArgs(operation, args);
  if (parsed === null) return usage();
  const { slug, phase, id, engineer } = parsed;
  const root = process.cwd();
  const setup = lintSetup(root);
  if (setup === null) return 0;

  const { card, phaseText, missing } = findCard(slug, phase, id);
  if (missing !== undefined) return print(3, [missing]);
  if (operation === 'format') return format(root, slug, card);
  const { plan, invalid } = exceptionPlan(phaseText, id);
  if (invalid !== undefined) return print(3, [invalid]);

  const ignoreCase = ignoresCase(root);
  const paths = lintPaths(root, card.files, ignoreCase);
  // Without a path no lint script starts, so only the setup itself can stop.
  const outcome = paths.length > 0 ? runLint(root, operation, paths) : setup;
  if (outcome.stopped !== undefined) return print(3, [`Lint stopped: ${outcome.stopped}`]);
  const result = outcome.result ?? { files: [], errors: [], unformatted: [], exceptions: [] };
  const check = isAutonomousFix(cardSection(phaseText, id) ?? '') ? addedLines : allLines;
  const { misses, stopped } = check(root, { paths, result, plan, engineer, ignoreCase });
  if (stopped !== undefined) return print(3, [`Lint stopped: ${stopped}`]);
  return print(misses.length > 0 ? 1 : 0, [...misses, `Lint checked: ${result.files.length} files`]);
}

// Checks the `Acceptance tests` of a Card.
function tests([operation, ...args]) {
  const parsed = focusedArgs(operation, args);
  if (!TEST_OPERATIONS.includes(operation) || parsed === null || args.length !== 3) return usage();
  const { slug, phase, id } = parsed;
  const root = process.cwd();
  const setup = lintSetup(root);
  if (setup === null) return 0;

  const { card, phaseText, missing } = findCard(slug, phase, id);
  if (missing !== undefined) return print(3, [missing]);
  const { plan, invalid } = exceptionPlan(phaseText, id);
  if (invalid !== undefined) return print(3, [invalid]);
  const { code, lines } = lintTests(root, { operation, slug, entries: card.tests, plan, setup });
  return print(code, lines);
}

// Records the lint check of a Card, or with `--stop` one engineer stop caused by lint, on the Card.
function record(args) {
  const [, , , flag] = args;
  const parsed = focusedArgs('check', args.slice(0, 3));
  if (parsed === null || args.length > 4 || (args.length === 4 && flag !== '--stop')) return usage();
  const { slug, phase, id } = parsed;
  const root = process.cwd();
  const setup = lintSetup(root);
  if (setup === null) return 0;

  const { card, phaseText, file, missing } = findCard(slug, phase, id);
  if (missing !== undefined) return print(3, [missing]);
  if (flag === '--stop') {
    const stopped = recordStop(root, { file, card });
    return print(stopped.code, stopped.lines);
  }
  const { plan, invalid } = exceptionPlan(phaseText, id);
  if (invalid !== undefined) return print(3, [invalid]);
  const { code, lines } = recordCheck(root, { file, slug, card, plan, setup });
  return print(code, lines);
}

// Names the paths among the given ones that are the Lint Config or a lint settings path: 1 with lines, else 0.
function settings(args) {
  const [command, slug, ...paths] = args;
  if (paths.length === 0 || !COMMANDS.includes(command) || !SLUG.test(slug)) return usage();
  const root = process.cwd();
  const outcome = runLint(root, 'check', []);
  if (outcome === null) return 0;
  if (outcome.stopped !== undefined) return print(3, stopLines(outcome, command, slug));
  const ignoreCase = ignoresCase(root);
  const hits = settingsHits(paths, outcome.result.settings, ignoreCase);
  return print(
    hits.length > 0 ? 1 : 0,
    hits.map((path) => `Lint settings path: ${path}`),
  );
}

// Names the lint errors that the given files already hold: 1 with lines, else 0.
function old(args) {
  const [command, slug, ...paths] = args;
  if (paths.length === 0 || !COMMANDS.includes(command) || !SLUG.test(slug)) return usage();
  const outcome = oldLint(process.cwd(), paths);
  if (outcome === null) return 0;
  if (outcome.stopped !== undefined) return print(3, stopLines(outcome, command, slug));
  const lines = outcome.entries.map((entry) => `Old lint error: ${entryLine(entry)}`);
  return print(lines.length > 0 ? 1 : 0, lines);
}

function main([verb, ...args]) {
  if (verb === 'ready') return ready(args);
  if (verb === 'settings') return settings(args);
  if (verb === 'remind') return remind(args);
  if (verb === 'old') return old(args);
  if (verb === 'tests') return tests(args);
  if (verb === 'record') return record(args);
  return OPERATIONS.includes(verb) ? focused(verb, args) : usage();
}

process.exitCode = main(process.argv.slice(2));
