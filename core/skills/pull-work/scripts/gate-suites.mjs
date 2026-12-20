// Runs the suite step of a phase Gate: the active Product's part, then each sibling Product's paths in a run of its
// own. `deferred` runs the sibling parts a reduced pass left out. Results and the pass state go to `git rev-parse --git-path workflow-core/gate/<slug>-<PNN>`; nothing is
// written to the working tree.
// Exit 0: pass. Exit 1: a suite failed. Exit 2: usage on stderr. Exit 3: stop line. Exit 5: failed with --second.
// Usage: node gate-suites.mjs run <slug> <PNN> [--full] | trace <slug> <PNN> | deferred <slug> <PNN> [--second] | landing   (run from the repository root)
import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { selectFixCommits } from './fix-commits-core.mjs';
import { readCommits } from './fix-commits.mjs';
import {
  deferralNote,
  deferredDue,
  deferredReport,
  emptyState,
  gateSettings,
  latestCompleted,
  partCommand,
  passMode,
  readPassFile,
  readState,
  readTap,
  report,
  reverifyLines,
  splitSuite,
  tracedNames,
  traceIds,
  traceReport,
} from './gate-suites-core.mjs';
import { oracleEntries } from './own-tests-core.mjs';
import { headerLines, readSuite } from './suite-line-core.mjs';
import { modifiedProducts, phaseRows } from './land.mjs';

const USAGE =
  'usage: node gate-suites.mjs run <slug> <PNN> [--full] | trace <slug> <PNN> | deferred <slug> <PNN> [--second] | landing';
const PLANS = '.workflow/plans';

class Stop extends Error {}

function readText(path) {
  try {
    return fs.readFileSync(path, 'utf8');
  } catch {
    return null;
  }
}

function planSlugs() {
  try {
    return fs.readdirSync(PLANS).sort();
  } catch {
    return [];
  }
}

const oraclesOf = (slug) => oracleEntries(readText(`${PLANS}/${slug}/plan.md`) ?? '');

// True when a shell start runs cmd.exe: on Windows, unless ComSpec names another shell.
const startsInCmd =
  process.platform === 'win32' && /^cmd(?:\.exe)?$/i.test((process.env.ComSpec ?? 'cmd.exe').split(/[\\/]/).pop());

const expand =fs.globSync && ((glob) => fs.globSync(glob).map((file) => file.replaceAll('\\', '/')).sort());

// The trimmed output of a git command, or null when it fails.
function git(...args) {
  const result = spawnSync('git', args, { encoding: 'utf8' });
  return result.status === 0 ? result.stdout.trim() : null;
}

// Runs one command with its output in `<name>.tap` and `<name>.err`; returns its exit status.
function start(command, folder, name) {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const out = fs.openSync(join(folder, `${name}.tap`), 'w');
  const err = fs.openSync(join(folder, `${name}.err`), 'w');
  const options = { env, stdio: ['ignore', out, err] };
  try {
    const [program, ...args] = command.argv ?? [];
    const result = command.argv
      ? spawnSync(program, args, options)
      : spawnSync(command.shell, { ...options, shell: true });
    const label = command.argv?.join(' ') ?? command.shell;
    if (result.error) throw new Stop(`cannot start ${label}: ${result.error.code ?? result.error.message}`);
    if (result.signal) throw new Stop(`${label} ended by signal ${result.signal}`);
    return result.status;
  } finally {
    fs.closeSync(out);
    fs.closeSync(err);
  }
}

