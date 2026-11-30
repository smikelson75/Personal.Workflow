// `fix-commit <plan file> <C<nn>>` (R70, R61-12, R69-09, R73-03): makes the commit of one pick's edit in
// Personal.Workflow only when every check passes; otherwise the planned edit is restored. Only the Home Repo's
// Review Record is written, and only after the commit exists.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { commitPaths } from './approve.mjs';
import { fixFail, fixPreflight } from './fix.mjs';
import { readFixPlan, subjectOf } from './fix-plan.mjs';
import { recordPath, writeRecord } from './home.mjs';
import { readReviewRecord } from './review-record.mjs';
import { maskLines } from './secrets.mjs';

const WORKFLOW_CHECK = '.github/tools/workflow-check/bin/workflow-check.mjs';
const TEST_FOLDERS = ['tests', '.github/tools/workflow-check/tests', '.github/tools/workflow-core/tests'];
const CHILD_ENV_DROP = ['NODE_TEST_CONTEXT', 'WORKFLOW_HOME'];
const USAGE = 'fix-commit <plan file> <C<nn>>';

const masked = (text) => maskLines(text).text;

const invalid = (problem) => ({ lines: [masked(`fix-cause: plan-invalid: ${problem}`)], code: 1 });

const checkFailed = (id, reason) => ({ lines: [masked(`check-failed: ${id}: ${reason}`)], code: 1 });

function git(cwd, env, args) {
  return spawnSync('git', ['-C', cwd, ...args], { encoding: 'utf8', env });
}

// The paths git status lists for the repo at `root`, both paths of a rename included.
function changedPaths(root, env) {
  const res = git(root, env, ['status', '--porcelain=v1', '-z', '--untracked-files=all']);
  if (res.status !== 0) throw new Error(`git status failed: ${res.stderr}`);
  const entries = res.stdout.split('\0').filter((e) => e !== '');
  const paths = [];
  for (let i = 0; i < entries.length; i++) {
    paths.push(entries[i].slice(3));
    // A rename or copy entry is followed by its origin path, which carries no status letters.
    if (/[RC]/.test(entries[i].slice(0, 2))) {
      i++;
      if (entries[i] !== undefined) paths.push(entries[i]);
    }
  }
  return paths;
}

// Puts each path back to HEAD: unstaged, then checked out when HEAD holds it, else deleted.
function restore(root, env, paths) {
  for (const path of paths) {
    git(root, env, ['reset', '-q', 'HEAD', '--', path]);
    const inHead = git(root, env, ['cat-file', '-e', `HEAD:${path}`]).status === 0;
    if (inHead) git(root, env, ['checkout', 'HEAD', '--', path]);
    else rmSync(join(root, ...path.split('/')), { force: true });
  }
}

// The `.test.mjs` files under `dir`, as repo-relative paths with / separators.
function testFilesIn(dir, rel) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const child = `${rel}/${entry.name}`;
    if (entry.isDirectory()) return testFilesIn(join(dir, entry.name), child);
    return entry.name.endsWith('.test.mjs') ? [child] : [];
  });
}

// Runs workflow-check and then the test suites; returns the failing check's name, or null when all pass.
function runChecks(root, env) {
  const childEnv = { ...env };
  for (const name of CHILD_ENV_DROP) delete childEnv[name];
  const opts = { cwd: root, stdio: 'ignore', env: childEnv };

  if (spawnSync(process.execPath, [join(root, WORKFLOW_CHECK)], opts).status !== 0) return 'workflow-check failed';

  const files = TEST_FOLDERS.flatMap((folder) => testFilesIn(join(root, ...folder.split('/')), folder));
  if (files.length && spawnSync(process.execPath, ['--test', ...files], { ...opts, cwd: root }).status !== 0) {
    return 'test suite failed';
  }
  return null;
}

// Whether a changed path is one of the planned paths. With core.ignorecase true, letter case does not count.
function plannedMatcher(root, env, files) {
  const ignoreCase = git(root, env, ['config', '--bool', 'core.ignorecase']).stdout.trim() === 'true';
  const fold = (p) => (ignoreCase ? p.toLowerCase() : p);
  const keys = new Set(files.map(fold));
  return (p) => keys.has(fold(p));
}

// The Review Record as it is on disk now, or null when it cannot be read.
function readNow(home) {
  try {
    return readReviewRecord(home);
  } catch {
    return null;
  }
}

// Restores the planned changed paths and returns the failure line for `reason`.
function refuse(root, env, id, isPlanned, reason) {
  restore(root, env, changedPaths(root, env).filter(isPlanned));
  return checkFailed(id, reason);
}

export function fixCommitCommand(args, env, cwd) {
  const [file, id] = args;
  if (!file || !id) return fixFail('usage', USAGE);

  const pre = fixPreflight(env, cwd, { checkDirty: false });
  if (pre.failure) return pre.failure;
  const { home, root, record } = pre;

  const named = (record.causes ?? []).find((c) => c.id === id);
  if (!named || named.state !== 'confirmed') return invalid(`${id} is not a confirmed Cause`);

  // One plan file serves every pick of a run: the Causes already changed in this run are offered as confirmed.
  const copy = structuredClone(record);
  for (const c of copy.causes) {
    if (c.state === 'changed' && c.id !== id) c.state = 'confirmed';
  }
  const read = readFixPlan(file, copy);
  if (read.problem) return invalid(read.problem);
  const pick = read.picks.find((p) => p.cause === id);
  if (!pick) return invalid(`plan: no pick for ${id}`);
  const cause = copy.causes.find((c) => c.id === id);

  const isPlanned = plannedMatcher(root, env, pick.files);
  const edited = changedPaths(root, env).filter(isPlanned);
  if (edited.length === 0) return checkFailed(id, 'no edit');

  const failed = runChecks(root, env);
  if (failed) return refuse(root, env, id, isPlanned, failed);

  const after = changedPaths(root, env);
  const unplanned = after.filter((p) => !isPlanned(p));
  if (unplanned.length) return refuse(root, env, id, isPlanned, `unplanned change: ${unplanned.join(', ')}`);

  // The checks may have changed the Review Record; the named Cause must still be confirmed to commit.
  const beforeCommit = readNow(home);
  if (beforeCommit?.causes?.find((c) => c.id === id)?.state !== 'confirmed') {
    return refuse(root, env, id, isPlanned, 'record changed');
  }

  // The paths as git spells them, so the commit names the file that changed.
  const paths = after.filter(isPlanned);
  if (paths.length === 0) return checkFailed(id, 'no edit');

  const committed = commitPaths(root, env, paths, subjectOf(pick, cause));
  if (committed.problem) return refuse(root, env, id, isPlanned, `commit failed: ${committed.problem}`);

  const sha = committed.sha;
  const at = env.SKILL_REVIEW_NOW || new Date().toISOString();
  // A Git hook may have written the record during the commit, so the change is applied to a fresh read.
  const fresh = readNow(home);
  const live = fresh?.causes?.find((c) => c.id === id);
  if (!live) return fixFail('records-unreadable', recordPath(home));
  Object.assign(live, {
    state: 'changed',
    changeCommit: sha,
    confidence: pick.confidence ?? null,
    trackerCommitAt: null,
    chances: [],
    applied: [...(live.applied ?? []), { commit: sha, at }],
  });
  fresh.source = root;
  writeRecord(home, fresh);
  return { lines: [masked(`fix-cause: fixed ${id} in ${sha}`)], code: 0 };
}
