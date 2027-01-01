// The real `port` of `blast-radius-plan-core.mjs`: what Git, the files, and `reconcile-check.mjs` say about the
// repository in the current folder.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { listExistingSpecs } from '../../behavior-spec/scripts/placement.mjs';
import { candidates, changedPaths, checkHead, git } from '../../pull-work/scripts/branch.mjs';
import { ignoresCase } from '../../pull-work/scripts/lint-paths.mjs';
import { findTagged } from '../../pull-work/scripts/tracked-docs.mjs';
import { isWorkflowSource } from '../../pull-work/scripts/workflow-source.mjs';
import { readMap } from '../../work-planner/scripts/product-map.mjs';
import { readSlowTests } from '../../work-planner/scripts/slow-tests.mjs';

const PLANS = '.workflow/plans';

function readIfExists(path) {
  return existsSync(path) ? readFileSync(path, 'utf8') : null;
}

function planSlugs() {
  if (!existsSync(PLANS)) return [];
  return readdirSync(PLANS, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
}

function reconciled(slug) {
  const reconcileScript = fileURLToPath(new URL('../../pull-work/scripts/reconcile-check.mjs', import.meta.url));
  const rec = spawnSync(process.execPath, [reconcileScript, 'status', slug], { encoding: 'utf8' });
  return rec.status === 0 && rec.stdout.trim() === 'unchanged';
}

function listTrackedFiles() {
  const res = git(['ls-files', '-z']);
  if (res.status !== 0) throw new Error(`git ls-files failed: ${res.stderr.trim()}`);
  return res.stdout.split('\0').filter((s) => s !== '');
}

// The `git grep` rows for the needles; `-z` keeps each name unquoted and NUL-ended.
function grepRows(needles) {
  const grepArgs = ['grep', '-n', '-I', '-F', '-z'];
  for (const n of needles) grepArgs.push('-e', n);
  const res = git(grepArgs);
  if (res.status === 1) return [];
  if (res.status !== 0) throw new Error(`git grep failed: ${res.stderr.trim()}`);
  return [...res.stdout.matchAll(/([^\0]+)\0(\d+)\0([^\n]*)\n/g)].map(([, path, line, text]) => ({
    path,
    line: Number(line),
    text: text.replace(/\r$/, ''),
  }));
}

export function retirementPort() {
  return {
    head: (slug) => checkHead('retire-product', slug),
    changed: () => changedPaths(),
    specSlugs: () => listExistingSpecs(),
    planSlugs,
    read: readIfExists,
    reconciled,
    trackedFiles: listTrackedFiles,
    branches: (slug) => candidates(slug),
    grep: grepRows,
    tagged: (slugs) => findTagged(slugs),
    productMap: () => readMap(),
    slowTests: () => readSlowTests(),
    workflowSource: () => isWorkflowSource(),
    ignoresCase: () => ignoresCase(process.cwd()),
  };
}
