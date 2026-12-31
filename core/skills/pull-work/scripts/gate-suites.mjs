// Runs the suite step of a phase Gate: the whole suite line once, the active Product's part with the paths no Oracle
// holds, and each sibling Product's paths in a run of its own, then each failing test once by itself. Results and the local record go to
// `git rev-parse --git-path workflow-core/gate/<slug>-<PNN>`; nothing is written to the working tree.
// `rerun` runs only the open breaks and the own tests of the `Late Fix`es since the full run, or the whole suite again
// when one of them changed a file that suite.workflow.json lists.
// Exit 0: no open break. Exit 1: an open break. Exit 2: usage on stderr. Exit 3: stop line.
// Usage: node gate-suites.mjs run <slug> <PNN> | trace <slug> <PNN> | rerun <slug> <PNN> | landing   (run from the repository root)
// The decisions are those of suite-command-core.mjs; this script gives it the repository and the test starts as `port`.
import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readCommits } from './fix-commits.mjs';
import { cmdQuotes } from './gate-suites-core.mjs';
import { lateSince } from './late-fix.mjs';
import { modifiedProducts } from './land.mjs';
import { readRecord, standingFor, writeRecord } from './phase-record.mjs';
import { passFiles, suiteCommand } from './suite-command-core.mjs';

const PLANS = '.workflow/plans';
// The reporter of every Node runner step, as a URL that needs no shell quoting: every character outside
// `A-Za-z0-9_./:%-` is percent-encoded, so the URL keeps only letters, digits, `_`, `.`, `/`, `:`, `%` and `-`.
const REPORTER = new URL('./gate-reporter.mjs', import.meta.url).href.replace(
  /[^A-Za-z0-9_./:%-]/g,
  (char) => `%${char.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')}`,
);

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

// True when a shell start runs cmd.exe: on Windows, unless ComSpec names another shell.
const startsInCmd =
  process.platform === 'win32' && /^cmd(?:\.exe)?$/i.test((process.env.ComSpec ?? 'cmd.exe').split(/[\\/]/).pop());

// The text a shell start runs for a stored command line. Only a line with a single quote is rewritten for cmd.exe.
export const startedLine = (line) => (startsInCmd && line.includes("'") ? cmdQuotes(line) : line);

const expand =
  fs.globSync &&
  ((glob) =>
    fs
      .globSync(glob)
      .map((file) => file.replaceAll('\\', '/'))
      .sort());

// The trimmed output of a git command, or null when it fails.
function git(...args) {
  const result = spawnSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return result.status === 0 ? result.stdout.trim() : null;
}

// Runs one command with its output in `<name>.tap` and `<name>.err`, added to them with `flag` `a`; returns its exit
// status as `{ status }`, or `{ failed }` with the text of a command that did not start or ended by a signal.
function start(command, folder, name, flag) {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const out = fs.openSync(join(folder, `${name}.tap`), flag);
  const err = fs.openSync(join(folder, `${name}.err`), flag);
  const options = { env, stdio: ['ignore', out, err] };
  try {
    const [program, ...args] = command.argv ?? [];
    const result = command.argv
      ? spawnSync(program, args, options)
      : spawnSync(command.shell, { ...options, shell: true });
    const label = command.argv?.join(' ') ?? command.shell;
    if (result.error) return { failed: `cannot start ${label}: ${result.error.code ?? result.error.message}` };
    if (result.signal) return { failed: `${label} ended by signal ${result.signal}` };
    return { status: result.status };
  } finally {
    fs.closeSync(out);
    fs.closeSync(err);
  }
}

// The results folder of each Phase that was asked for, so that Git names it once.
const folders = new Map();
const folderOf = (slug, phase) => folders.get(`${slug}-${phase}`);

// The results folder of a Phase with HEAD, or null when Git gives none.
function resultsAt(slug, phase) {
  const gitPath = git('rev-parse', '--git-path', `workflow-core/gate/${slug}-${phase}`);
  const head = git('rev-parse', 'HEAD');
  if (gitPath === null || head === null) return null;
  folders.set(`${slug}-${phase}`, resolve(gitPath));
  return { gitPath: gitPath.replaceAll('\\', '/'), head };
}