// The commands of every part, built before anything runs so that a stop starts no test. `own` is null when the line
// was split and no path of it is the active Product's; `steps` is the number of steps of a part.
function planRun(slug, phase) {
  const file = `${PLANS}/${slug}/phase-${phase.slice(1)}.md`;
  const phaseText = readText(file);
  if (phaseText === null) throw new Stop(`no phase file ${file}`);
  const { suite, excludeSpan, known } = gateSettings(phaseText, phase);
  if (suite === null) throw new Stop(`no Gate suite line in ${file}`);
  const others = planSlugs()
    .filter((other) => other !== slug)
    .map((other) => ({ slug: other, oracles: oraclesOf(other) }));
  const active = oraclesOf(slug);
  const marked = headerLines(phaseText).marker !== null;
  const read = readSuite(suite, { exists: (path) => fs.existsSync(path) });
  const split = splitSuite(read, { suite, marked, active, others, expand });
  const commandOf = (part) => {
    const command = partCommand(part, { known, excludeSpan, cmd: startsInCmd });
    if (command.stop !== undefined) throw new Stop(command.stop);
    return { command, steps: part.steps.length };
  };
  return {
    whole: split.whole,
    note: deferralNote(read, { marked, active, others }),
    own: split.own === null ? null : commandOf(split.own),
    siblings: split.siblings.map(({ slug: name, part }) => ({ slug: name, ...commandOf(part) })),
  };
}

// Runs one part as one child; returns its exit status.
const runPart = (part, name, folder) => start(part.command, folder, `${name}-1`);

// The results folder of a Phase, created when it is missing, with HEAD and the saved pass state.
function openResults(slug, phase) {
  const gitPath = git('rev-parse', '--git-path', `workflow-core/gate/${slug}-${phase}`);
  const head = git('rev-parse', 'HEAD');
  if (gitPath === null || head === null) throw new Stop('cannot read HEAD from git');
  const folder = resolve(gitPath);
  fs.mkdirSync(folder, { recursive: true });
  const stateFile = join(folder, 'state.json');
  return {
    gitPath: gitPath.replaceAll('\\', '/'),
    head,
    folder,
    state: readState(readText(stateFile) ?? ''),
    writeState: (state) => fs.writeFileSync(stateFile, `${JSON.stringify(state)}\n`),
  };
}

// Deletes the `.tap` and `.err` files of the folder whose name `match` accepts.
function clearResults(folder, match) {
  for (const name of fs.readdirSync(folder)) {
    if (/\.(tap|err)$/.test(name) && match(name)) fs.rmSync(join(folder, name), { force: true });
  }
}

// The results of the `.tap` files of the folder whose name `match` accepts.
const readResults = (folder, match) =>
  tapNames(folder)
    .filter(match)
    .flatMap((name) => readTap(readText(join(folder, name)) ?? '').results);

const isSiblingFile = (name) => !/^own-\d+\./.test(name);

// The slugs of the sibling parts with a failing command.
const runSiblings = (siblings, folder) =>
  siblings.filter((part) => runPart(part, part.slug, folder) !== 0).map((part) => part.slug);

// Whether the own part ran to its end: a one-step part always did, a longer one when it exited 0 or its TAP is complete.
function ownRanToEnd(own, status, folder) {
  if (own === null || own.steps === 1 || status === 0) return true;
  return readTap(readText(join(folder, 'own-1.tap')) ?? '').complete;
}

function runSuites(slug, phase, forced) {
  const plan = planRun(slug, phase);
  const { gitPath, head, folder, state, writeState } = openResults(slug, phase);
  clearResults(folder, () => true);
  writeState({ ...state, last: null });

  const base = git('merge-base', 'main', 'HEAD');
  const headKnown =
    typeof state.full?.head === 'string' && git('merge-base', '--is-ancestor', state.full.head, 'HEAD') !== null;
  const mode = passMode(state, { siblings: plan.siblings, forced, base, headKnown });
  const reduced = mode === 'reduced';

  const ownStatus = plan.own === null ? 0 : runPart(plan.own, 'own', folder);
  const failed = reduced ? [] : runSiblings(plan.siblings, folder);
  const deferred = reduced ? plan.siblings.map((part) => part.slug) : [];
  const suiteFailed = ownStatus !== 0 || failed.length > 0;

  writeState(
    reduced
      ? { ...state, last: { mode: 'reduced', head, whole: plan.whole } }
      : {
          version: 1,
          full: ownRanToEnd(plan.own, ownStatus, folder) ? { head, base, passed: !suiteFailed } : state.full,
          last: { mode: 'full', head, whole: plan.whole },
          siblings: plan.siblings.length > 0 ? { kind: 'gate', head, failed, lines: [] } : state.siblings,
        },
  );

  return {
    code: suiteFailed ? 1 : 0,
    lines: report({ deferred, results: readResults(folder, () => true), failed: suiteFailed, folder: gitPath, note: plan.note }),
  };
}

