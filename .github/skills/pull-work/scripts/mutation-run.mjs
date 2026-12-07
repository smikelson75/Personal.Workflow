// Runs one phase's mutation Gate: classifies the phase file's `mutation:` line, then the
// Mutation Config. The Gate line is only read, never run. Writes no file of its own.
// Not enabled, or Mutation Config none: prints one `Mutation: ...` line and exits 0.
// Enabled: runs the add-on's scripts/mutation-gate.mjs with the config args and `--since <Phase base>`,
// then relays its one-line result: exit 0 summary, exit 1 stop, exit 2 `Mutation result: <json>`.
// A run that breaks the Mutation Contract is a stop; paths the run newly changed are reverted to HEAD
// (new files are deleted), and paths already changed before the run are never touched. A submodule that
// was clean before the run is reverted the same way inside it, and goes back to the commit it was at,
// with a detached HEAD. A file ignored before the run is never deleted.
// Stop (exit 1): `Mutation stopped: <cause>`, `Log: <log>` when a log is known, then `Continue: ...`.
// Exit 2: a usage line on stderr. A missing phase file or Gate line is a stop (exit 1).
// Usage: node mutation-run.mjs <slug> <PNN>   (run from the repository root)
import { spawnSync } from 'node:child_process';
import { existsSync, lstatSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { CONFIG_FILE,readConfig, resolveAddon } from './mutation-contract.mjs';

const USAGE = 'usage: node mutation-run.mjs <slug> <PNN>';
const PLANS = '.workflow/plans';
const GATE_LINE = /^\s+- mutation:\s*(.*)$/;
const ENABLED_ADDON = /^([a-z0-9][a-z0-9-]*) \([^()]*\)$/;
const PHASE_BASE = /^- Phase base: `([^`]+)`\s*$/;

class Stop {
  constructor(code, lines, stream = 'stdout') {
    this.code = code;
    this.lines = lines;
    this.stream = stream;
  }
}

function parseArgs(argv) {
  const [slug, phase, ...extra] = argv;
  const match = /^P(\d+)$/.exec(phase ?? '');
  const valid = slug !== undefined && !slug.startsWith('-') && match !== null && extra.length === 0;
  if (!valid) throw new Stop(2, [USAGE], 'stderr');
  return { slug, number: match[1] };
}

// The value of the phase file's first `mutation:` Gate line, without surrounding backticks.
function gateValue(slug, number) {
  const file = `${PLANS}/${slug}/phase-${number}.md`;
  const replan = `Continue: run /work-planner ${slug} in a fresh Conversation.`;
  if (!existsSync(file)) throw new Stop(1, [`Mutation stopped: No phase file ${file}.`, replan]);
  const match = readFileSync(file, 'utf8')
    .split(/\r?\n/)
    .map((line) => GATE_LINE.exec(line))
    .find(Boolean);
  if (!match) throw new Stop(1, [`Mutation stopped: No mutation Gate line in ${file}.`, replan]);
  return match[1].trim().replace(/^`+|`+$/g, '');
}

// The Brief line for a Gate line that is not enabled, or null when it is.
function briefLine(value) {
  if (value === 'none' || value.startsWith('skipped - ')) return `Mutation: ${value}`;
  if (value.startsWith('unsupported for ')) return `Mutation: skipped - ${value}`;
  return null;
}

// The stop shared by every Gate failure. The add-on to continue with is the config's,
// else the one the Gate line names; with neither, the plan goes back to the planner.
function stopped(cause, { slug, value, config, log }) {
  const addon = config.addon ?? ENABLED_ADDON.exec(value)?.[1];
  const command = addon === undefined ? `/work-planner ${slug}` : `/${addon}`;
  return new Stop(1, [
    `Mutation stopped: ${cause}`,
    ...(log === undefined ? [] : [`Log: ${log}`]),
    `Continue: run ${command} in a fresh Conversation.`,
  ]);
}

// The Phase base sha from plan.md. Its absence is a stop, decided by the caller.
function phaseBase(slug) {
  const file = `${PLANS}/${slug}/plan.md`;
  if (!existsSync(file)) return null;
  const match = readFileSync(file, 'utf8')
    .split(/\r?\n/)
    .map((line) => PHASE_BASE.exec(line))
    .find(Boolean);
  return match ? match[1] : null;
}

function git(args, { cwd, allowFail = false } = {}) {
  const res = spawnSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (res.error) throw res.error;
  if (res.status !== 0 && !allowFail) throw new Error(`git ${args.join(' ')} failed: ${res.stderr.trim()}`);
  return res;
}

// Every path git status lists in `dir`, changed and ignored apart; a rename or copy entry is
// followed by its original path. An ignored folder is listed once, with a trailing slash.
function statusOf(dir) {
  const args = ['status', '--porcelain', '-z', '--ignored=matching', '--untracked-files=all'];
  const fields = git(args, { cwd: dir }).stdout.split('\0');
  const changed = new Set();
  const ignored = new Set();
  for (let i = 0; i < fields.length; i += 1) {
    if (fields[i] === '') continue;
    const code = fields[i].slice(0, 2);
    const paths = code === '!!' ? ignored : changed;
    paths.add(fields[i].slice(3));
    if (/[RC]/.test(code)) paths.add(fields[(i += 1)]);
  }
  return { changed, ignored };
}

// Whether `dir` is the top of its own working tree. In a folder that is not, such as a submodule
// that is not checked out, git would act on the repository above it.
function isRepoRoot(dir) {
  if (!existsSync(join(dir, '.git'))) return false;
  const res = git(['rev-parse', '--show-cdup'], { cwd: dir, allowFail: true });
  return res.status === 0 && res.stdout.trim() === '';
}

// The commit checked out in `dir`; empty when there is none yet.
const commitOf = (dir) => git(['rev-parse', '-q', '--verify', 'HEAD'], { cwd: dir, allowFail: true }).stdout.trim();

// What was there before the run: the commit and status of `dir` and of every checked out submodule in it.
function snapshot(dir) {
  const subs = new Map();
  for (const entry of git(['ls-files', '--stage', '-z'], { cwd: dir }).stdout.split('\0')) {
    if (!entry.startsWith('160000 ')) continue;
    const path = entry.slice(entry.indexOf('\t') + 1);
    if (isRepoRoot(join(dir, path))) subs.set(path, snapshot(join(dir, path)));
  }
  return { commit: commitOf(dir), ...statusOf(dir), subs };
}

// HEAD's tree listing for one path; empty when HEAD does not have it.
const headEntry = (dir, path) =>
  git(['--literal-pathspecs', 'ls-tree', 'HEAD', '--', path], { cwd: dir, allowFail: true }).stdout;

const wasIgnored = (path, ignored) =>
  ignored.has(path) || [...ignored].some((kept) => kept.endsWith('/') && path.startsWith(kept));

// Unstages and deletes one path that HEAD does not have; a path ignored before the run stays on
// disk. A new directory (a nested repository) is listed with a trailing slash when untracked and
// without one when staged. It stays on disk when it, or a path under it, was listed before the run;
// an untracked one is then left alone, so that nothing staged under it is unstaged.
function removeNew(dir, path, before) {
  const untrackedFolder = path.endsWith('/');
  const folder = untrackedFolder || lstatSync(join(dir, path), { throwIfNoEntry: false })?.isDirectory() === true;
  const prefix = untrackedFolder ? path : `${path}/`;
  const bare = untrackedFolder ? path.slice(0, -1) : path;
  const listed = [...before.changed, ...before.ignored].some((kept) => kept === bare || kept === `${bare}/`);
  const held = folder && (listed || [...before.changed, ...before.ignored].some((kept) => kept.startsWith(prefix)));
  if (held && untrackedFolder) return;
  git(['--literal-pathspecs', 'rm', '-r', '-q', '-f', '--cached', '--ignore-unmatch', '--', path], { cwd: dir });
  if (!held && !wasIgnored(path, before.ignored)) rmSync(join(dir, path), { recursive: folder, force: true });
}

// Reverts a submodule that was clean before the run: first its files, so that they do not block the
// checkout, then its commit. `--detach` moves no branch, so a commit the run made is not lost. A path
// ignored before the run that the current commit added is unstaged first, so the checkout keeps it.
// The files are reverted again afterwards, under the ignore rules of the recorded commit.
function revertSub(dir, before) {
  const inside = revertRun(dir, before);
  if (before.commit === '' || commitOf(dir) === before.commit) return inside;
  const args = ['diff', '--name-only', '-z', '--no-renames', '--diff-filter=A', before.commit, 'HEAD'];
  for (const path of git(args, { cwd: dir }).stdout.split('\0')) {
    if (path === '' || !wasIgnored(path, before.ignored)) continue;
    git(['--literal-pathspecs', 'rm', '-q', '-f', '--cached', '--ignore-unmatch', '--', path], { cwd: dir });
  }
  git(['checkout', '-q', '--detach', before.commit], { cwd: dir });
  revertRun(dir, before);
  return true;
}

// Reverts a submodule that was clean inside before the run and that the parent already listed, so
// that the run's status shows no new path for it. Its commit is compared with the one before the run;
// the parent's index entry is not changed. Returns whether any such submodule changed, inside or in its commit.
function revertListedSubs(dir, before) {
  let moved = false;
  for (const [path, sub] of before.subs) {
    if (!before.changed.has(path) || sub.changed.size !== 0 || sub.commit === '') continue;
    const full = join(dir, path);
    if (!isRepoRoot(full)) continue;
    if (revertSub(full, sub)) moved = true;
  }
  return moved;
}

// Reverts the paths listed now but not before the run. Returns whether there were any.
// Tracked files and ignore rules go back first, then the list is read again, so that a file
// that only showed up because the run changed an ignore rule is not deleted.
function revertRun(dir, before) {
  const added = () => [...statusOf(dir).changed].filter((path) => !before.changed.has(path));
  const isNew = (path) => headEntry(dir, path) === '';
  const moved = revertListedSubs(dir, before);
  const first = added();
  if (first.length === 0) return moved;
  for (const path of first) {
    const entry = headEntry(dir, path);
    if (entry === '') continue;
    git(['--literal-pathspecs', 'checkout', 'HEAD', '--', path], { cwd: dir });
    const sub = entry.startsWith('160000 ') ? before.subs.get(path) : undefined;
    if (sub?.changed.size === 0 && isRepoRoot(join(dir, path))) revertSub(join(dir, path), sub);
  }
  for (const path of added().filter((p) => /(^|\/)\.gitignore$/.test(p) && isNew(p))) removeNew(dir, path, before);
  for (const path of added().filter(isNew)) removeNew(dir, path, before);
  return true;
}

const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);
const isStrings = (value) => Array.isArray(value) && value.every((item) => typeof item === 'string');
const isText = (value) => typeof value === 'string' && value !== '';

const isCounts = (counts) =>
  isObject(counts) &&
  ['killed', 'survived'].every((key) => Number.isInteger(counts[key])) &&
  ['noCoverage', 'timeout', 'ignored'].every((key) => counts[key] === undefined || Number.isInteger(counts[key]));

const isSurvivor = (item) =>
  isObject(item) &&
  ['id', 'file', 'mutator'].every((key) => typeof item[key] === 'string') &&
  Number.isInteger(item.line) &&
  (item.status === 'survived' || item.status === 'no-coverage');

// The result's fields, in the order the first bad one is reported.
const FIELDS = [
  ['files', isStrings],
  ['unitSuites', isStrings],
  ['counts', isCounts],
  ['survivors', (value) => Array.isArray(value) && value.every(isSurvivor)],
  ['cause', (value) => value === null || isText(value)],
  ['log', (value) => value === null || typeof value === 'string'],
];

// The gate's result when stdout is one line holding a JSON plain object, else null.
function parseResult(stdout) {
  const line = stdout.replace(/\r?\n$/, '');
  if (/[\r\n]/.test(line)) return null;
  try {
    const value = JSON.parse(line);
    return isObject(value) ? value : null;
  } catch {
    return null;
  }
}

// How a run breaks the Mutation Contract, or null. The first check that fails wins.
function breachOf(treeChanged, result, { status, signal }) {
  if (treeChanged) return 'run changed the working tree';
  if (result === null) return 'stdout is not one JSON line';
  const bad = FIELDS.find(([name, valid]) => !valid(result[name]));
  if (bad) return `result is invalid - ${bad[0]}`;
  if (status === 0) return result.survivors.length > 0 ? 'exit 0 with survivors' : null;
  if (status === 1) return result.cause === null ? 'exit 1 with no cause' : null;
  if (status === 2) return result.survivors.length === 0 ? 'exit 2 with no survivors' : null;
  return `exit ${status ?? signal}`;
}

// The score as one decimal; with nothing counted, the score is 100.0.
function scoreOf({ killed, timeout, survived, noCoverage }) {
  const total = killed + timeout + survived + noCoverage;
  return total === 0 ? '100.0' : (((killed + timeout) / total) * 100).toFixed(1);
}

// The Brief lines for an exit 0 result: the summary, then the log when one is named.
function passedLines(addon, result) {
  if (result.files.length === 0) return [`Mutation: ${addon} - nothing to mutate`];
  const tally = { timeout: 0, noCoverage: 0, ...result.counts };
  const summary =
    `Mutation: ${addon} - ${result.files.length} files, ${tally.killed} killed, ` +
    `${tally.survived} survived, ${tally.noCoverage} no coverage, score ${scoreOf(tally)}%`;
  return isText(result.log) ? [summary, `Mutation log: ${result.log}`] : [summary];
}

// Runs the add-on's gate without a shell; its stderr is discarded. Returns the spawn result.
function runGate(gate, args, base) {
  return spawnSync(process.execPath, [gate, ...args, '--since', base], {
    cwd: process.cwd(),
    env: process.env,
    encoding: 'utf8',
    shell: false,
    maxBuffer: 256 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'ignore'],
  });
}

function mutationRun(argv) {
  const { slug, number } = parseArgs(argv);
  const top = spawnSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' });
  if (top.status === 0) process.chdir(top.stdout.trim());

  const value = gateValue(slug, number);
  const brief = briefLine(value);
  if (brief !== null) return [brief];

  const config = readConfig(process.cwd());
  const stop = (cause, log) => stopped(cause, { slug, value, config, log });
  if (config.kind === 'none') return ['Mutation: skipped - Mutation Config is none'];
  if (config.kind === 'missing') throw stop(`no Mutation Config at ${CONFIG_FILE}`);
  if (config.kind === 'invalid') throw stop(`Mutation Config is invalid - ${config.detail}`);
  const addon = resolveAddon(config.addon);
  if (addon === null) throw stop(`add-on '${config.addon}' is not installed`);

  const base = phaseBase(slug);
  if (base === null) throw stop('plan.md has no Phase base');

  const before = snapshot('.');
  const run = runGate(addon.gate, config.args, base);
  const treeChanged = revertRun('.', before);
  const result = parseResult(run.stdout ?? '');
  const log = isText(result?.log) ? result.log : undefined;
  const breach = breachOf(treeChanged, result, run);
  if (breach !== null) throw stop(`gate script broke the Mutation Contract - ${breach}`, log);
  if (run.status === 1) throw stop(result.cause, log);
  if (run.status === 2) throw new Stop(2, [`Mutation result: ${JSON.stringify(result)}`]);
  return passedLines(config.addon, result);
}

try {
  const lines = mutationRun(process.argv.slice(2));
  if (lines.length > 0) process.stdout.write(`${lines.join('\n')}\n`);
} catch (err) {
  if (!(err instanceof Stop)) throw err;
  const out = err.stream === 'stderr' ? process.stderr : process.stdout;
  out.write(`${err.lines.join('\n')}\n`);
  process.exitCode = err.code;
}