// The same, with the folder created when it is missing.
function openResults(slug, phase) {
  const results = resultsAt(slug, phase);
  if (results !== null) fs.mkdirSync(folderOf(slug, phase), { recursive: true });
  return results;
}

// Deletes the `.tap` and `.err` files of the folder.
function clearResults(folder) {
  for (const name of fs.readdirSync(folder)) {
    if (/\.(tap|err)$/.test(name)) fs.rmSync(join(folder, name), { force: true });
  }
}

// Every tracked or new file of the repository.
function repositoryFiles() {
  const listed = git('ls-files', '-z', '--cached', '--others', '--exclude-standard');
  return listed === null ? [] : listed.split('\0').filter((file) => file !== '');
}

// The repository path of the file a `location:` names, or null when it names no file inside the repository.
export function insideRepository(location) {
  if (!location) return null;
  const path = location.startsWith('file:') ? fileURLToPath(location) : location;
  if (!fs.existsSync(path)) return null;
  const inside = relative(fs.realpathSync.native('.'), fs.realpathSync.native(path));
  return inside === '' || inside.startsWith('..') || isAbsolute(inside) ? null : inside.replaceAll('\\', '/');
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

// The sorted `.tap` names of the results folder; none when the folder cannot be read.
function tapNames(folder) {
  try {
    return fs
      .readdirSync(folder)
      .filter((name) => name.endsWith('.tap'))
      .sort();
  } catch {
    return [];
  }
}

// The files of the full run as `{ name, text, pass }`.
export const fullRunFiles = (folder) => passFiles(tapNames(folder), (name) => readText(join(folder, name)));

// The `{ slug, phase }` of every record folder.
function recordedPhases() {
  const gitPath = git('rev-parse', '--git-path', 'workflow-core/gate');
  if (gitPath === null) return [];
  let names;
  try {
    names = fs.readdirSync(resolve(gitPath));
  } catch {
    return [];
  }
  return names.flatMap((name) => {
    const found = /^([a-z0-9][a-z0-9-]*)-(P\d{2,})$/.exec(name);
    return found === null ? [] : [{ slug: found[1], phase: found[2] }];
  });
}

// The `Fix commit:` source: `{ commits }`, or `{ failed }` with what Git said.
function fixLog() {
  try {
    return { commits: readCommits() };
  } catch (error) {
    return { failed: error.stderr?.trim() || error.message };
  }
}

// The Products the branch changes, as `{ slugs }`, or `{ failed }` with the message.
function changedProducts() {
  try {
    return { slugs: modifiedProducts() };
  } catch (error) {
    return { failed: error.message };
  }
}

// The merges on the branch since `main`, oldest first, or null when Git cannot list them.
function mainMerges() {
  const merges = git('rev-list', '--first-parent', '--merges', '--reverse', 'main..HEAD');
  return merges === null ? null : merges.split('\n').filter((line) => line !== '');
}

const port = {
  read: readText,
  exists: (path) => fs.existsSync(path),
  isDir: (path) => fs.statSync(path, { throwIfNoEntry: false })?.isDirectory() === true,
  planSlugs,
  phaseFiles: (slug) => fs.readdirSync(`${PLANS}/${slug}`),
  filesUnder: filesOf,
  expand,
  repositoryFiles,
  insideRepository,
  openResults,
  resultsAt,
  clearResults: (slug, phase) => clearResults(folderOf(slug, phase)),
  tapNames: (slug, phase) => tapNames(folderOf(slug, phase)),
  readResult: (slug, phase, name) => readText(join(folderOf(slug, phase), name)),
  start: (slug, phase, { command, name, append }) => start(command, folderOf(slug, phase), name, append ? 'a' : 'w'),
  atRev: (rev, path) => git('show', `${rev}:${path}`),
  ignoresCase: () => git('config', '--bool', 'core.ignorecase') === 'true',
  fixLog,
  lateSince,
  standing: standingFor,
  recordedPhases,
  modifiedProducts: changedProducts,
  mainMerges,
  isAncestor: (sha, head) => git('merge-base', '--is-ancestor', sha, head) !== null,
  readRecord,
  writeRecord,
  cmd: startsInCmd,
  reporter: REPORTER,
};

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { code, stdout, stderr } = suiteCommand(process.argv.slice(2), port);
  process.stderr.write(stderr);
  process.stdout.write(stdout);
  process.exitCode = code;
}