// The `Fix commit:` lines of the commits since the sibling suites last ran, at `since`.
function fixLines(slug, phase, since) {
  try {
    return selectFixCommits(readCommits(), slug, phase, since);
  } catch (error) {
    throw new Stop(`cannot read the git log: ${error.stderr?.trim() || error.message}`);
  }
}

// Runs the sibling parts a reduced pass left out. A saved deferred run stands while the code outside `.workflow/`
// is unchanged.
function runDeferred(slug, phase, second) {
  const plan = planRun(slug, phase);
  const { gitPath, head, folder, state, writeState } = openResults(slug, phase);
  if (!deferredDue(state, plan.siblings.length > 0)) return { code: 0, lines: ['No deferred suite run is due.'] };

  const previous = state.siblings;
  if (
    previous?.kind === 'deferred' &&
    git('diff', '--quiet', previous.head, 'HEAD', '--', '.', ':(exclude).workflow') !== null
  ) {
    return { code: previous.failed.length > 0 ? 1 : 0, lines: previous.lines };
  }

  clearResults(folder, isSiblingFile);
  const failed = runSiblings(plan.siblings, folder);
  const lines = deferredReport({
    slugs: plan.siblings.map((part) => part.slug),
    failed,
    // The own part's files are left from the last pass, so they are not this run's results.
    results: readResults(folder, isSiblingFile),
    fixCommits: failed.length > 0 ? fixLines(slug, phase, previous?.head ?? null) : [],
    folder: gitPath,
  });
  writeState({ ...state, siblings: { kind: 'deferred', head, failed, lines } });

  if (failed.length === 0) return { code: 0, lines };
  if (!second) return { code: 1, lines };
  return { code: 5, lines: [...lines, `Stall: deferred suites failed twice - ${failed.join(', ')}`] };
}

