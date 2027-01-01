// `/fix-cause` shared checks and `fix-list` (R67, R68, R73). Nothing here writes a file.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fixListLines } from './fix-list-core.mjs';
import { homeFor } from './home.mjs';
import { gitToplevel } from './pool.mjs';
import { readReviewRecord } from './review-record.mjs';
import { maskLines } from './secrets.mjs';
import { missingTestFolders } from './suites.mjs';

const masked = (lines) => maskLines(lines.join('\n')).text.split('\n');

// The one-line result that ends a /fix-cause command.
export function fixFail(category, detail) {
  return { lines: masked([`fix-cause failed: ${category}: ${detail}`]), code: 1 };
}

// The uncommitted paths of the repo at `root`, as `git status` lists them.
function dirtyPaths(root, env) {
  const res = spawnSync('git', ['-C', root, 'status', '--porcelain', '-z', '--untracked-files=normal'], {
    encoding: 'utf8',
    env,
  });
  if (res.status !== 0) throw new Error(`git status failed: ${res.stderr}`);
  const entries = res.stdout.split('\0').filter((e) => e !== '');
  const paths = [];
  for (let i = 0; i < entries.length; i++) {
    paths.push(entries[i].slice(3));
    // A rename or copy entry is followed by its origin path, which carries no status letters.
    if (/[RC]/.test(entries[i].slice(0, 2))) i++;
  }
  return paths;
}

// The checks every /fix-cause command shares, in order: the Home layout, the Personal.Workflow repo, a readable
// Review Record, and (unless `checkDirty` is false) a clean tree. Returns {home, root, record}, or {failure}
// holding the lines and exit code that end the command.
export function fixPreflight(env, cwd, { checkDirty = true, checkTestFolders = false } = {}) {
  const home = homeFor(env);
  if (!home) return { failure: fixFail('home-layout-required', 'start the Harness with the Launch Script') };

  const root = gitToplevel(cwd);
  if (!root || !existsSync(join(root, 'scripts', 'update-home.mjs')) || !existsSync(join(root, 'language-addons'))) {
    return { failure: fixFail('not-personal-workflow', 'run it in Personal.Workflow') };
  }

  let record;
  try {
    record = readReviewRecord(home);
  } catch (err) {
    if (err.category) return { failure: fixFail(err.category, err.detail) };
    throw err;
  }

  if (checkTestFolders) {
    const folders = missingTestFolders(root);
    if (folders.length) return { failure: fixFail('missing-test-folder', folders.join(', ')) };
  }

  if (checkDirty) {
    const dirty = dirtyPaths(root, env);
    if (dirty.length) return { failure: fixFail('dirty-tree', dirty.join(', ')) };
  }
  return { home, root, record };
}

// `fix-list`: two lines for each offered Cause, or that there is nothing to fix.
export function fixListCommand(args, env, cwd) {
  const { record, failure } = fixPreflight(env, cwd, { checkTestFolders: true });
  if (failure) return failure;
  return { lines: masked(fixListLines(record)), code: 0 };
}
