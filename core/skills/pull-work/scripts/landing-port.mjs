// The `port` of the landing commands: the file, Git, and child process work of one repository, run from its root. It
// holds no decision, and each member starts its work only when it is called.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { changedPaths, checkHead, git, syncMain } from './branch.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));

const nonEmpty = (text) => text.split(/\r?\n/).filter((line) => line !== '');

const mustGit = (args) => {
  const res = git(args);
  if (res.status !== 0) throw new Error(`git ${args[0]} failed: ${(res.stderr || res.stdout).trim()}`);
  return res;
};

function branchName() {
  const head = git(['symbolic-ref', '-q', '--short', 'HEAD']);
  return head.status === 0 ? head.stdout.trim() : null;
}

function aheadCount() {
  const res = git(['rev-list', '--count', 'main..HEAD']);
  if (res.status !== 0) throw new Error(`git rev-list failed: ${res.stderr.trim()}`);
  return Number(res.stdout.trim());
}

// With `-z` each name is NUL-ended and unquoted.
function branchPaths() {
  const res = git(['diff', '--name-only', '-z', 'main...HEAD']);
  if (res.status !== 0) throw new Error(`git diff failed: ${res.stderr.trim()}`);
  return res.stdout.split('\0').filter((name) => name !== '');
}

function textAt(ref, path) {
  const res = git(['show', `${ref}:${path}`]);
  return res.status === 0 ? res.stdout : null;
}

function reconciled(slug) {
  const res = spawnSync(process.execPath, [join(HERE, 'reconcile-check.mjs'), 'status', slug], { encoding: 'utf8' });
  if (res.error) throw res.error;
  return res.status === 0 && res.stdout.trim() === 'unchanged';
}

function shortOf(ref) {
  const res = git(['rev-parse', '--short=7', ref]);
  if (res.status !== 0) throw new Error(`git rev-parse failed: ${res.stderr.trim()}`);
  return res.stdout.trim();
}

function squash(branch, subject) {
  mustGit(['switch', 'main']);
  mustGit(['merge', '--squash', branch]);
  return git(['commit', '-m', subject]);
}

function undoSquash(branch) {
  mustGit(['reset', '--hard', 'HEAD']);
  const squashMsg = git(['rev-parse', '--git-path', 'SQUASH_MSG']).stdout.trim();
  if (squashMsg !== '' && existsSync(squashMsg)) rmSync(squashMsg);
  mustGit(['switch', branch]);
}

function commitPlans(paths, message) {
  mustGit(['add', ...paths]);
  const res = git(['commit', '-m', message]);
  if (res.status !== 0) mustGit(['restore', '--staged', '--', ...paths]);
  return res;
}

export function landingPort(command) {
  return {
    head: (slug) => checkHead(command, slug),
    branchName,
    ahead: aheadCount,
    changed: () => changedPaths(),
    mainMoved: () => git(['merge-base', '--is-ancestor', 'main', 'HEAD']).status !== 0,
    syncMain: (slug, branch) => syncMain(command, slug, branch),
    branchPaths,
    read: (path) => (existsSync(path) ? readFileSync(path, 'utf8') : null),
    write: (path, text) => writeFileSync(path, text),
    textAt,
    reconciled,
    isAncestor: (sha, of) => git(['merge-base', '--is-ancestor', sha, of]).status === 0,
    shaOf: (ref) => mustGit(['rev-parse', ref]).stdout.trim(),
    shortOf,
    squash,
    commitPlans,
    undoSquash,
    deleteBranch: (branch) => {
      mustGit(['branch', '-D', branch]);
    },
    pathsBetween: (from, to) => nonEmpty(mustGit(['diff', '--name-only', from, to]).stdout),
  };
}
