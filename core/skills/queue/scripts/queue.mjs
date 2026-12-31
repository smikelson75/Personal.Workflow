// Prints the status of the Feature Queue: first line, parked Incubations, and the Next: line. Read-only.
// Exit 0: printed. Exit 1: malformed Feature Queue or a failed Git command. Exit 2: usage. Exit 3: missing precondition.
// For 1, 2, and 3 every line goes to stderr and stdout stays empty.
// Usage: node queue.mjs status|preview|apply   (preview and apply read a JSON array of changes from stdin; run from the repository root)
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { git } from '../../pull-work/scripts/branch.mjs';
import { parseQueue } from './queue-file-core.mjs';
import { QUEUE_FILE, isRelevant, parseLog } from './queue-history-core.mjs';
import { branchStop, checkedChanges, reliefResult, statusResult } from './queue-live-core.mjs';

const USAGE = 'usage: node queue.mjs <status|preview|apply>';
const COMMIT_SUBJECT = 'docs(workflow): update feature queue';
const SESSIONS = '.workflow/sessions';
const SPECS = '.workflow/specs';
const PLANS = '.workflow/plans';

const result = (code, lines) => ({ code, lines });

function gitRun(args) {
  try {
    return git(args);
  } catch (err) {
    return { status: -1, stdout: '', stderr: err.message };
  }
}

const readIfExists = (path) => (existsSync(path) ? readFileSync(path, 'utf8') : null);

// The text of every file of a folder that matches `pattern`, by file name.
function readFolder(dir, pattern) {
  const files = {};
  if (!existsSync(dir)) return files;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isFile() && pattern.test(entry.name)) files[entry.name] = readFileSync(`${dir}/${entry.name}`, 'utf8');
  }
  return files;
}

// The output of a Git command as bytes, with no output limit. Throws when the command fails.
function gitBytes(args, input) {
  const res = spawnSync('git', args, { input, maxBuffer: Infinity });
  if (res.error) throw res.error;
  if (res.status !== 0) throw new Error(res.stderr.toString('utf8').split(/\r?\n/)[0] || `git ${args[0]} failed`);
  return res.stdout;
}

// The text of each object spec (`<commit>:<path>`) as a Map; one `git cat-file --batch` process reads them all.
function readObjects(specs) {
  const texts = new Map();
  if (specs.length === 0) return texts;
  const out = gitBytes(['cat-file', '--batch'], `${specs.join('\n')}\n`);
  let pos = 0;
  for (const spec of specs) {
    const end = out.indexOf(10, pos);
    const header = out.subarray(pos, end).toString('utf8').split(' ');
    const size = Number(header[header.length - 1]);
    if (header.length === 3 && header[1] !== 'missing' && header[1] !== 'ambiguous' && Number.isInteger(size)) {
      texts.set(spec, out.subarray(end + 1, end + 1 + size).toString('utf8'));
      pos = end + 1 + size + 1;
    } else {
      texts.set(spec, null);
      pos = end + 1;
    }
  }
  return texts;
}

const firstLine = (text) => text.split(/\r?\n/)[0];

const readAt = (rev, path) => {
  const res = gitRun(['show', `${rev}:${path}`]);
  return res.status === 0 ? res.stdout : null;
};

// The texts of the files `names` of a folder at `rev`, by file name; one batch reads them when it can.
function textsOf(rev, dir, names) {
  const specOf = (name) => `${rev}:${dir}/${name}`;
  // A batch takes one spec per line.
  const batched = names.filter((name) => !/[\r\n]/.test(name));
  let texts;
  try {
    texts = readObjects(batched.map(specOf));
  } catch {
    texts = new Map();
  }
  const files = {};
  for (const name of names) {
    const text = texts.has(specOf(name)) ? texts.get(specOf(name)) : readAt(rev, `${dir}/${name}`);
    if (text !== null) files[name] = text;
  }
  return files;
}

