#!/usr/bin/env node
// Setup script of the add-on, run from the Project Repo root. Setup installs the lint packages, writes the missing
// baseline files, and commits them. When lint.workflow.json names the add-on, the run is a repair: it fixes only
// what stops the lint script. A run that stops gives every file and the Git index their old content.
// Usage: lint-setup.mjs [--prettier <name>=<value>]... [--replace <file>]... [--keep eslint.config.mjs]
// Exit codes: 0 set up or repaired, 1 stopped (one line says why), 2 bad arguments, 3 asks one decision (the lines
// to show).
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  appendMissing,
  baselineTexts,
  causeOf,
  changedKey,
  FILES,
  firstHoldingCommits,
  fitsRun,
  hasWrongEntry,
  installCommand,
  linesOf,
  missingPackages,
  namesAddon,
  namesEvery,
  npmErrorLine,
  otherSettingsFile,
  packagesToInstall,
  parseArgs,
  parseManifest,
  PLAIN_INSTALL,
  prependMissing,
  sameApartFromLineEnds,
  sameProgram,
  specsOf,
  stackIds,
  unloadableFile,
  USAGE,
  withLine,
} from './lint-setup-core.mjs';
import { firstLine } from './lint-check-core.mjs';

const STACK = 'node-esm';
const ADDON = 'eslint-node-esm';
const AGENT_FILE = 'AGENTS.md';
const SUBJECT = 'chore(lint): set up eslint-node-esm';
const REPAIR_SUBJECT = 'fix(lint): repair eslint-node-esm setup';
const CONFIG = 'eslint.config.mjs';
const PRETTIER_SETTINGS = '.prettierrc.json';
const LINT_WORKFLOW = 'lint.workflow.json';
const LINT_TEXT = '{"addon": "eslint-node-esm"}\n';
// How an existing baseline file gets the lines it lacks; the other existing files are kept as they are.
const MERGE = {
  '.prettierignore': appendMissing,
  '.gitattributes': prependMissing,
};
const BASELINE = new URL('../references/BASELINE.md', import.meta.url);
const LINT_CHECK = fileURLToPath(new URL('./lint-check.mjs', import.meta.url));

class Stop extends Error {}

// The run stops for one decision of the Developer; the message is the lines to show.
class Ask extends Stop {}

const DIFFERS = 'eslint.config.mjs differs from the baseline';
const CHOICES = 'Choices: replace it with the baseline | keep it | stop';
const REPLACE_CHOICES = 'Choices: replace it with the baseline | stop';
const PARSE_OPTIONS = { ecmaVersion: 'latest', sourceType: 'module', comment: true };

const readOrNull = (file) => (existsSync(file) ? readFileSync(file) : null);

const git = (...args) => spawnSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });

function mustGit(...args) {
  const res = git(...args);
  if (res.status !== 0) {
    throw new Stop(firstLine(res.stderr) || firstLine(res.stdout) || `Failed: git ${args[0]} exited ${res.status}`);
  }
  return res.stdout.trim();
}

function requireStack() {
  const text = existsSync(AGENT_FILE) ? readFileSync(AGENT_FILE, 'utf8') : '';
  if (!stackIds(text).includes(STACK)) {
    throw new Stop(`Stack: does not list ${STACK} - add it to ${AGENT_FILE}, then rerun /eslint-node-esm`);
  }
}

function readManifest() {
  // A byte order mark at the start of package.json is not part of its JSON text.
  const manifest = parseManifest(readFileSync('package.json', 'utf8').replace(/^\uFEFF/, ''));
  if (manifest === null) {
    throw new Stop('package.json is not a JSON object - correct it, then rerun /eslint-node-esm');
  }
  return manifest;
}

function installedVersion(name) {
  try {
    return JSON.parse(readFileSync(`node_modules/${name}/package.json`, 'utf8')).version ?? null;
  } catch {
    return null;
  }
}