// The files under `entries` (globs expanded, folders walked, skipping node_modules and .git), forward-slashed.
function filesOf(entries) {
  const files = new Set();
  const walk = (path) => {
    let stat;
    try {
      stat = fs.statSync(path);
    } catch {
      return;
    }
    if (stat.isFile()) {
      files.add(path);
      return;
    }
    if (!stat.isDirectory()) return;
    for (const name of fs.readdirSync(path).sort()) {
      if (name !== 'node_modules' && name !== '.git') walk(`${path}/${name}`);
    }
  };
  for (const entry of entries) {
    const bareEntry = entry.replace(/^\.\//, '').replace(/\/+$/, '');
    if (/[*?[{]/.test(bareEntry)) {
      if (expand !== undefined) expand(bareEntry).forEach(walk);
    } else {
      walk(bareEntry);
    }
  }
  return files;
}

// `isForeign(title)` for a whole pass: true when the title, with every `\` removed, is found in the text of a file
// under another Plan's Oracle that the active Plan's Oracle does not cover. An unreadable file holds nothing.
function foreignCheck(slug) {
  const active = filesOf(oraclesOf(slug));
  const siblingEntries = planSlugs()
    .filter((other) => other !== slug)
    .flatMap((other) => oraclesOf(other));
  const foreign = [...filesOf(siblingEntries)].filter((file) => !active.has(file));
  const texts = foreign.map((file) => (readText(file) ?? '').replaceAll('\\', ''));
  return (title) => {
    const plain = title.replaceAll('\\', '');
    return texts.some((text) => text.includes(plain));
  };
}

// The sorted `.tap` names of the results folder; none when the folder cannot be read.
function tapNames(folder) {
  try {
    return fs.readdirSync(folder).filter((name) => name.endsWith('.tap')).sort();
  } catch {
    return [];
  }
}

// Traces the IDs of a Phase header against the saved results of the last pass. Starts no test.
function traceSuites(slug, phase) {
  const file = `${PLANS}/${slug}/phase-${phase.slice(1)}.md`;
  const phaseText = readText(file) ?? '';
  const ids = traceIds(phaseText);
  if (ids.length === 0) return { code: 3, lines: [`Traceability stopped: no scenario IDs in ${file}`] };
  const stopped = (cause) => ({ code: 3, lines: [`Traceability stopped: no suite results - ${cause}`] });
  const gitPath = git('rev-parse', '--git-path', `workflow-core/gate/${slug}-${phase}`);
  const head = git('rev-parse', 'HEAD');
  if (gitPath === null || head === null) return stopped('cannot read HEAD from git');
  const folder = resolve(gitPath);
  const last = readState(readText(join(folder, 'state.json')) ?? '').last;
  const entries = tracedNames(tapNames(folder), last?.mode).map((name) => {
    const text = readText(join(folder, name));
    return { name, text, pass: text === null ? null : readPassFile(name, text) };
  });
  const holds = entries.some(({ name, pass }) => /^own-\d+\.tap$/.test(name) && pass !== null && !pass.skip);
  if (!last || !holds) return stopped('no results for this pass');
  if (last.head !== head) {
    return stopped(`results are from ${String(last.head).slice(0, 7)} and HEAD is ${head.slice(0, 7)}`);
  }
  const files = [];
  for (const { name, text, pass } of entries) {
    if (text === null) return stopped(`${name} cannot be read`);
    if (pass.skip) continue;
    if (!pass.complete) return stopped(`${name} is cut off`);
    files.push(pass);
  }
  const isForeign = last.whole === true ? foreignCheck(slug) : undefined;
  return traceReport({ ids, files, known: gateSettings(phaseText, phase).known, isForeign });
}

// The saved pass state of a Phase; the empty state when the folder or its file is missing.
function stateOf(slug, phase) {
  const gitPath = git('rev-parse', '--git-path', `workflow-core/gate/${slug}-${phase}`);
  return gitPath === null ? emptyState() : readState(readText(join(resolve(gitPath), 'state.json')) ?? '');
}

// The Phases to re-verify before Branch Landing: the latest completed Phase of each modified Product, when main was
// merged into HEAD and no such Phase's full pass ran on the current merge base. Starts no test and writes nothing.
function landing() {
  let products;
  try {
    products = modifiedProducts();
  } catch (error) {
    throw new Stop(error.message.split(/\r?\n/).join(' '));
  }
  const phases = [];
  for (const slug of products) {
    const text = readText(`${PLANS}/${slug}/plan.md`);
    const phase = text === null ? null : latestCompleted(phaseRows(text));
    if (phase !== null) phases.push({ slug, phase, full: stateOf(slug, phase).full });
  }
  const merges = git('rev-list', '--first-parent', '--merges', '--reverse', 'main..HEAD');
  if (merges === null) throw new Stop('cannot list the merges of main from git');
  return {
    code: 0,
    lines: reverifyLines({
      phases,
      mergeBase: git('merge-base', 'main', 'HEAD'),
      merges: merges.split('\n').filter((line) => line !== ''),
      isAncestor: (sha, head) => git('merge-base', '--is-ancestor', sha, head) !== null,
    }),
  };
}

function run(argv) {
  const [verb, slug, phase, ...rest] = argv;
  if (verb === 'landing' && argv.length !== 1) return { code: 2 };
  const common = /^[a-z0-9][a-z0-9-]*$/.test(slug ?? '') && /^P\d{2,}$/.test(phase ?? '');
  if (verb === 'trace') return common && rest.length === 0 ? traceSuites(slug, phase) : { code: 2 };
  const flagged = rest.length === 1 && rest[0] === (verb === 'run' ? '--full' : '--second');
  if (verb !== 'landing' && ((verb !== 'run' && verb !== 'deferred') || !common || (rest.length > 0 && !flagged))) {
    return { code: 2 };
  }
  try {
    if (verb === 'landing') return landing();
    return verb === 'run' ? runSuites(slug, phase, flagged) : runDeferred(slug, phase, flagged);
  } catch (error) {
    if (error instanceof Stop || error.message.startsWith('cannot quote ')) {
      return { code: 3, lines: [`Gate suites stopped: ${error.message}`] };
    }
    throw error;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { code, lines } = run(process.argv.slice(2));
  if (code === 2) process.stderr.write(`${USAGE}\n`);
  else process.stdout.write(`${lines.join('\n')}\n`);
  process.exitCode = code;
}
