// Scoped `Done when` printer for mutation fix Cards and for a Card's own tests, built from the phase Gate suite line, with TAP as the only node reporter.
// `before` prints `Pre-Dispatch: fails|passes|runs|none` and then what must run before Dispatch.
// Read-only: it reads the phase files and the plans, writes nothing, and runs no git.
// Exit 0: the command line(s). Exit 2: usage on stderr. Exit 3: stop line.
// Usage: node done-when.mjs mutation <slug> <PNN> <path>... | own <slug> <PNN> <SNN> | before <slug> <PNN> <SNN> | tap <command> | tap --card <slug> <PNN> <SNN> [--exclude "<IDs>"]   (run from the repository root)
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { isAbsolute, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cardDoneWhen, materialize, quoteArg, withTap } from './gate-core.mjs';
import { LINT_CONFIG_FILE } from './lint-stop-core.mjs';
import { headerLines, pickRunner, scopeRunner } from './suite-line-core.mjs';
import { dropCreated, kindStop, oracleEntries, ownTests, parseCards, preDispatch } from './own-tests-core.mjs';

const USAGE =
  'usage: node done-when.mjs mutation <slug> <PNN> <path>... | own <slug> <PNN> <SNN> | before <slug> <PNN> <SNN> | tap <command> | tap --card <slug> <PNN> <SNN> [--exclude "<IDs>"]';