// The commits of a range that touch the paths that the history replay reads, oldest first.
const logOf = (range) =>
  parseLog(
    gitBytes([
      'log',
      '--no-show-signature',
      '--first-parent',
      '-m',
      '--diff-merges=first-parent',
      '--root',
      '--reverse',
      '--no-renames',
      '--name-status',
      '-z',
      '--format=%x01%H',
      range,
      '--',
      QUEUE_FILE,
      SESSIONS,
      PLANS,
      SPECS,
    ]).toString('utf8'),
  );

// The repository that queue-live-core.mjs reads, over Git and the file system.
const repo = {
  read: readIfExists,
  list: readFolder,
  planSlugs() {
    if (!existsSync(PLANS)) return [];
    return readdirSync(PLANS, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name);
  },
  readAt,
  listAt(rev, dir, pattern) {
    const res = gitRun(['ls-tree', '-z', rev, `${dir}/`]);
    if (res.status !== 0) return {};
    const names = res.stdout
      .split('\0')
      .map((entry) => /^\d+ blob \w+\t(.*)$/s.exec(entry)?.[1]?.slice(dir.length + 1))
      .filter((name) => name !== undefined && pattern.test(name));
    return textsOf(rev, dir, names);
  },
  // `onListed` gets every path that Git listed, also one whose text the answer drops or shifts.
  filesAt(rev, onListed) {
    const res = gitRun(['ls-tree', '-r', '-z', '--name-only', rev, '--', '.workflow']);
    if (res.status !== 0) throw new Error(`git ls-tree failed: ${firstLine(res.stderr)}`);
    const listed = res.stdout.split('\0');
    onListed?.(listed);
    const paths = listed.filter((path) => path !== '' && isRelevant(path));
    const blobs = readObjects(paths.map((path) => `${rev}:${path}`));
    return Object.fromEntries(
      paths
        .map((path) => [path, blobs.get(`${rev}:${path}`)])
        .filter(([, text]) => text !== null && text !== undefined),
    );
  },
  texts: readObjects,
  head() {
    const res = gitRun(['symbolic-ref', '-q', '--short', 'HEAD']);
    if (res.status > 1 || res.status < 0) throw new Error(firstLine(res.stderr));
    const detached = res.status !== 0;
    return { branch: detached ? '' : res.stdout.trim(), detached };
  },
  merging: () => gitRun(['rev-parse', '-q', '--verify', 'MERGE_HEAD']).status === 0,
  workflowBranches() {
    const res = gitRun(['for-each-ref', '--format=%(refname:short)', 'refs/heads/workflow/']);
    if (res.status !== 0) throw new Error(`git for-each-ref failed: ${firstLine(res.stderr)}`);
    return res.stdout.split(/\r?\n/).filter((name) => name !== '');
  },
  changedPaths(branch) {
    const res = gitRun(['diff', '--name-only', '-z', `main...${branch}`]);
    if (res.status !== 0) throw new Error(`git diff failed: ${firstLine(res.stderr)}`);
    return res.stdout.split('\0').filter((path) => path !== '');
  },
  firstParents: (branch) =>
    gitBytes(['rev-list', '--first-parent', `refs/heads/${branch}`])
      .toString('utf8')
      .split('\n')
      .filter((hash) => hash !== ''),
  mergeBase(rev) {
    const res = gitRun(['merge-base', 'refs/heads/main', rev]);
    if (res.status !== 0 && res.status !== 1) throw new Error(`git merge-base failed: ${firstLine(res.stderr)}`);
    return res.status === 0 ? res.stdout.trim() : null;
  },
  mainCommits: () => logOf('refs/heads/main'),
  commitsSinceMain: (rev) => logOf(`refs/heads/main..${rev}`),
};

// The files of one folder among the `{ path: text }` of a commit, by file name.
function folderOf(files, dir, pattern) {
  return Object.fromEntries(
    Object.entries(files)
      .filter(([path]) => path.startsWith(`${dir}/`))
      .map(([path, text]) => [path.slice(dir.length + 1), text])
      .filter(([name]) => !name.includes('/') && pattern.test(name)),
  );
}

