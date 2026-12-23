#!/usr/bin/env node
// Command line of the focused lint check. Exit 0: pass; 1: misses; 2: usage error on stderr; 3: stop on stdout.
// Usage: node focused-lint.mjs ready work-planner|pull-work <slug>   (run from the repository root)
//        node focused-lint.mjs check|fix|format <slug> <PNN> <SNN>
//        node focused-lint.mjs remind
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { globRegex } from './gate-core.mjs';
import { missLines } from './lint-core.mjs';
import { formatCard } from './lint-format.mjs';
import { LINT_CONFIG_FILE, lintSetup, runLint, setupStop } from './lint-run.mjs';
import { readStack } from './mutation-contract.mjs';
import { parseCards } from './own-tests-core.mjs';

const USAGE = [
  'usage: node focused-lint.mjs ready work-planner|pull-work <slug> | remind',
  '       node focused-lint.mjs check|fix|format <slug> <PNN> <SNN>',
].join('\n');
const REMINDER = `Reminder: no Lint Config at ${LINT_CONFIG_FILE} - the focused lint check is off; the node-esm code-style add-on turns it on.`;
const COMMANDS = ['work-planner', 'pull-work'];
const OPERATIONS = ['check', 'fix', 'format'];
const SLUG = /^[a-z0-9][a-z0-9-]*$/;
const PHASE = /^P\d{2,}$/;
const CARD = /^S\d{2,}$/;
const GLOB = /[*?]/;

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
function entryPaths(root, entry) {
  const stats = statOf(resolve(root, entry));
  const path = fromRoot(entry);
  if (stats?.isDirectory()) return filesUnder(root, path.replace(/\/+$/, '')).sort();
  if (stats !== undefined || !GLOB.test(entry)) return [entry];
  const names = path.split('/');
  const fixed = names.slice(0, names.findIndex((name) => GLOB.test(name)));
  const pattern = globRegex(path);
  return filesUnder(root, fixed.join('/'))
    .filter((file) => pattern.test(file))
    .sort();
}

// The paths the lint script gets for the `Files` entries of a Card, each file once, in the order of the entries.
function lintPaths(root, entries) {
  const paths = new Map();
  for (const path of entries.flatMap((entry) => entryPaths(root, entry))) {
    if (!paths.has(fromRoot(path))) paths.set(fromRoot(path), path);
  }
  return [...paths.values()];
}

function format(root, slug, card) {
  const command = card.kind === 'setup' ? 'work-planner' : 'pull-work';
  const { code, lines } = formatCard(root, { slug, id: card.id, files: card.files, command });
  return print(code, lines);
}

function focused(operation, args) {
  const [slug, phase, id] = args;
  if (args.length !== 3 || !SLUG.test(slug) || !PHASE.test(phase) || !CARD.test(id)) return usage();
  const root = process.cwd();
  const setup = lintSetup(root);
  if (setup === null) return 0;

  const file = `.workflow/plans/${slug}/phase-${phase.slice(1)}.md`;
  const card = parseCards(readText(file)).find((other) => other.id === id);
  if (card === undefined) return print(3, [`focused-lint: no Card ${id} in ${file}`]);
  if (operation === 'format') return format(root, slug, card);

  const paths = lintPaths(root, card.files);
  // Without a path no lint script starts, so only the setup itself can stop.
  const outcome = paths.length > 0 ? runLint(root, operation, paths) : setup;
  if (outcome.stopped !== undefined) return print(3, [`Lint stopped: ${outcome.stopped}`]);
  const result = outcome.result ?? { files: [], errors: [], unformatted: [] };
  const misses = missLines(result);
  return print(misses.length > 0 ? 1 : 0, [...misses, `Lint checked: ${result.files.length} files`]);
}

function main([verb, ...args]) {
  if (verb === 'ready') return ready(args);
  if (verb === 'remind') return remind(args);
  return OPERATIONS.includes(verb) ? focused(verb, args) : usage();
}

process.exitCode = main(process.argv.slice(2));