const EXCLUDE_SPAN = /^ {2}- run:.*\bexclude(?: with)? `([^`]+)`/m;
const SELECT_SPAN = /(?<![^\n]) {2}- run:[^\n]*\bselect(?: with)? `([^`\n]+)`/;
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

const UNQUOTABLE = /^cannot quote .+ for both POSIX sh and PowerShell$/;

const stop = (text) => ({ code: 3, line: `done-when: ${text}` });

// Runs `print` and turns a path that cannot be quoted into a stop.
function quoted(print) {
  try {
    return print();
  } catch (error) {
    if (UNQUOTABLE.test(error.message)) return stop(error.message);
    throw error;
  }
}

const phaseFile = (slug, phase) => `.workflow/plans/${slug}/phase-${phase.slice(1)}.md`;

// The runner of the phase text, or the stop when the suite line is missing or no runner can be used.
function runnerOf(phaseText, file) {
  const { suite, run: runLine } = headerLines(phaseText);
  if (suite === null) return { stopped: stop(`no Gate suite line in ${file}`) };
  const runner = pickRunner({ suite, run: runLine, exists: existsSync });
  if (runner.stop !== undefined) return { stopped: stop(`no usable runner - ${runner.stop}`) };
  return { runner };
}

function mutation(slug, phase, paths) {
  const file = phaseFile(slug, phase);
  const { runner, stopped } = runnerOf(readText(file), file);
  if (stopped !== undefined) return stopped;
  return quoted(() => ({ code: 0, line: scopeRunner(runner, paths, { isDir }) }));
}

function names(path) {
  try {
    return readdirSync(path).sort();
  } catch {
    return [];
  }
}

// The select option for the IDs: Node's name pattern, else the form on the Harness run line, or null without one.
function selectOption(phaseText, runner, ids) {
  const joined = ids.join('|');
  if (runner.node) return `--test-name-pattern="\\[(${joined})\\]"`;
  const form = SELECT_SPAN.exec(phaseText)?.[1];
  return form === undefined ? null : form.replaceAll(/<regex>|<ids>/g, () => joined);
}

// The phase file, its Cards, and the Card `id`, or the stop when there is no such Card.
function findCard(slug, phase, id) {
  const file = phaseFile(slug, phase);
  const phaseText = readText(file);
  const cards = parseCards(phaseText);
  const found = cards.find((other) => other.id === id);
  if (found === undefined) return { missing: stop(`no Card ${id} in ${file}`) };
  return { file, phaseText, cards, found };
}

// The command lines that run the Card's own tests.
function own(slug, phase, id) {
  const { missing, file, phaseText, cards, found } = findCard(slug, phase, id);
  if (missing !== undefined) return missing;
  const byKind = kindStop(found);
  if (byKind !== null) return stop(byKind);
  return ownCommands({ slug, file, phaseText, cards, found });
}

function ownCommands({ slug, file, phaseText, cards, found }, options) {
  const planDir = `.workflow/plans/${slug}`;
  const planCards = names(planDir)
    .filter((name) => /^phase-\d+\.md$/.test(name))
    .flatMap((name) => parseCards(readText(`${planDir}/${name}`)));
  const oracles = names('.workflow/plans').flatMap((name) =>
    oracleEntries(readText(`.workflow/plans/${name}/plan.md`)),
  );
  // A move Card may delete a test file whose every case moved.
  const present = found.scope === 'move' ? { ...found, tests: found.tests.filter((path) => existsSync(path)) } : found;
  const selection = ownTests(present, { cards, planCards, oracles }, options);
  if (selection.stop !== undefined) return stop(selection.stop);
  return quoted(() => {
    if (selection.diff !== undefined) {
      const command = ['git diff --check HEAD --', ...selection.diff.map(quoteArg)].join(' ');
      return { code: 0, line: withTap(command) };
    }
    const { runner, stopped } = runnerOf(phaseText, file);
    if (stopped !== undefined) return stopped;
    const commands = [];
    for (const { ids, paths } of selection.lines) {
      const select = ids.length === 0 ? '' : selectOption(phaseText, runner, ids);
      if (select === null) return stop('no select option on the Harness run line');
      commands.push(scopeRunner(runner, paths, { select, isDir }));
    }
    return { code: 0, line: commands.join('\n') };
  });
}

// The `Pre-Dispatch: <word>` line, then the commands that run before Dispatch.
function before(slug, phase, id) {
  const context = findCard(slug, phase, id);
  if (context.missing !== undefined) return context.missing;
  const plan = preDispatch(context.found, context.cards);
  if (plan.stop !== undefined) return stop(plan.stop);
  let commands = [];
  if (plan.from === 'own') {
    const result = ownCommands({ slug, ...context }, { suites: false });
    if (result.code !== 0) return result;
    commands = [result.line];
  } else if (plan.from === 'doneWhen') {
    const result = card(slug, phase, id, {});
    if (result.code !== 0) return result;
    commands = dropCreated(result.line.split('\n'), context.found);
  }
  const word = commands.length === 0 ? 'none' : plan.word;
  return { code: 0, line: [`Pre-Dispatch: ${word}`, ...commands].join('\n') };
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

// The focused check line of a Card when a Lint Config is committed at the repository root, else null.
// Runs only for a Card with a path in Files and a Kind other than test-fix.
function focusedLine(slug, phase, id, engineer) {
  if (!existsSync(LINT_CONFIG_FILE)) return null;
  const found = parseCards(readText(phaseFile(slug, phase))).find((other) => other.id === id);
  if (found === undefined || found.kind === 'test-fix' || found.files.length === 0) return null;
  const absolute = fileURLToPath(new URL('./focused-lint.mjs', import.meta.url));
  const inside = relative(process.cwd(), absolute);
  const path = inside === '' || inside.startsWith('..') || isAbsolute(inside) ? absolute : inside;
  const senior = engineer === 'senior' ? ' --engineer senior' : '';
  return `node ${quoteArg(path.replaceAll('\\', '/'))} check ${slug} ${phase} ${id}${senior}`;
}

// The `tap --card` output: the Card's `Done when` lines, then the focused check when one applies.
function tapCard(slug, phase, id, options) {
  const sent = card(slug, phase, id, options);
  if (sent.code !== 0) return sent;
  return quoted(() => {
    const check = focusedLine(slug, phase, id, options.engineer);
    return check === null ? sent : { code: 0, line: `${sent.line}\n${check}` };
  });
}

// Parses `--exclude <IDs>` and `--engineer senior` after the Card id, each at most once, in any order;
// returns null for any other shape, a malformed ID list, or any other engineer value.
function cardOptions(args) {
  const options = {};
  for (let index = 0; index < args.length; index += 2) {
    const flag = args[index];
    const value = args[index + 1];
    if (value === undefined) return null;
    if (flag === '--exclude' && options.exclude === undefined && EXCLUDE_IDS.test(value)) options.exclude = value;
    else if (flag === '--engineer' && options.engineer === undefined && value === 'senior') options.engineer = value;
    else return null;
  }
  return options;
}

function run(argv) {
  const [verb, ...rest] = argv;
  if (verb === 'tap' && rest.length === 1 && rest[0] !== '--card') return { code: 0, line: withTap(rest[0]) };
  if (verb === 'tap' && rest[0] === '--card') {
    const [slug, phase, id, ...args] = rest.slice(1);
    const common = /^[a-z0-9][a-z0-9-]*$/.test(slug ?? '') && /^P\d{2,}$/.test(phase ?? '');
    const options = cardOptions(args);
    const ok = common && CARD_ID.test(id ?? '') && options !== null;
    return ok ? tapCard(slug, phase, id, options) : { code: 2 };
  }
  const [slug, phase, ...args] = rest;
  const common = /^[a-z0-9][a-z0-9-]*$/.test(slug ?? '') && /^P\d{2,}$/.test(phase ?? '');
  if (common && verb === 'mutation' && args.length > 0) return mutation(slug, phase, args);
  if (common && verb === 'own' && args.length === 1 && CARD_ID.test(args[0])) return own(slug, phase, args[0]);
  if (common && verb === 'before' && args.length === 1 && CARD_ID.test(args[0])) return before(slug, phase, args[0]);
  return { code: 2 };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { code, line } = run(process.argv.slice(2));
  if (code === 2) process.stderr.write(`${USAGE}\n`);
  else process.stdout.write(`${line}\n`);
  process.exitCode = code;
}