// `repo` for one run: it keeps the first answer of head(), of each filesAt, and of each listAt. `knownHead` is the
// answer of head() of an earlier run object.
function runRepo(knownHead) {
  let head = knownHead;
  const commits = new Map();
  const lists = new Map();
  // A batch takes one spec per line, so the answer of a filesAt that listed a path with CR or LF is not used here.
  const damaged = new Set();
  const noteListed = (rev, paths) => {
    if (paths.some((path) => /[\r\n]/.test(path))) damaged.add(rev);
  };
  const kept = (map, key, answer) => {
    if (!map.has(key)) map.set(key, answer());
    return map.get(key);
  };
  // The Sessions of a branch are already read when all of its files are.
  const sessionsOf = (rev, pattern) => {
    const ref = `refs/heads/${rev}`;
    const files = commits.get(ref);
    if (files === undefined || damaged.has(ref)) return null;
    return folderOf(files, SESSIONS, pattern);
  };
  return {
    ...repo,
    head: () => (head ??= repo.head()),
    filesAt: (rev) => kept(commits, rev, () => repo.filesAt(rev, (paths) => noteListed(rev, paths))),
    listAt: (rev, dir, pattern) =>
      kept(
        lists,
        JSON.stringify([rev, dir, String(pattern)]),
        () => (dir === SESSIONS ? sessionsOf(rev, pattern) : null) ?? repo.listAt(rev, dir, pattern),
      ),
  };
}

// The first failing check of the repository, or null.
function precheck() {
  if (!existsSync('.workflow')) return result(3, ['queue: no-workflow-folder: run /brain-storm to start.']);
  // One start passes a good repository; the checks below only choose the message. `rev-parse --verify` would accept a
  // main that names a missing commit.
  if (gitRun(['show-ref', '--verify', '--quiet', 'refs/heads/main']).status === 0) return null;
  if (gitRun(['rev-parse', '--is-inside-work-tree']).status !== 0) return result(3, ['queue: not-a-git-repository']);
  const main = gitRun(['show-ref', '--verify', '--quiet', 'refs/heads/main']);
  if (main.status === 1) return result(3, ["queue: missing-main: /queue requires a local 'main' branch."]);
  if (main.status !== 0) return result(1, [`queue: git-failed: ${main.stderr.split(/\r?\n/)[0]}`]);
  return null;
}

const malformed = (detail) =>
  result(1, [`queue: malformed: ${detail}`, `Repair ${QUEUE_FILE} by hand or restore it from git, then rerun.`]);

// The Relief facts that status() computes, for another script: see reliefResult in queue-live-core.mjs.
export function reliefFacts() {
  return precheck() ?? reliefResult(runRepo());
}

function status() {
  return precheck() ?? statusResult(runRepo(), {});
}

const crlfToLf = (text) => text.replace(/\r\n/g, '\n');

// The object id of the first line of `git ls-files -s` or `git ls-tree` output, or null when empty.
const objectId = (text) => /^\d+ (?:blob )?([0-9a-f]+)/.exec(text)?.[1] ?? null;

// True when the Feature Queue in the working tree has the SHA-1 blob id `id`, read without a Git start. An id of
// another hash is never matched.
function hasBlobId(id) {
  if (!/^[0-9a-f]{40}$/.test(id ?? '') || !existsSync(QUEUE_FILE)) return false;
  const bytes = readFileSync(QUEUE_FILE);
  return createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex') === id;
}

