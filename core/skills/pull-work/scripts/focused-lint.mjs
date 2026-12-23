#!/usr/bin/env node
// Command line of the focused lint check. Exit 0: pass; 1: misses; 2: usage error on stderr; 3: stop on stdout.
// Usage: node focused-lint.mjs ready work-planner|pull-work <slug>   (run from the repository root)
//        node focused-lint.mjs check|fix <slug> <PNN> <SNN> [--engineer senior]
//        node focused-lint.mjs format <slug> <PNN> <SNN>
//        node focused-lint.mjs settings work-planner|pull-work <slug> <path>...
//        node focused-lint.mjs remind
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { foldPath, globRegex } from './gate-core.mjs';
import { missLines } from './lint-core.mjs';
import { cardSection, exceptionMisses, readExceptionPlan, settingsHits } from './lint-exception-core.mjs';
import { formatCard } from './lint-format.mjs';
import { LINT_CONFIG_FILE, lintSetup, runLint, setupStop, stopLines } from './lint-run.mjs';
import { readStack } from './mutation-contract.mjs';
import { parseCards } from './own-tests-core.mjs';

const USAGE = [
  'usage: node focused-lint.mjs ready work-planner|pull-work <slug> | remind',
  '       node focused-lint.mjs settings work-planner|pull-work <slug> <path>...',
  '       node focused-lint.mjs check|fix <slug> <PNN> <SNN> [--engineer senior]',
  '       node focused-lint.mjs format <slug> <PNN> <SNN>',
].join('\n');
const REMINDER = `Reminder: no Lint Config at ${LINT_CONFIG_FILE} - the focused lint check is off; the node-esm code-style add-on turns it on.`;
const COMMANDS = ['work-planner', 'pull-work'];
const OPERATIONS = ['check', 'fix', 'format'];
const SLUG = /^[a-z0-9][a-z0-9-]*$/;
const PHASE = /^P\d{2,}$/;
const CARD = /^S\d{2,}$/;
const GLOB = /[*?]/;
const MAX_BUFFER = 64 * 1024 * 1024;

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

// What `path` names once links are followed; undefined when it names nothing, as a dangling link does.
function statOf(path) {
  try {
    return statSync(path);
  } catch {
    return undefined;
  }
}

// Every file under `folder` ('' is the root), as paths from the root. A link to a folder found on the way is not
// followed.
function filesUnder(root, folder) {
  if (folder.split('/').includes('.git') || !statOf(resolve(root, folder))?.isDirectory()) return [];
  return readdirSync(resolve(root, folder), { withFileTypes: true }).flatMap((item) => {
    const path = folder === '' ? item.name : `${folder}/${item.name}`;
    if (item.isDirectory()) return filesUnder(root, path);
    return item.isFile() || statOf(resolve(root, path))?.isFile() ? [path] : [];
  });
}

const fromRoot = (entry) => entry.replace(/^(?:\.(?:\/+|$))+/, '');

// A folder becomes every file under it and a glob the files it matches; a file, or a plain name of nothing, stays.
function entryPaths(root, entry, ignoreCase) {
  const stats = statOf(resolve(root, entry));
  const path = fromRoot(entry);
  if (stats?.isDirectory()) return filesUnder(root, path.replace(/\/+$/, '')).sort();
  if (stats !== undefined || !GLOB.test(entry)) return [entry];
  const names = path.split('/');
  const fixed = names.slice(0, names.findIndex((name) => GLOB.test(name)));
  const pattern = globRegex(foldPath(path, ignoreCase));
  return filesUnder(root, fixed.join('/'))
    .filter((file) => pattern.test(foldPath(file, ignoreCase)))
    .sort();
}

// The paths the lint script gets for the `Files` entries of a Card, each file once, in the order of the entries.
function lintPaths(root, entries, ignoreCase) {
  const paths = new Map();
  for (const path of entries.flatMap((entry) => entryPaths(root, entry, ignoreCase))) {
    const key = foldPath(fromRoot(path), ignoreCase);
    if (!paths.has(key)) paths.set(key, path);
  }
  return [...paths.values()];
}

