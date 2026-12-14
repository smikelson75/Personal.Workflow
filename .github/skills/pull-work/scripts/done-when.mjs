// Scoped `Done when` printer for fix Cards, built from the phase Gate suite line, with TAP as the only node reporter.
// Read-only: it reads the phase file and the plan, writes nothing, and runs no git.
// Exit 0: the command line(s). Exit 2: usage on stderr. Exit 3: stop line.
// Usage: node done-when.mjs <mutation|review> <slug> <PNN> [<path>...] | tap <command> | tap --card <slug> <PNN> <SNN> [--exclude "<IDs>"]   (run from the repository root)
import { readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cardDoneWhen, materialize, scopeCommand, withTap } from './gate-core.mjs';

const USAGE =
  'usage: node done-when.mjs <mutation|review> <slug> <PNN> [<path>...] | tap <command> | tap --card <slug> <PNN> <SNN> [--exclude "<IDs>"]';
const SUITE_LINE = /^ {2}- suite:\s*`([^`]+)`/m;
const EXCLUDE_SPAN = /^ {2}- run:.*\bexclude(?: with)? `([^`]+)`/m;
const CARD_ID = /^S\d{2,}$/;
const EXCLUDE_IDS = /^[A-Za-z0-9-]+(\|[A-Za-z0-9-]+)*$/;

function readText(path) {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return '';
  }
}

function isDir(path) {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

// The `- Oracle:` entries of a plan: the backticked values, else the comma-split text.
function oraclePaths(slug) {
  const line = /^- Oracle:([^\n]*)/m.exec(readText(`.workflow/plans/${slug}/plan.md`));
  if (line === null) return [];
  const ticked = [...line[1].matchAll(/`([^`]+)`/g)].map((match) => match[1]);
  const values = ticked.length > 0 ? ticked : line[1].split(',');
  return values.map((value) => value.trim()).filter((value) => value !== '');
}

const UNQUOTABLE = /^cannot quote .+ for both POSIX sh and PowerShell$/;

function scoped(verb, slug, phase, paths) {
  const file = `.workflow/plans/${slug}/phase-${phase.slice(1)}.md`;
  const suite = SUITE_LINE.exec(readText(file));
  if (suite === null) return { code: 3, line: `done-when: no Gate suite line in ${file}` };
  const review = verb === 'review';
  const all = review ? [...oraclePaths(slug), ...paths] : paths;
  try {
    return { code: 0, line: scopeCommand(withTap(suite[1]), all, { review, isDir }) };
  } catch (error) {
    if (UNQUOTABLE.test(error.message)) return { code: 3, line: `done-when: ${error.message}` };
    throw error;
  }
}

// The Card's `Done when` commands, one per line, with {regression-exclude} filled or dropped and TAP applied.
function card(slug, phase, id, options) {
  const file = `.workflow/plans/${slug}/phase-${phase.slice(1)}.md`;
  const phaseText = readText(file);
  const doneWhen = cardDoneWhen(phaseText, id);
  if (doneWhen === undefined) return { code: 3, line: `done-when: no Card ${id} in ${file}` };
  const excludeSpan = EXCLUDE_SPAN.exec(phaseText)?.[1] ?? null;
  const commands = doneWhen === null ? [] : materialize(doneWhen, options.exclude ?? null, excludeSpan);
  if (commands.length === 0) return { code: 3, line: `done-when: Card ${id} has no Done when command` };
  return { code: 0, line: commands.join('\n') };
}

// Parses `--exclude <IDs>` after the Card id; returns null for any other shape or a malformed ID list.
function cardOptions(args) {
  if (args.length === 0) return {};
  const [flag, ids, ...extra] = args;
  if (flag !== '--exclude' || extra.length > 0 || !EXCLUDE_IDS.test(ids ?? '')) return null;
  return { exclude: ids };
}

function run(argv) {
  const [verb, ...rest] = argv;
  if (verb === 'tap' && rest.length === 1 && rest[0] !== '--card') return { code: 0, line: withTap(rest[0]) };
  if (verb === 'tap' && rest[0] === '--card') {
    const [slug, phase, id, ...args] = rest.slice(1);
    const common = /^[a-z0-9][a-z0-9-]*$/.test(slug ?? '') && /^P\d{2,}$/.test(phase ?? '');
    const options = cardOptions(args);
    const ok = common && CARD_ID.test(id ?? '') && options !== null;
    return ok ? card(slug, phase, id, options) : { code: 2 };
  }
  const [slug, phase, ...paths] = rest;
  const common = /^[a-z0-9][a-z0-9-]*$/.test(slug ?? '') && /^P\d{2,}$/.test(phase ?? '');
  const ok = common && ((verb === 'mutation' && paths.length > 0) || verb === 'review');
  return ok ? scoped(verb, slug, phase, paths) : { code: 2 };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { code, line } = run(process.argv.slice(2));
  if (code === 2) process.stderr.write(`${USAGE}\n`);
  else process.stdout.write(`${line}\n`);
  process.exitCode = code;
}