// The stop for a Feature Queue that differs from HEAD in the index or the working tree, or null.
function uncommittedStop(current) {
  const indexed = gitRun(['ls-files', '-s', '--', QUEUE_FILE]);
  const committed = gitRun(['ls-tree', 'HEAD', '--', QUEUE_FILE]);
  if (indexed.status !== 0 || committed.status !== 0) {
    return result(1, [`queue: git-failed: ${(indexed.status !== 0 ? indexed : committed).stderr.split(/\r?\n/)[0]}`]);
  }
  const headId = objectId(committed.stdout);
  let dirty = objectId(indexed.stdout) !== headId;
  if (!dirty && !hasBlobId(headId)) {
    const headText = headId === null ? null : gitRun(['cat-file', 'blob', `HEAD:${QUEUE_FILE}`]);
    if (headText !== null && headText.status !== 0)
      return result(1, [`queue: git-failed: ${headText.stderr.split(/\r?\n/)[0]}`]);
    const headBody = headText === null ? null : crlfToLf(headText.stdout);
    const workBody = current === null ? null : crlfToLf(current);
    dirty = headBody !== workBody;
  }
  if (dirty) return result(3, ['queue: queue-uncommitted: commit or restore .workflow/feature-queue.json first.']);
  return null;
}

// Runs the checks that preview and apply share: { code, lines } on a refusal, else { ok: true, newText, current, empty }.
function checkChanges(run) {
  const failed = precheck();
  if (failed) return failed;
  const current = readIfExists(QUEUE_FILE);
  const stopped = branchStop(run, current) ?? uncommittedStop(current);
  if (stopped) return stopped;
  return checkedChanges(run, current, () => readFileSync(0, 'utf8'));
}

function preview() {
  const run = runRepo();
  const checked = checkChanges(run);
  if (!checked.ok) return checked;
  const shown = statusResult(run, { queueText: checked.newText });
  return shown.code === 0 ? result(0, ['Preview: nothing is written.', ...shown.lines]) : shown;
}

function apply() {
  const run = runRepo();
  const checked = checkChanges(run);
  if (!checked.ok) return checked;
  const { newText, current } = checked;
  const unchanged = current === null ? checked.empty : newText === current.replace(/\r\n/g, '\n');
  if (unchanged) return statusResult(run, {});
  const reparsed = parseQueue(newText);
  if (!reparsed.ok) return malformed(reparsed.detail);
  const indexPath = gitRun(['rev-parse', '--git-path', 'index']);
  if (indexPath.status !== 0) return result(1, [`queue: git-failed: ${indexPath.stderr.split(/\r?\n/)[0]}`]);
  const indexFile = resolve(indexPath.stdout.trim());
  const indexBefore = readFileSync(indexFile);
  const fileBefore = existsSync(QUEUE_FILE) ? readFileSync(QUEUE_FILE) : null;
  writeFileSync(QUEUE_FILE, newText);
  const add = gitRun(['add', '--', QUEUE_FILE]);
  const commit = add.status === 0 ? gitRun(['commit', '-q', '-m', COMMIT_SUBJECT, '--', QUEUE_FILE]) : add;
  if (commit.status !== 0) {
    writeFileSync(indexFile, indexBefore);
    if (fileBefore === null) rmSync(QUEUE_FILE, { force: true });
    else writeFileSync(QUEUE_FILE, fileBefore);
    return result(1, [
      'queue: commit-failed',
      ...(commit.stdout + '\n' + commit.stderr).split(/\r?\n/).filter((line) => line.trim() !== ''),
    ]);
  }
  const sha = gitRun(['rev-parse', '--short', 'HEAD']);
  if (sha.status !== 0) return result(1, [`queue: git-failed: ${sha.stderr.split(/\r?\n/)[0]}`]);
  // The commit moved the branches, so only the branch name still holds.
  const head = run.head();
  const shown = statusResult(runRepo(head), {});
  return shown.code === 0 ? result(0, [`Committed ${sha.stdout.trim()} on ${head.branch}.`, ...shown.lines]) : shown;
}

function runCli(argv) {
  if (argv.length === 1 && argv[0] === 'status') return status();
  if (argv.length === 1 && argv[0] === 'preview') return preview();
  if (argv.length === 1 && argv[0] === 'apply') return apply();
  return result(2, [USAGE]);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { code, lines } = runCli(process.argv.slice(2));
  process[code === 0 ? 'stdout' : 'stderr'].write(`${lines.join('\n')}\n`);
  process.exitCode = code;
}