function ignoreNodeModules() {
  // The trailing slash is needed while the folder does not exist.
  if (git('check-ignore', '-q', '--', 'node_modules/').status === 0) return;
  const text = existsSync('.gitignore') ? readFileSync('.gitignore', 'utf8') : '';
  writeFileSync('.gitignore', withLine(text, '/node_modules/'));
}

function runNpm(command) {
  const manifest = readManifest();
  // Without this variable, the Windows shell runs an `npm.cmd` of the current directory before the one on PATH.
  const env = { ...process.env, NoDefaultCurrentDirectoryInExePath: '1' };
  // The command holds only constants of this add-on.
  const res = spawnSync(command, {
    shell: true,
    cwd: process.cwd(),
    env,
    stdio: ['ignore', 'ignore', 'pipe'],
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  if (res.status !== 0) throw new Stop(npmErrorLine(res.stderr ?? ''));
  const key = changedKey(manifest, readManifest());
  if (key !== null) {
    throw new Stop(
      `package.json: npm changed ${key} - move the lint packages to devDependencies by hand, ` +
        'then rerun /eslint-node-esm',
    );
  }
}

function install(specs) {
  if (specs.length > 0) runNpm(installCommand(specs));
}

const readBaseline = () => baselineTexts(readFileSync(BASELINE, 'utf8'));

const baselineConfig = () => readBaseline()[CONFIG];

const requireOrNull = (load, name) => {
  try {
    return load(name);
  } catch {
    return null;
  }
};

// espree as ESLint loads it, from the ESLint folder of the Project Repo; it is the parser of the comparison.
function loadParser() {
  const requireFromEslint = createRequire(join(process.cwd(), 'node_modules', 'eslint', 'package.json'));
  const loaded = requireOrNull(requireFromEslint, 'espree');
  const parser = loaded?.parse ? loaded : loaded?.default;
  if (typeof parser?.parse !== 'function') {
    throw new Stop('espree cannot be loaded from node_modules/eslint - run npm install, then rerun /eslint-node-esm');
  }
  return parser;
}

// The parsed program of a text, or null when espree cannot parse it.
function parseText(parser, text) {
  try {
    return parser.parse(text, PARSE_OPTIONS);
  } catch {
    return null;
  }
}

// Prettier as the Project Repo loads it, which formats the lines that are shown.
async function loadPrettier() {
  const path = createRequire(join(process.cwd(), 'package.json')).resolve('prettier');
  const loaded = await import(pathToFileURL(path).href);
  return loaded.default ?? loaded;
}

// The text in Prettier's format, or the text itself when Prettier cannot format it.
async function formatForDiff(prettier, text) {
  try {
    return await prettier.format(text, { parser: 'babel' });
  } catch {
    return text;
  }
}

// The lines of git's diff from its first hunk on; the header lines are left out.
function hunksOf(diff) {
  const lines = diff.split(/\r?\n/);
  const first = lines.findIndex((line) => line.startsWith('@@'));
  return first < 0 ? [] : lines.slice(first).join('\n').trimEnd().split('\n');
}

// The lines of the difference of the Developer's text from the baseline. The two texts are written to a new folder
// below the OS temp folder, which is deleted afterwards.
async function differenceLines(text) {
  const prettier = await loadPrettier();
  const dir = mkdtempSync(join(tmpdir(), 'lint-setup-'));
  try {
    const old = join(dir, 'old.mjs');
    const base = join(dir, 'baseline.mjs');
    writeFileSync(old, await formatForDiff(prettier, text));
    writeFileSync(base, await formatForDiff(prettier, baselineConfig()));
    const res = git('diff', '--no-index', '--no-color', '--no-ext-diff', '--no-textconv', '--text', '--', old, base);
    if (res.status > 1) throw new Stop(firstLine(res.stderr) || 'git diff failed');
    return hunksOf(res.stdout);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// Stops with the question when an existing eslint.config.mjs differs from the baseline. The comparison runs
// after the packages are installed; --keep and --replace of that file end it.
async function askAboutConfig(opts) {
  if (!existsSync(CONFIG) || opts.keep.includes(CONFIG) || opts.replace.includes(CONFIG)) return;
  const text = readFileSync(CONFIG, 'utf8');
  const baseline = baselineConfig();
  if (sameApartFromLineEnds(text, baseline)) return;
  const parser = loadParser();
  if (sameProgram(parseText(parser, text), parseText(parser, baseline))) return;
  throw new Ask([DIFFERS, ...(await differenceLines(text)), CHOICES].join('\n'));
}

// Writes each baseline file that is missing, or that is replaced, merges the lines of the files in MERGE, and
// replaces a lint.workflow.json that does not name the add-on. Returns the output lines of these changes.
function writeSettings(prettier, replace) {
  const texts = readBaseline();
  const hasPrettier = Object.keys(prettier).length > 0;
  const lines = [];
  if (hasPrettier) texts[PRETTIER_SETTINGS] = `${JSON.stringify(prettier, null, 2)}\n`;
  if (hasPrettier && existsSync(PRETTIER_SETTINGS)) lines.push(`Kept ${PRETTIER_SETTINGS}; --prettier was not used`);
  for (const [file, text] of Object.entries(texts)) {
    if (!existsSync(file) || replace.includes(file)) writeFileSync(file, text);
    else if (Object.hasOwn(MERGE, file)) {
      const old = readFileSync(file, 'utf8');
      const merged = MERGE[file](old, linesOf(text));
      if (merged !== old) writeFileSync(file, merged);
    }
  }
  const old = existsSync(LINT_WORKFLOW) ? readFileSync(LINT_WORKFLOW, 'utf8') : null;
  if (old === null) writeFileSync(LINT_WORKFLOW, LINT_TEXT);
  else if (!namesAddon(old, ADDON)) {
    lines.push(`Replaced ${LINT_WORKFLOW}; it held:`, old.trimEnd());
    writeFileSync(LINT_WORKFLOW, LINT_TEXT);
  }
  return lines;
}

// The cause that the lint script gives for an unusable run, or null when it exits 0.
function lintCause(...args) {
  const res = spawnSync(process.execPath, [LINT_CHECK, ...args], { encoding: 'utf8' });
  if (res.status === 0) return null;
  return (
    causeOf(res.stdout) ?? `Failed: lint-check.mjs ${args.join(' ')} exited ${res.status} - run it to see the cause`
  );
}

function lintCheck(...args) {
  const cause = lintCause(...args);
  if (cause !== null) throw new Stop(cause);
}

// The line that says what was committed.
function commit(changed, subject) {
  const paths = changed.filter((file) => git('check-ignore', '-q', '--', file).status !== 0);
  const none = 'No commit: no tracked file changed';
  if (paths.length === 0) return none;
  mustGit('add', '--', ...paths);
  if (git('diff', '--cached', '--quiet', '--no-ext-diff', '--', ...paths).status === 0) return none;
  mustGit('commit', '-m', subject, '--', ...paths);
  return `Committed ${mustGit('rev-parse', '--short', 'HEAD')}: ${subject}`;
}

// Writes the old bytes of each changed file back and deletes each created file. A restore that fails leaves
// that file as it is.
function restore(before) {
  for (const [file, bytes] of before) {
    try {
      if (bytes === null) rmSync(file, { force: true });
      else if (!readOrNull(file)?.equals(bytes)) writeFileSync(file, bytes);
    } catch {
      // The file keeps the bytes it has.
    }
  }
}

// The files of the list whose changes are not committed. lint.workflow.json is left out: its old text is shown.
function uncommittedFiles() {
  return FILES.filter(
    (file) =>
      file !== LINT_WORKFLOW &&
      existsSync(file) &&
      mustGit('status', '--porcelain', '--untracked-files=normal', '--', file) !== '',
  );
}

// What a run reads before it writes. It stops for another ESLint or Prettier settings file.
function inspect() {
  const uncommitted = uncommittedFiles();
  const manifest = existsSync('package.json') ? readManifest() : null;
  const other = otherSettingsFile(readdirSync('.'), manifest);
  if (other !== null) {
    throw new Stop(
      `${other} is another ESLint or Prettier settings file - move its settings to eslint.config.mjs or ` +
        '.prettierrc.json, or delete it, then rerun /eslint-node-esm',
    );
  }
  return { uncommitted, manifest };
}

function createManifest(manifest) {
  if (manifest === null) writeFileSync('package.json', `${JSON.stringify({ private: true }, null, 2)}\n`);
}

// The files that the run changed or created. It stops when one of them had uncommitted changes.
function changedFiles(before, uncommitted) {
  const changed = FILES.filter((file) => {
    const now = readOrNull(file);
    return now !== null && !before.get(file)?.equals(now);
  });
  const dirty = changed.find((file) => uncommitted.includes(file));
  if (dirty !== undefined) {
    throw new Stop(`${dirty} has uncommitted changes - commit or undo them, then rerun /eslint-node-esm`);
  }
  return changed;
}

// Every step of setup that may write. `before` holds the old bytes of each file that a run may touch.
async function changeAndCommit(opts, before) {
  const { uncommitted, manifest } = inspect();
  createManifest(manifest);
  ignoreNodeModules();
  install(packagesToInstall(manifest?.devDependencies, installedVersion));
  await askAboutConfig(opts);
  const notes = writeSettings(opts.prettier, opts.replace);
  // The format follows the effective Prettier settings.
  if (before.get(CONFIG) === null || opts.replace.includes(CONFIG)) lintCheck('format', '--', CONFIG);
  lintCheck('check', '--');
  const changed = changedFiles(before, uncommitted);
  const setUpLine = changed.length > 0 ? [`Set up: ${changed.join(', ')}`] : [];
  return [...notes, ...setUpLine, commit(changed, SUBJECT)];
}

// Rewrites a lint.workflow.json with a wrong key or argument. Returns the output lines of the rewrite.
function rewriteWorkflow() {
  const old = readFileSync(LINT_WORKFLOW, 'utf8');
  if (!hasWrongEntry(old)) return [];
  writeFileSync(LINT_WORKFLOW, LINT_TEXT);
  return [`Replaced ${LINT_WORKFLOW}; it held:`, old.trimEnd()];
}

const isInstalled = (name) => existsSync(`node_modules/${name}/package.json`);

// Installs the lint packages that are not there. Returns whether npm ran.
function installMissing(manifest) {
  let missing = missingPackages(isInstalled);
  if (missing.length === 0) return false;
  createManifest(manifest);
  if (namesEvery(manifest?.devDependencies, missing)) {
    runNpm(PLAIN_INSTALL);
    missing = missingPackages(isInstalled);
  }
  install(specsOf(missing));
  return true;
}

// The object name of the file's blob at the last commit that holds it, or null when no commit of HEAD holds it.
// The order: HEAD holds the file, so its blob is HEAD's; else the commits that hold the file are found along the
// history of the file, and the newest of them that the walk reaches names the blob. The walk keeps the merges of the
// history, so a text that a merge discarded is not taken. No `git log` runs, since its output follows the log.*
// settings.
function committedBlob(file) {
  if (git('rev-parse', '--verify', '--quiet', `HEAD:./${file}`).status === 0) return `HEAD:./${file}`;
  const res = git('rev-list', '--topo-order', '--full-history', '--parents', 'HEAD', '--', file);
  const listed = res.status === 0 ? res.stdout.split(/\r?\n/).filter((line) => line.trim() !== '') : [];
  if (listed.length === 0) return null;
  const commits = listed.map((line) => line.trim().split(/\s+/)[0]);
  const types = spawnSync('git', ['cat-file', '--batch-check=%(objecttype)'], {
    encoding: 'utf8',
    input: commits.map((id) => `${id}:./${file}\n`).join(''),
    maxBuffer: 64 * 1024 * 1024,
  });
  if (types.status !== 0)
    throw new Stop(firstLine(String(types.stderr)) || `Failed: git cat-file exited ${types.status}`);
  const answers = types.stdout.split(/\r?\n/);
  const holding = new Set(commits.filter((_, index) => answers[index] === 'blob'));
  const collected = firstHoldingCommits(listed, holding);
  if (collected.length === 0) return null;
  const named = git('rev-list', '--date-order', '-1', ...collected, '--', file);
  const commitId = named.status === 0 ? named.stdout.trim() : '';
  if (commitId === '') return null;
  return `${commitId}:./${file}`;
}

// The bytes a file had at the last commit that holds it, or null when no commit of HEAD holds it.
function committedBytes(file) {
  const blob = committedBlob(file);
  if (blob === null) return null;
  const res = spawnSync('git', ['cat-file', 'blob', blob], { maxBuffer: 64 * 1024 * 1024 });
  if (res.status !== 0) throw new Stop(firstLine(String(res.stderr)) || `Failed: git cat-file exited ${res.status}`);
  return res.stdout;
}

// Writes each missing settings file that stops the lint script. Returns the files that got the baseline text.
function restoreMissing() {
  const fromBaseline = [];
  for (const file of [CONFIG, PRETTIER_SETTINGS]) {
    if (existsSync(file)) continue;
    const bytes = committedBytes(file);
    if (bytes === null) fromBaseline.push(file);
    writeFileSync(file, bytes ?? readBaseline()[file]);
  }
  return fromBaseline;
}

// Runs the check until it passes. A settings file that cannot be loaded gets the baseline text when --replace
// names it, and else is the question of the run. Returns the replaced files.
function checkAndReplace(replace) {
  const replaced = [];
  for (let cause = lintCause('check', '--'); cause !== null; cause = lintCause('check', '--')) {
    const file = unloadableFile(cause);
    // A baseline text that cannot be loaded either is no question: the run stops with its cause.
    if (file === null || replaced.includes(file)) throw new Stop(cause);
    if (!replace.includes(file)) throw new Ask(`${cause}\n${REPLACE_CHOICES}`);
    writeFileSync(file, readBaseline()[file]);
    replaced.push(file);
  }
  return replaced;
}

// Every step of repair that may write.
function repairAndCommit(opts, before) {
  const { uncommitted, manifest } = inspect();
  const notes = rewriteWorkflow();
  const installed = installMissing(manifest);
  const fromBaseline = [...restoreMissing(), ...checkAndReplace(opts.replace)];
  // The format follows the effective Prettier settings, so it runs after both settings files load.
  if (fromBaseline.includes(CONFIG)) lintCheck('format', '--', CONFIG);
  const changed = changedFiles(before, uncommitted);
  const repaired = [...(installed ? ['node_modules'] : []), ...changed];
  if (repaired.length === 0) return ['The lint setup is usable; nothing changed.'];
  return [`Repaired: ${repaired.join(', ')}`, ...notes, commit(changed, REPAIR_SUBJECT)];
}

// Returns the lines of a successful run; any other end restores the files and the Git index.
async function runRestoring(opts, repair) {
  requireStack();
  const index = mustGit('rev-parse', '--git-path', 'index');
  const before = new Map([...FILES, index].map((file) => [file, readOrNull(file)]));
  try {
    return await (repair ? repairAndCommit : changeAndCommit)(opts, before);
  } catch (error) {
    restore(before);
    throw error;
  }
}

const isRepair = () => existsSync(LINT_WORKFLOW) && namesAddon(readFileSync(LINT_WORKFLOW, 'utf8'), ADDON);

async function main(argv) {
  const opts = parseArgs(argv);
  const repair = isRepair();
  if (opts === null || !fitsRun(opts, repair)) {
    process.stderr.write(`${USAGE}\n`);
    return 2;
  }
  try {
    process.stdout.write(`${(await runRestoring(opts, repair)).join('\n')}\n`);
    return 0;
  } catch (error) {
    if (!(error instanceof Stop)) throw error;
    process.stdout.write(`${error.message}\n`);
    return error instanceof Ask ? 3 : 1;
  }
}

process.exitCode = await main(process.argv.slice(2));