function format(root, slug, card) {
  const command = card.kind === 'setup' ? 'work-planner' : 'pull-work';
  const { code, lines } = formatCard(root, { slug, id: card.id, files: card.files, command });
  return print(code, lines);
}

const git = (root, args) => spawnSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: MAX_BUFFER });

// True only when git reports core.ignorecase as true; false when no git program can start.
const ignoresCase = (root) => {
  const out = git(root, ['config', '--bool', 'core.ignorecase']).stdout;
  return typeof out === 'string' && out.trim() === 'true';
};

// The names, as `git ls-tree` lists them, of the `paths` that HEAD holds; none when there is no HEAD. An exact match
// wins over a match in another case.
function pathsAtHead(root, paths, ignoreCase) {
  const listed = git(root, ['ls-tree', '-r', '-z', '--name-only', 'HEAD']);
  const names = listed.status === 0 ? listed.stdout.split('\0') : [];
  const exact = new Set(names);
  const folded = new Map();
  for (const name of names) {
    const key = foldPath(name, ignoreCase);
    if (!folded.has(key)) folded.set(key, name);
  }
  const found = paths.map((path) => {
    const own = fromRoot(path);
    return exact.has(own) ? own : folded.get(foldPath(own, ignoreCase));
  });
  return [...new Set(found.filter((name) => name !== undefined))];
}

// { before } with the exceptions the Card's paths hold at HEAD, or { stopped: <cause> }. Without an exception now,
// none can be new, so nothing is read.
function baseline(root, paths, { files, exceptions }, ignoreCase) {
  if (!exceptions.some((exception) => files.includes(exception.file))) return { before: [] };
  const basePaths = pathsAtHead(root, paths, ignoreCase);
  if (basePaths.length === 0) return { before: [] };
  const outcome = runLint(root, 'check', basePaths, { at: 'HEAD' });
  return outcome.stopped === undefined ? { before: outcome.result.exceptions } : { stopped: outcome.stopped };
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

function focused(operation, args) {
  const parsed = focusedArgs(operation, args);
  if (parsed === null) return usage();
  const { slug, phase, id, engineer } = parsed;
  const root = process.cwd();
  const setup = lintSetup(root);
  if (setup === null) return 0;

  const file = `.workflow/plans/${slug}/phase-${phase.slice(1)}.md`;
  const phaseText = readText(file);
  const card = parseCards(phaseText).find((other) => other.id === id);
  if (card === undefined) return print(3, [`focused-lint: no Card ${id} in ${file}`]);
  if (operation === 'format') return format(root, slug, card);
  const plan = readExceptionPlan(cardSection(phaseText, id) ?? '');
  if (plan.invalid !== undefined) {
    return print(3, [`focused-lint: invalid Lint exceptions line in ${id}: ${plan.invalid}`]);
  }

  const ignoreCase = ignoresCase(root);
  const paths = lintPaths(root, card.files, ignoreCase);
  // Without a path no lint script starts, so only the setup itself can stop.
  const outcome = paths.length > 0 ? runLint(root, operation, paths) : setup;
  if (outcome.stopped !== undefined) return print(3, [`Lint stopped: ${outcome.stopped}`]);
  const result = outcome.result ?? { files: [], errors: [], unformatted: [], exceptions: [] };
  const head = baseline(root, paths, result, ignoreCase);
  if (head.stopped !== undefined) return print(3, [`Lint stopped: ${head.stopped}`]);
  const exceptionLines = exceptionMisses({ ...result, plan, before: head.before, engineer, ignoreCase });
  const misses = [...missLines(result), ...exceptionLines];
  return print(misses.length > 0 ? 1 : 0, [...misses, `Lint checked: ${result.files.length} files`]);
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
  return print(hits.length > 0 ? 1 : 0, hits.map((path) => `Lint settings path: ${path}`));
}

function main([verb, ...args]) {
  if (verb === 'ready') return ready(args);
  if (verb === 'settings') return settings(args);
  if (verb === 'remind') return remind(args);
  return OPERATIONS.includes(verb) ? focused(verb, args) : usage();
}

process.exitCode = main(process.argv.slice(2));
